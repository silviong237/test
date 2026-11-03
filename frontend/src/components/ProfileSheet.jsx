import { useEffect, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { FileText } from "lucide-react";
import { API } from "@/lib/api";

const FIELDS = [
  ["cv", "Mon CV"],
  ["offer", "L'offre de stage"],
  ["notes", "Mes notes (motivation, anecdotes, prétentions...)"],
];

export const ProfileSheet = () => {
  const [profile, setProfile] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    axios.get(`${API}/profile`).then((r) => setProfile(r.data));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      await axios.put(`${API}/profile`, profile);
      toast.success("Profil enregistré, l'IA l'utilisera dès la prochaine question");
    } catch {
      toast.error("Échec de l'enregistrement");
    } finally {
      setSaving(false);
    }
  };

  const reset = async () => {
    const { data } = await axios.post(`${API}/profile/reset`);
    setProfile(data);
    toast("Profil réinitialisé");
  };

  return (
    <Sheet>
      <SheetTrigger asChild>
        <button data-testid="open-profile-btn" className="ghost-btn">
          <FileText size={16} /> CV & offre
        </button>
      </SheetTrigger>
      <SheetContent side="right" className="profile-sheet w-full sm:max-w-2xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="font-display text-2xl text-white">Ce que l'IA sait de toi</SheetTitle>
        </SheetHeader>
        {profile && (
          <div className="mt-6 space-y-6">
            {FIELDS.map(([key, label]) => (
              <label key={key} className="block">
                <span className="mono-label">{label}</span>
                <Textarea
                  data-testid={`profile-${key}-input`}
                  className="mt-2 min-h-[180px] bg-black/30 border-white/10 text-sm"
                  value={profile[key]}
                  onChange={(e) => setProfile({ ...profile, [key]: e.target.value })}
                />
              </label>
            ))}
            <div className="flex gap-3">
              <button data-testid="save-profile-btn" className="primary-btn" onClick={save} disabled={saving}>
                {saving ? "Enregistrement..." : "Enregistrer"}
              </button>
              <button data-testid="reset-profile-btn" className="ghost-btn" onClick={reset}>Réinitialiser</button>
            </div>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
};
