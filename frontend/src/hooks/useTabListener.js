import { useCallback, useRef, useState } from "react";
import { encodeWav } from "@/lib/wav";

const RATE = 16000;
const FRAME = 2048;

// Captures tab/screen audio, splits it into utterances using silence detection.
export function useTabListener({ onUtterance, settingsRef }) {
  const [listening, setListening] = useState(false);
  const [level, setLevel] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const refs = useRef({});

  const stop = useCallback(() => {
    const r = refs.current;
    r.proc?.disconnect();
    r.ctx?.close();
    r.stream?.getTracks().forEach((t) => t.stop());
    refs.current = {};
    setListening(false);
    setSpeaking(false);
    setLevel(0);
  }, []);

  const start = useCallback(async () => {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: true,
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      systemAudio: "include",
    });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("NO_AUDIO");
    }
    stream.getVideoTracks().forEach((t) => (t.enabled = false));
    const ctx = new AudioContext({ sampleRate: RATE });
    const src = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const proc = ctx.createScriptProcessor(FRAME, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);

    const st = { chunks: [], pre: [], active: false, silentMs: 0, voicedMs: 0 };
    const frameMs = (FRAME / RATE) * 1000;
    const flush = () => {
      if (st.voicedMs > 500) onUtterance(encodeWav(st.chunks, RATE));
      Object.assign(st, { chunks: [], active: false, silentMs: 0, voicedMs: 0 });
      setSpeaking(false);
    };

    proc.onaudioprocess = (e) => {
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      setLevel(Math.min(1, rms * 12));
      const { threshold, silenceMs } = settingsRef.current;
      const voiced = rms > threshold;
      if (!st.active) {
        st.pre.push(data);
        if (st.pre.length > 4) st.pre.shift();
        if (voiced) {
          st.active = true;
          st.chunks = [...st.pre];
          st.pre = [];
          setSpeaking(true);
        }
        return;
      }
      st.chunks.push(data);
      if (voiced) {
        st.voicedMs += frameMs;
        st.silentMs = 0;
      } else st.silentMs += frameMs;
      if (st.silentMs >= silenceMs || st.chunks.length * frameMs > 28000) flush();
    };

    stream.getAudioTracks()[0].addEventListener("ended", stop);
    refs.current = { ctx, proc, stream };
    setListening(true);
  }, [onUtterance, settingsRef, stop]);

  return { listening, level, speaking, start, stop };
}
