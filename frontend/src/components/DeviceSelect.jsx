import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

// Lists audio inputs (mic, "Mixage stéréo", virtual cables like VB-CABLE / BlackHole).
export const DeviceSelect = ({ value, onChange }) => {
  const [devices, setDevices] = useState([]);

  const load = useCallback(async () => {
    const list = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "audioinput");
    setDevices(list);
    return list;
  }, []);

  const authorize = async () => {
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      s.getTracks().forEach((t) => t.stop());
      load();
    } catch {
      toast.error("Accès aux périphériques refusé");
    }
  };

  useEffect(() => {
    load();
    navigator.mediaDevices.addEventListener("devicechange", load);
    return () => navigator.mediaDevices.removeEventListener("devicechange", load);
  }, [load]);

  const hasLabels = devices.some((d) => d.label);
  if (!hasLabels) {
    return (
      <button data-testid="authorize-devices-btn" className="ghost-btn" onClick={authorize}>
        Autoriser l'accès aux périphériques
      </button>
    );
  }
  return (
    <select
      data-testid="audio-device-select"
      className="device-select"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">Périphérique par défaut</option>
      {devices.map((d) => (
        <option key={d.deviceId} value={d.deviceId}>{d.label || "Périphérique audio"}</option>
      ))}
    </select>
  );
};
