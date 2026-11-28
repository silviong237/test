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

  const start = useCallback(async (source = "tab", deviceId = "") => {
    const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
    const stream = source === "device"
      ? await navigator.mediaDevices.getUserMedia({ audio: deviceId ? { ...raw, deviceId: { exact: deviceId } } : raw })
      : await navigator.mediaDevices.getDisplayMedia({
          video: source === "system" ? { displaySurface: "monitor" } : { displaySurface: "browser" },
          audio: raw,
          systemAudio: "include",
          monitorTypeSurfaces: "include",
          selfBrowserSurface: "exclude",
          surfaceSwitching: "include",
        });
    if (!stream.getAudioTracks().length) {
      stream.getTracks().forEach((t) => t.stop());
      throw new Error("NO_AUDIO");
    }
    const video = document.createElement("video");
    video.muted = true;
    if (stream.getVideoTracks().length) {
      video.srcObject = new MediaStream(stream.getVideoTracks());
      video.play().catch(() => {});
    }
    const ctx = new AudioContext({ sampleRate: RATE });
    const src = ctx.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    const proc = ctx.createScriptProcessor(FRAME, 1, 1);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    src.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);

    const st = { chunks: [], pre: [], active: false, silentMs: 0, voicedMs: 0, floor: 0.003, speech: 0, recent: [] };
    const frameMs = (FRAME / RATE) * 1000;
    const flush = () => {
      if (st.voicedMs > 400) {
        let peak = 0;
        for (const c of st.chunks) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
        const gain = peak > 0 ? Math.min(12, 0.9 / peak) : 1;
        if (gain > 1) st.chunks.forEach((c) => { for (let i = 0; i < c.length; i++) c[i] *= gain; });
        onUtterance(encodeWav(st.chunks, RATE));
      }
      Object.assign(st, { chunks: [], active: false, silentMs: 0, voicedMs: 0, speech: 0 });
      setSpeaking(false);
    };

    proc.onaudioprocess = (e) => {
      const data = new Float32Array(e.inputBuffer.getChannelData(0));
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      setLevel(Math.min(1, rms * 12));
      const { threshold, silenceMs } = settingsRef.current;
      // Noise floor = quietest idle frame of the last ~3s, frozen while someone speaks.
      if (!st.active) {
        st.recent.push(rms);
        if (st.recent.length > 24) st.recent.shift();
        st.floor = Math.min(...st.recent);
      }
      const voiced = rms > Math.max(threshold, st.floor * 2.5);
      if (!st.active) {
        st.pre.push(data);
        if (st.pre.length > 5) st.pre.shift();
        if (voiced) {
          st.active = true;
          st.chunks = [...st.pre];
          st.pre = [];
          setSpeaking(true);
        }
        return;
      }
      st.chunks.push(data);
      // Silence is relative to the speaker's peak so background noise doesn't keep the utterance open.
      st.speech = Math.max(st.speech, rms);
      const stillVoiced = voiced && rms > st.speech * 0.15;
      if (stillVoiced) {
        st.voicedMs += frameMs;
        st.silentMs = 0;
      } else st.silentMs += frameMs;
      if (st.silentMs >= silenceMs || st.chunks.length * frameMs > 15000) flush();
    };

    if (ctx.state === "suspended") await ctx.resume();

    stream.getAudioTracks()[0].addEventListener("ended", stop);
    refs.current = { ctx, proc, stream, video };
    setListening(true);
  }, [onUtterance, settingsRef, stop]);

  // Returns a downscaled JPEG data URL of the shared screen, or null.
  const grabFrame = useCallback(() => {
    const v = refs.current.video;
    if (!v || !v.videoWidth) return null;
    const scale = Math.min(1, 1280 / v.videoWidth);
    const c = document.createElement("canvas");
    c.width = Math.round(v.videoWidth * scale);
    c.height = Math.round(v.videoHeight * scale);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.7);
  }, []);

  return { listening, level, speaking, start, stop, grabFrame };
}
