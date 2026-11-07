import { useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";

export const Overlay = ({ pip, question, answer, busy, listening, speaking, level }) => {
  const [size, setSize] = useState(20);
  const [dim, setDim] = useState(false);
  const silent = answer.trim() === "—";

  return createPortal(
    <div className={`pip-shell ${dim ? "pip-dim" : ""}`} data-testid="overlay-window">
      <div className="pip-top">
        <span className={`pip-dot ${speaking ? "pip-dot-on" : listening ? "pip-dot-idle" : ""}`} />
        <div className="pip-wave"><div style={{ transform: `scaleX(${level})` }} /></div>
        <button className="pip-btn" onClick={() => setSize((s) => Math.max(13, s - 2))} data-testid="overlay-smaller-btn"><Minus size={12} /></button>
        <button className="pip-btn" onClick={() => setSize((s) => Math.min(34, s + 2))} data-testid="overlay-bigger-btn"><Plus size={12} /></button>
        <button className="pip-btn" onClick={() => setDim((d) => !d)} data-testid="overlay-dim-btn">{dim ? "Clair" : "Discret"}</button>
      </div>
      <p className="pip-question" data-testid="overlay-question">{question || (listening ? "À l'écoute..." : "Écoute en pause")}</p>
      <p className="pip-answer" style={{ fontSize: size }} data-testid="overlay-answer">
        {silent ? "…" : answer}
        {busy && <span className="caret" />}
      </p>
    </div>,
    pip.document.body,
  );
};
