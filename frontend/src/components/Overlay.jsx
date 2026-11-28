import { useState } from "react";
import { createPortal } from "react-dom";
import { Minus, Plus } from "lucide-react";

export const OverlayContent = ({ question, answer, busy, listening, speaking, level = 0 }) => {
  const [size, setSize] = useState(20);
  const [dim, setDim] = useState(false);
  const silent = answer.trim() === "—";

  return (
    <div className={`pip-shell ${dim ? "pip-dim" : ""}`} data-testid="overlay-window">
      <div className="pip-top">
        <span className={`pip-dot ${speaking || busy ? "pip-dot-on" : listening ? "pip-dot-idle" : ""}`} />
        <div className="pip-wave"><div style={{ transform: `scaleX(${level})` }} /></div>
        <button className="pip-btn" onClick={() => setSize((s) => Math.max(13, s - 2))} data-testid="overlay-smaller-btn"><Minus size={12} /></button>
        <button className="pip-btn" onClick={() => setSize((s) => Math.min(34, s + 2))} data-testid="overlay-bigger-btn"><Plus size={12} /></button>
        <button className="pip-btn" onClick={() => setDim((d) => !d)} data-testid="overlay-dim-btn">{dim ? "Clair" : "Discret"}</button>
      </div>
      <p className="pip-question" data-testid="overlay-question">{question || (listening ? "À l'écoute..." : "En attente d'une question...")}</p>
      <p className="pip-answer" style={{ fontSize: size }} data-testid="overlay-answer">
        {silent ? "…" : answer}
        {busy && <span className="caret" />}
      </p>
    </div>
  );
};

export const Overlay = ({ pip, ...props }) => createPortal(<OverlayContent {...props} />, pip.document.body);
