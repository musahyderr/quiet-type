import React, { useEffect, useRef, useState } from "react";
import { runScene } from "@/lib/qtScenes";
import { getQtTheme, QT_THEME_KEY, type QtTheme } from "@/lib/qtTheme";

/**
 * Quiet Type: the colour theme's scene, softly behind the recording pill's
 * glass while you talk. Follows the theme picked in settings through the
 * shared localStorage. "Original" shows the plain glass.
 */
const QtCardScene: React.FC = () => {
  const [theme, setTheme] = useState<QtTheme>(getQtTheme);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const on = (e: StorageEvent) => {
      if (e.key === QT_THEME_KEY) setTheme(getQtTheme());
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
  }, []);
  const scene = theme === "prism" ? null : theme;
  useEffect(() => {
    const root = document.documentElement;
    if (scene) root.dataset.qtScene = scene;
    else delete root.dataset.qtScene;
    const cv = ref.current;
    if (!scene || !cv)
      return () => {
        delete root.dataset.qtScene;
      };
    // The overlay never has focus, so both rates are the same.
    // Painted as a 240px-tall window onto the scene, so the pill shows a
    // real slice of it rather than the whole thing squeezed small.
    const stop = runScene(cv, scene, {
      fps: 20,
      idleFps: 20,
      fieldScale: 3,
      maxDpr: 2,
      virtualHeight: 240,
      // Skip frames while the card is closed (its scene is faded out).
      isActive: () => getComputedStyle(cv).opacity !== "0",
    });
    return () => {
      stop();
      delete root.dataset.qtScene;
    };
  }, [scene]);
  if (!scene) return null;
  return (
    <>
      <canvas
        ref={ref}
        className="qt-card-scene"
        data-scene={scene}
        aria-hidden="true"
      />
      <div className="qt-card-scene qt-card-scrim" aria-hidden="true" />
    </>
  );
};

export default QtCardScene;
