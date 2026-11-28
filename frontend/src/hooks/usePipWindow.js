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

  const openPopup = () => {
    const w = window.open(`${window.location.origin}/?overlay=1`, "souffleur-overlay",
      "popup=yes,width=560,height=300,left=200,top=40");
    if (!w) toast.error("Fenêtre bloquée : autorise les pop-ups pour ce site");
    else toast("Mini-fenêtre ouverte. Pour qu'elle reste toujours au-dessus de Teams, ouvre l'appli dans un onglet à part puis reclique.", { duration: 6000 });
  };

  const open = useCallback(async () => {
    if (!("documentPictureInPicture" in window) || window.top !== window) {
      openPopup();
      return;
    }
    try {
      const w = await window.documentPictureInPicture.requestWindow({ width: 560, height: 280 });
      copyStyles(w);
      w.document.body.className = "pip-body";
      w.addEventListener("pagehide", () => setPip(null));
      setPip(w);
    } catch {
      openPopup();
    }
  }, []);

  const close = useCallback(() => pip?.close(), [pip]);
  useEffect(() => () => pip?.close(), [pip]);

  return { pip, open, close };
}
