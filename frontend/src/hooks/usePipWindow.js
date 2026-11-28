import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

const copyStyles = (target) => {
  [...document.styleSheets].forEach((sheet) => {
    try {
      const css = [...sheet.cssRules].map((r) => r.cssText).join("");
      const style = target.document.createElement("style");
      style.textContent = css;
      target.document.head.appendChild(style);
    } catch {
      if (sheet.href) {
        const link = target.document.createElement("link");
        link.rel = "stylesheet";
        link.href = sheet.href;
        target.document.head.appendChild(link);
      }
    }
  });
};

// Always-on-top floating window (Document Picture-in-Picture, Chrome/Edge 116+).
export function usePipWindow() {
  const [pip, setPip] = useState(null);

  const open = useCallback(async () => {
    if (!("documentPictureInPicture" in window)) {
      toast.error("Fenêtre flottante non prise en charge : utilise Chrome ou Edge à jour sur ordinateur");
      return;
    }
    try {
      const w = await window.documentPictureInPicture.requestWindow({ width: 560, height: 280 });
      copyStyles(w);
      w.document.body.className = "pip-body";
      w.addEventListener("pagehide", () => setPip(null));
      setPip(w);
    } catch {
      toast.error("Impossible d'ouvrir la fenêtre flottante, réessaie");
    }
  }, []);

  const close = useCallback(() => pip?.close(), [pip]);
  useEffect(() => () => pip?.close(), [pip]);

  return { pip, open, close };
}
