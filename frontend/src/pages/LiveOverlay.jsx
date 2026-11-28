import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "@/lib/api";
import { OverlayContent } from "@/components/Overlay";

// Standalone mini window (popup fallback) mirroring the live answer.
export default function LiveOverlay() {
  const [live, setLive] = useState({ question: "", answer: "", streaming: false });

  useEffect(() => {
    document.body.classList.add("pip-body");
    const id = setInterval(() => {
      axios.get(`${API}/live`).then((r) => setLive(r.data)).catch(() => {});
    }, 400);
    return () => clearInterval(id);
  }, []);

  return <OverlayContent question={live.question} answer={live.answer} busy={live.streaming} listening />;
}
