import { Radio, Square } from "lucide-react";
import { Slider } from "@/components/ui/slider";

export const ControlBar = ({ listening, level, speaking, onStart, onStop, settings, setSettings }) => (
  <div className="controls">
    {listening ? (
      <button data-testid="stop-listening-btn" className="stop-btn" onClick={onStop}>
        <Square size={16} /> Arrêter l'écoute
      </button>
    ) : (
      <button data-testid="start-listening-btn" className="primary-btn" onClick={onStart}>
        <Radio size={16} /> Écouter Teams
      </button>
    )}
    <div className="meter" data-testid="audio-level-meter">
      <div className="meter-fill" style={{ transform: `scaleX(${level})` }} />
    </div>
    <span data-testid="listening-status" className={`status ${speaking ? "status-on" : ""}`}>
      {!listening ? "En pause" : speaking ? "Le recruteur parle..." : "À l'écoute"}
    </span>
    <div className="slider-group">
      <span className="mono-label">Sensibilité</span>
      <Slider
        data-testid="sensitivity-slider"
        className="w-28"
        min={0.002} max={0.05} step={0.001}
        value={[0.052 - settings.threshold]}
        onValueChange={([v]) => setSettings((s) => ({ ...s, threshold: 0.052 - v }))}
      />
    </div>
    <div className="slider-group">
      <span className="mono-label">Pause {(settings.silenceMs / 1000).toFixed(1)}s</span>
      <Slider
        data-testid="silence-slider"
        className="w-28"
        min={600} max={3000} step={100}
        value={[settings.silenceMs]}
        onValueChange={([v]) => setSettings((s) => ({ ...s, silenceMs: v }))}
      />
    </div>
  </div>
);
