import { Minimize2, Feather, Maximize2, RefreshCw } from "lucide-react";

const ACTIONS = [
  ["shorter", "Plus court", Minimize2],
  ["simpler", "Plus naturel", Feather],
  ["develop", "Développer", Maximize2],
  ["rephrase", "Reformuler", RefreshCw],
];

export const ReviseBar = ({ onRevise }) => (
  <div className="flex flex-wrap gap-2" data-testid="revise-bar">
    {ACTIONS.map(([mode, label, Icon]) => (
      <button key={mode} data-testid={`revise-${mode}-btn`} className="ghost-btn !py-1.5 !px-3 !text-xs" onClick={() => onRevise(mode)}>
        <Icon size={13} /> {label}
      </button>
    ))}
  </div>
);
