import axios from "axios";

export const API = `${process.env.REACT_APP_BACKEND_URL}/api`;

export async function transcribe(blob, attempts = 3) {
  for (let i = 1; ; i++) {
    const fd = new FormData();
    fd.append("audio", blob, "question.wav");
    try {
      const { data } = await axios.post(`${API}/transcribe`, fd, { timeout: 20000 });
      return data.text;
    } catch (e) {
      const status = e?.response?.status;
      if (i >= attempts || (status >= 400 && status < 500)) throw e;
      await new Promise((r) => setTimeout(r, 400 * i));
    }
  }
}

export async function streamAnswer({ question, context, screenshot, mode, previous, signal, onDelta }) {
  const res = await fetch(`${API}/answer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, context, screenshot, mode, previous }),
    signal,
  });
  if (!res.ok) throw new Error("answer failed");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop();
    for (const p of parts) {
      if (!p.startsWith("data: ")) continue;
      const msg = JSON.parse(p.slice(6));
      if (msg.error) throw new Error(msg.error);
      if (msg.delta) onDelta(msg.delta);
    }
  }
}
