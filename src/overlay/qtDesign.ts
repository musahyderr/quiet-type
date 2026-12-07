// Quiet Type: which pill design the recording overlay shows. Stored in localStorage,
// which the settings window and the overlay window share, so a change in settings
// reaches the overlay at once through the browser's "storage" event.
import { useEffect, useState } from "react";

export type QtDesign = "caret" | "bloom";
export const QT_DESIGNS: QtDesign[] = ["caret", "bloom"];
const KEY = "qt-pill-design";
// Saved under this name before the rename; read once so nobody loses their choice.
const OLD_KEY = "orbit-pill-design";

export function getQtDesign(): QtDesign {
  try {
    const v = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
    return v === "bloom" ? "bloom" : "caret";
  } catch {
    return "caret";
  }
}

export function setQtDesign(design: QtDesign) {
  try {
    localStorage.setItem(KEY, design);
  } catch {
    // Storage blocked: the overlay keeps its current design.
  }
}

export function useQtDesign(): QtDesign {
  const [design, setDesign] = useState<QtDesign>(getQtDesign);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setDesign(getQtDesign());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return design;
}
