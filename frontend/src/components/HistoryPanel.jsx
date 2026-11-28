import { Download, Trash2, RotateCcw } from "lucide-react";
import { API } from "@/lib/api";

export const HistoryPanel = ({ items, onClear, onPick, onNewSession }) => (
  <aside data-testid="history-panel" className="history">
    <button data-testid="new-session-btn" className="ghost-btn w-full justify-center mb-4 !text-xs" onClick={onNewSession}
      title="L'IA repart de zéro pour la cohérence, l'historique est conservé">
      <RotateCcw size={14} /> Nouvel entretien
    </button>
    <div className="flex items-center justify-between mb-4">
      <span className="mono-label whitespace-nowrap">Historique · {items.length}</span>
      {items.length > 0 && (
        <div className="flex gap-1">
          <a data-testid="export-history-txt" className="icon-btn text-xs flex items-center gap-1" href={`${API}/exchanges/export?format=txt`} title="Télécharger en texte">
            <Download size={14} /> TXT
          </a>
          <a data-testid="export-history-docx" className="icon-btn text-xs flex items-center gap-1" href={`${API}/exchanges/export?format=docx`} title="Télécharger en Word">
            <Download size={14} /> Word
          </a>
          <button data-testid="clear-history-btn" className="icon-btn" onClick={onClear} title="Effacer">
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
    {items.length === 0 && <p className="text-sm text-white/40">Les questions et réponses apparaîtront ici.</p>}
    <ul className="space-y-3">
      {items.map((e) => (
        <li key={e.id}>
          <button data-testid={`history-item-${e.id}`} className="history-item" onClick={() => onPick(e)}>
            <span className="text-amber-200/80 text-xs mb-1 line-clamp-2">{e.question}</span>
            <span className="text-white/60 text-xs line-clamp-2">{e.answer}</span>
          </button>
        </li>
      ))}
    </ul>
  </aside>
);
