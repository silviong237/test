import { Trash2 } from "lucide-react";

export const HistoryPanel = ({ items, onClear, onPick }) => (
  <aside data-testid="history-panel" className="history">
    <div className="flex items-center justify-between mb-4">
      <span className="mono-label">Historique · {items.length}</span>
      {items.length > 0 && (
        <button data-testid="clear-history-btn" className="icon-btn" onClick={onClear} title="Effacer">
          <Trash2 size={14} />
        </button>
      )}
    </div>
    {items.length === 0 && <p className="text-sm text-white/40">Les questions et réponses apparaîtront ici.</p>}
    <ul className="space-y-3">
      {items.map((e) => (
        <li key={e.id}>
          <button data-testid={`history-item-${e.id}`} className="history-item" onClick={() => onPick(e)}>
            <span className="block text-amber-200/80 text-xs mb-1 line-clamp-2">{e.question}</span>
            <span className="block text-white/60 text-xs line-clamp-2">{e.answer}</span>
          </button>
        </li>
      ))}
    </ul>
  </aside>
);
