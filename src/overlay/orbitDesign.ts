// Orbit: which pill design the recording overlay shows. Stored in localStorage,
// which the settings window and the overlay window share, so a change in settings
// reaches the overlay at once through the browser's "storage" event.
import { useEffect, useState } from "react";

export type OrbitDesign = "caret" | "bloom";
export const ORBIT_DESIGNS: OrbitDesign[] = ["caret", "bloom"];
const KEY = "orbit-pill-design";

export function getOrbitDesign(): OrbitDesign {
  try {
    const v = localStorage.getItem(KEY);
    return v === "bloom" ? "bloom" : "caret";
  } catch {
    return "caret";
  }
}

export function setOrbitDesign(design: OrbitDesign) {
  try {
    localStorage.setItem(KEY, design);
  } catch {
    // Storage blocked: the overlay keeps its current design.
  }
}

export function useOrbitDesign(): OrbitDesign {
  const [design, setDesign] = useState<OrbitDesign>(getOrbitDesign);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KEY) setDesign(getOrbitDesign());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);
  return design;
}
