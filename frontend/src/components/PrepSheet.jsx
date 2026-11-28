import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { FileText, X } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { API } from "@/lib/api";
import { UploadButton } from "@/components/UploadButton";

const MODELS = [
  ["gpt-5.6-terra", "Rapide + humain — réponse quasi instantanée, recommandé"],
  ["gpt-5.6-luna", "Éclair — le plus rapide"],
  ["claude-sonnet-5-5", "Claude Sonnet 5.5 — très naturel, plus lent"],
  ["claude-opus-5-5", "Claude Opus 5.5 — le plus intelligent, un peu plus lent"],
  ["gpt-5.5", "GPT 5.5 — très bon en technique"],
  ["gpt-6-luna", "GPT 6 Luna — le plus rapide"],
];

const Field = ({ id, label, hint, value, onChange, upload }) => (
  <div>
    <div className="flex items-center justify-between gap-3">
      <span className="mono-label">{label}</span>
      {upload}
    </div>
    {hint && <p className="text-xs text-white/40 mt-1">{hint}</p>}
    <Textarea
      data-testid={`profile-${id}-input`}
      className="mt-2 min-h-[160px] bg-black/30 border-white/10 text-sm"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  </div>
);

export const PrepSheet = ({ open, onOpenChange, profile, onSaved }) => {
  const [draft, setDraft] = useState(profile);
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) setDraft(profile); }, [open, profile]);
  if (!draft) return null;

  const set = (k) => (v) => setDraft((d) => ({ ...d, [k]: v }));
  const addDocs = (files) => setDraft((d) => ({
    ...d, documents: [...d.documents, ...files.map((f) => ({ id: crypto.randomUUID(), name: f.name, text: f.text }))],
  }));
  const removeDoc = (id) => setDraft((d) => ({ ...d, documents: d.documents.filter((x) => x.id !== id) }));

  const save = async () => {
    setSaving(true);
    try {
      const { data } = await axios.put(`${API}/profile`, draft);
      onSaved(data);
      toast.success("Préparation enregistrée, l'IA l'utilisera dès la prochaine question");
      onOpenChange(false);
    } catch {
      toast.error("Échec de l'enregistrement");
    } finally {
      setSaving(false);
    }
  };

  const clearAll = () => setDraft((d) => ({ cv: "", offer: "", notes: "", documents: [], model: d.model }));

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="profile-sheet w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl text-white">Préparer l'entretien</SheetTitle>
          <SheetDescription className="text-white/50">Charge ton CV, l'offre et tout ce qui peut aider l'IA à répondre comme toi.</SheetDescription>
        </SheetHeader>
        <div className="mt-6 space-y-7">
          <Field id="cv" label="1 · Ton CV" value={draft.cv} onChange={set("cv")}
            upload={<UploadButton testId="upload-cv-btn" label="Charger le CV" onFiles={([f]) => set("cv")(f.text)} />} />
          <Field id="offer" label="2 · L'offre" hint="Colle l'annonce ou charge-la en PDF." value={draft.offer} onChange={set("offer")}
            upload={<UploadButton testId="upload-offer-btn" label="Charger l'offre" onFiles={([f]) => set("offer")(f.text)} />} />
          <Field id="notes" label="3 · Infos supplémentaires" value={draft.notes} onChange={set("notes")}
            hint="Motivation, pourquoi cette entreprise, véhicule, logement, prétentions, anecdotes, points à mettre en avant..." />
          <div>
            <div className="flex items-center justify-between gap-3">
              <span className="mono-label">4 · Documents ({draft.documents.length})</span>
              <UploadButton testId="upload-docs-btn" label="Ajouter des documents" multiple onFiles={addDocs} />
            </div>
            <p className="text-xs text-white/40 mt-1">Doc de projet, rapport de stage, présentation de l'entreprise... (PDF, DOCX, TXT)</p>
            <ul className="mt-3 space-y-2" data-testid="documents-list">
              {draft.documents.map((d) => (
                <li key={d.id} className="doc-chip" data-testid={`document-${d.id}`}>
                  <FileText size={14} className="text-amber-300 shrink-0" />
                  <span className="truncate flex-1">{d.name}</span>
                  <span className="text-white/30 text-xs">{d.text.length < 1000 ? `${d.text.length} car.` : `${Math.round(d.text.length / 1000)}k car.`}</span>
                  <button data-testid={`remove-document-${d.id}`} className="icon-btn !p-1" onClick={() => removeDoc(d.id)}><X size={14} /></button>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <span className="mono-label">5 · Intelligence de l'IA</span>
            <select data-testid="model-select" className="device-select mt-2 w-full !max-w-none !rounded-lg"
              value={draft.model} onChange={(e) => set("model")(e.target.value)}>
              {MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </div>
          <div className="flex gap-3 pb-6">
            <button data-testid="save-profile-btn" className="primary-btn" onClick={save} disabled={saving}>
              {saving ? "Enregistrement..." : "Enregistrer"}
            </button>
            <button data-testid="clear-profile-btn" className="ghost-btn" onClick={clearAll}>Tout vider</button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
};
