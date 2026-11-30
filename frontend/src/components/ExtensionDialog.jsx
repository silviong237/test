import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Download } from "lucide-react";

const STEPS = [
  "Télécharge le fichier ci-dessous puis décompresse-le (clic droit → Extraire tout).",
  "Dans Edge, ouvre edge://extensions et active « Mode développeur » (en bas à gauche).",
  "Clique sur « Charger l'extension décompressée » et choisis le dossier « souffleur-extension » (celui qui contient directement le fichier manifest.json).",
  "Ouvre Teams dans Edge (ou n'importe quelle page) : la bulle « Souffleur » apparaît en haut. Alt+S pour la masquer ou l'afficher.",
  "Garde cette page ouverte dans un autre onglet avec l'écoute lancée : chaque réponse s'affiche en direct dans la bulle.",
];

export const ExtensionDialog = ({ open, onOpenChange }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent className="profile-sheet max-w-lg" data-testid="extension-dialog">
      <DialogHeader>
        <DialogTitle className="font-display text-2xl text-white">Overlay sur Teams (Edge / Chrome)</DialogTitle>
        <DialogDescription className="text-white/50">
          Une bulle semi-transparente, déplaçable, au-dessus de Teams, qui affiche la réponse en direct.
        </DialogDescription>
      </DialogHeader>
      <ol className="space-y-3 text-sm text-white/80 list-decimal pl-5">
        {STEPS.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <a data-testid="download-extension-link" className="primary-btn w-fit" href="/souffleur-extension.zip" download>
        <Download size={16} /> Télécharger l'extension
      </a>
      <p className="text-xs text-white/40">
        Si tu partages ton écran dans Teams, la bulle sera visible : partage plutôt une seule fenêtre.
      </p>
    </DialogContent>
  </Dialog>
);
