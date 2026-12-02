import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Send, Loader2 } from "lucide-react";
import { API, streamAnswer, transcribe } from "@/lib/api";
import { useTabListener } from "@/hooks/useTabListener";
import { ControlBar } from "@/components/ControlBar";
import { HistoryPanel } from "@/components/HistoryPanel";
import { PrepSheet } from "@/components/PrepSheet";
import { Overlay } from "@/components/Overlay";
import { usePipWindow } from "@/hooks/usePipWindow";
import { ExtensionDialog } from "@/components/ExtensionDialog";
import { ReviseBar } from "@/components/ReviseBar";
import { FileText, PictureInPicture2, Layers } from "lucide-react";

const SOURCE_HINTS = {
  system: "Capte le son de toutes les applis (Teams, Zoom, Meet...). Dans la fenêtre de partage, choisis « Écran entier » et coche « Partager aussi l'audio du système ». Fonctionne sur Windows avec Chrome ou Edge.",
  tab: "Capte le son d'un seul onglet du navigateur (Teams web, Meet...). Coche « Partager aussi l'audio de l'onglet ».",
  device: "Écoute un micro ou un périphérique d'entrée : « Mixage stéréo », VB-CABLE (Windows) ou BlackHole (Mac) pour récupérer le son d'une appli.",
};

export default function Copilot() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [typed, setTyped] = useState("");
  const [history, setHistory] = useState([]);
  const [settings, setSettings] = useState({ threshold: 0.008, silenceMs: 1000 });
  const [source, setSource] = useState("system");
  const [deviceId, setDeviceId] = useState("");
  const lastAskRef = useRef({ q: "", at: 0 });
  const seqRef = useRef(0);
  const lastSeqRef = useRef(0);
  const settingsRef = useRef(settings);
  const abortRef = useRef(null);
  const contextRef = useRef([]);
  const [seeScreen, setSeeScreen] = useState(true);
  const seeScreenRef = useRef(seeScreen);
  seeScreenRef.current = seeScreen;
  const grabRef = useRef(null);
  const [extOpen, setExtOpen] = useState(false);
  settingsRef.current = settings;

  const loadHistory = () => axios.get(`${API}/exchanges`).then((r) => setHistory(r.data));
  const [profile, setProfile] = useState(null);
  const overlay = usePipWindow();
  const [prepOpen, setPrepOpen] = useState(false);
  useEffect(() => {
    loadHistory();
    axios.get(`${API}/profile`).then((r) => setProfile(r.data));
  }, []);
  const offerTitle = (profile?.offer || "").split("\n").find((l) => l.trim())?.slice(0, 80);
  const needsPrep = profile && !profile.cv.trim();

  const revise = async (mode) => {
    if (!question || !answer.trim() || busy) return;
    const previous = answer;
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setAnswer("");
    setBusy(true);
    try {
      await streamAnswer({ question, mode, previous, signal: ctrl.signal, onDelta: (d) => setAnswer((a) => a + d) });
      loadHistory();
    } catch (e) {
      if (e.name !== "AbortError") { toast.error("Impossible de retravailler la réponse"); setAnswer(previous); }
    } finally {
      if (abortRef.current === ctrl) setBusy(false);
    }
  };

  const ask = useCallback(async (q, forceScreen = false) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setQuestion(q);
    setAnswer("");
    setBusy(true);
    const context = [...contextRef.current];
    contextRef.current = [...contextRef.current, q].slice(-4);
    const screenshot = (seeScreenRef.current || forceScreen) ? grabRef.current?.() || null : null;
    try {
      await streamAnswer({ question: q, context, screenshot, signal: ctrl.signal, onDelta: (d) => setAnswer((a) => a + d) });
      loadHistory();
    } catch (e) {
      if (e.name !== "AbortError") toast.error(e.message === "BUDGET"
        ? "Crédit IA épuisé : recharge ta clé universelle (Profil → Universal Key → Add Balance)"
        : "Impossible de générer la réponse", { id: "answer-error", duration: 8000 });
    } finally {
      if (abortRef.current === ctrl) setBusy(false);
    }
  }, []);

  const onUtterance = useCallback(async (blob) => {
    const seq = ++seqRef.current;
    setTranscribing(true);
    try {
      const text = await transcribe(blob);
      if (seq < lastSeqRef.current) return;
      lastSeqRef.current = seq;
      if (!text || !text.trim()) {
        toast("Son capté mais aucune parole comprise — rapproche-toi ou monte la sensibilité", { id: "stt-empty" });
        return;
      }
      const last = lastAskRef.current;
      // A fragment arriving right after an unfinished previous one is the same question, cut by a pause.
      const canMerge = Date.now() - last.at < 3500 && !last.q.trim().endsWith("?");
      const merged = canMerge ? `${last.q} ${text}` : text;
      if (merged !== text) contextRef.current = contextRef.current.slice(0, -1);
      lastAskRef.current = { q: merged, at: Date.now() };
      ask(merged);
    } catch (e) {
      toast.error("Transcription échouée, réessaie de reposer la question", { id: "stt-error" });
      console.error("transcribe", e?.response?.status, e?.message);
    } finally {
      setTranscribing(false);
    }
  }, [ask]);

  const listener = useTabListener({ onUtterance, settingsRef });
  grabRef.current = listener.grabFrame;

  const askScreen = () => {
    if (!listener.grabFrame()) {
      toast.error("Lance d'abord l'écoute avec « Tout l'ordinateur » ou « Un onglet » pour que l'IA voie l'écran");
      return;
    }
    ask("Réponds à la question ou à l'exercice affiché à l'écran.", true);
  };

  const startListening = async () => {
    try {
      await listener.start(source, deviceId);
      toast.success("Écoute activée");
    } catch (e) {
      const msg = e.message === "NO_AUDIO"
        ? source === "system"
          ? "Aucun son partagé : choisis « Écran entier » et coche « Partager aussi l'audio du système »"
          : "Aucun son partagé : coche « Partager l'audio » dans la fenêtre de partage"
        : e.name === "NotAllowedError" ? "Partage annulé ou refusé" : "Impossible de démarrer l'écoute";
      toast.error(msg);
    }
  };

  const submitTyped = (e) => {
    e.preventDefault();
    if (!typed.trim()) return;
    ask(typed.trim());
    setTyped("");
  };

  const clearHistory = async () => {
    await axios.delete(`${API}/exchanges`);
    contextRef.current = [];
    setHistory([]);
  };

  const newSession = async () => {
    await axios.post(`${API}/session/new`);
    contextRef.current = [];
    lastAskRef.current = { q: "", at: 0 };
    setQuestion("");
    setAnswer("");
    toast.success("Nouvel entretien : l'IA repart de zéro (historique conservé)");
  };

  const silent = answer.trim() === "—";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <span className="mono-label" data-testid="offer-title">Souffleur d'entretien{offerTitle ? ` · ${offerTitle}` : ""}</span>
          <h1 className="font-display text-3xl sm:text-4xl mt-1">Respire. Lis.</h1>
        </div>
        <div className="flex flex-wrap gap-3">
          <button data-testid="open-extension-btn" className="ghost-btn" onClick={() => setExtOpen(true)}>
            <Layers size={16} /> Overlay sur Teams (Edge)
          </button>
          <button data-testid="open-overlay-btn" className="ghost-btn" onClick={overlay.pip ? overlay.close : overlay.open}>
            <PictureInPicture2 size={16} /> {overlay.pip ? "Fermer la fenêtre flottante" : "Fenêtre flottante"}
          </button>
          <button data-testid="open-profile-btn" className="ghost-btn" onClick={() => setPrepOpen(true)}>
            <FileText size={16} /> Préparer l'entretien
          </button>
        </div>
        {overlay.pip && (
          <Overlay pip={overlay.pip} question={question} answer={answer} busy={busy}
            listening={listener.listening} speaking={listener.speaking} level={listener.level} />
        )}
        <PrepSheet open={prepOpen} onOpenChange={setPrepOpen} profile={profile} onSaved={setProfile} />
        <ExtensionDialog open={extOpen} onOpenChange={setExtOpen} />
      </header>

      <ControlBar
        listening={listener.listening} level={listener.level} speaking={listener.speaking}
        onStart={startListening} onStop={listener.stop} settings={settings} setSettings={setSettings}
        source={source} setSource={setSource} deviceId={deviceId} setDeviceId={setDeviceId}
        seeScreen={seeScreen} setSeeScreen={setSeeScreen} onAskScreen={askScreen}
      />
      {!listener.listening && (
        <p className="source-hint" data-testid="source-hint">{SOURCE_HINTS[source]}</p>
      )}

      <main className="stage">
        <section className="prompter">
          <div className="question-line" data-testid="current-question">
            {transcribing && <Loader2 size={14} className="animate-spin inline mr-2" />}
            {question ? `« ${question} »` : "La question entendue s'affichera ici."}
          </div>
          <div data-testid="answer-text" className={`answer ${busy ? "is-streaming" : ""}`}>
            {silent ? <span className="text-white/30 text-2xl">Pas une question — j'attends la suite.</span>
              : answer || (!busy && (needsPrep
                ? <span className="placeholder">Commence par charger ton CV et l'offre.{" "}
                    <button data-testid="empty-prep-btn" className="text-amber-300 underline underline-offset-4" onClick={() => setPrepOpen(true)}>Préparer l'entretien</button>
                  </span>
                : <span className="placeholder">Lance l'écoute, partage ton écran ou ton onglet avec l'audio, et la réponse apparaîtra ici en quelques secondes.</span>))}
            {busy && <span className="caret" />}
          </div>
          {question && answer.trim() && !busy && !silent && <ReviseBar onRevise={revise} />}
          <form onSubmit={submitTyped} className="typed-form">
            <input
              data-testid="manual-question-input"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              placeholder="Ou tape une question pour t'entraîner..."
            />
            <button data-testid="manual-question-submit" type="submit" className="icon-btn"><Send size={16} /></button>
          </form>
        </section>
        <HistoryPanel items={history} onClear={clearHistory} onNewSession={newSession} onPick={(e) => { setQuestion(e.question); setAnswer(e.answer); }} />
      </main>
    </div>
  );
}
