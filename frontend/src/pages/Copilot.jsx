import { useCallback, useEffect, useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Send, Loader2 } from "lucide-react";
import { API, streamAnswer, transcribe } from "@/lib/api";
import { useTabListener } from "@/hooks/useTabListener";
import { ControlBar } from "@/components/ControlBar";
import { HistoryPanel } from "@/components/HistoryPanel";
import { ProfileSheet } from "@/components/ProfileSheet";

export default function Copilot() {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [typed, setTyped] = useState("");
  const [history, setHistory] = useState([]);
  const [settings, setSettings] = useState({ threshold: 0.008, silenceMs: 1000 });
  const [source, setSource] = useState("tab");
  const lastAskRef = useRef({ q: "", at: 0 });
  const settingsRef = useRef(settings);
  const abortRef = useRef(null);
  const contextRef = useRef([]);
  settingsRef.current = settings;

  const loadHistory = () => axios.get(`${API}/exchanges`).then((r) => setHistory(r.data));
  useEffect(() => { loadHistory(); }, []);

  const ask = useCallback(async (q) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setQuestion(q);
    setAnswer("");
    setBusy(true);
    const context = [...contextRef.current];
    contextRef.current = [...contextRef.current, q].slice(-4);
    try {
      await streamAnswer({ question: q, context, signal: ctrl.signal, onDelta: (d) => setAnswer((a) => a + d) });
      loadHistory();
    } catch (e) {
      if (e.name !== "AbortError") toast.error("Impossible de générer la réponse");
    } finally {
      if (abortRef.current === ctrl) setBusy(false);
    }
  }, []);

  const onUtterance = useCallback(async (blob) => {
    setTranscribing(true);
    try {
      const text = await transcribe(blob);
      if (!text || text.split(/\s+/).length < 2) return;
      const last = lastAskRef.current;
      // A fragment arriving right after the previous one is the same question, cut by a pause.
      const merged = Date.now() - last.at < 5000 ? `${last.q} ${text}` : text;
      if (merged !== text) contextRef.current = contextRef.current.slice(0, -1);
      lastAskRef.current = { q: merged, at: Date.now() };
      ask(merged);
    } catch {
      toast.error("Transcription échouée");
    } finally {
      setTranscribing(false);
    }
  }, [ask]);

  const listener = useTabListener({ onUtterance, settingsRef });

  const startListening = async () => {
    try {
      await listener.start(source);
      toast.success("Écoute activée");
    } catch (e) {
      toast.error(e.message === "NO_AUDIO"
        ? "Aucun son partagé : coche « Partager l'audio » dans la fenêtre de partage"
        : "Partage annulé");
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

  const silent = answer.trim() === "—";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <span className="mono-label">Souffleur · entretien Eiffage Génie Civil · IA & SIRH</span>
          <h1 className="font-display text-3xl sm:text-4xl mt-1">Silvio, respire. Lis.</h1>
        </div>
        <ProfileSheet />
      </header>

      <ControlBar
        listening={listener.listening} level={listener.level} speaking={listener.speaking}
        onStart={startListening} onStop={listener.stop} settings={settings} setSettings={setSettings}
        source={source} setSource={setSource}
      />

      <main className="stage">
        <section className="prompter">
          <div className="question-line" data-testid="current-question">
            {transcribing && <Loader2 size={14} className="animate-spin inline mr-2" />}
            {question ? `« ${question} »` : "La question entendue s'affichera ici."}
          </div>
          <div data-testid="answer-text" className={`answer ${busy ? "is-streaming" : ""}`}>
            {silent ? <span className="text-white/30 text-2xl">Pas une question — j'attends la suite.</span>
              : answer || (!busy && <span className="placeholder">Lance l'écoute, partage l'onglet Teams avec l'audio, et la réponse apparaîtra ici en quelques secondes.</span>)}
            {busy && <span className="caret" />}
          </div>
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
        <HistoryPanel items={history} onClear={clearHistory} onPick={(e) => { setQuestion(e.question); setAnswer(e.answer); }} />
      </main>
    </div>
  );
}
