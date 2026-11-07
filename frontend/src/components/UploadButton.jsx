import { useRef, useState } from "react";
import axios from "axios";
import { toast } from "sonner";
import { Loader2, Upload } from "lucide-react";
import { API } from "@/lib/api";

export async function extractFile(file) {
  const fd = new FormData();
  fd.append("file", file);
  const { data } = await axios.post(`${API}/extract`, fd);
  return data;
}

export const errMsg = (e) => e?.response?.data?.detail || "Lecture du fichier impossible";

// Button that reads one or several files and returns their extracted text.
export const UploadButton = ({ testId, label, multiple = false, onFiles }) => {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);

  const handle = async (e) => {
    const files = [...e.target.files];
    e.target.value = "";
    if (!files.length) return;
    setBusy(true);
    const results = [];
    for (const f of files) {
      try {
        results.push(await extractFile(f));
      } catch (err) {
        toast.error(`${f.name} : ${errMsg(err)}`);
      }
    }
    setBusy(false);
    if (results.length) onFiles(results);
  };

  return (
    <>
      <input ref={ref} type="file" hidden multiple={multiple} accept=".pdf,.docx,.txt,.md" onChange={handle} data-testid={`${testId}-file`} />
      <button type="button" data-testid={testId} className="ghost-btn !py-1.5 !text-xs" onClick={() => ref.current?.click()} disabled={busy}>
        {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} {label}
      </button>
    </>
  );
};
