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
    const cv = ref.current;
    if (!scene || !cv) return;
    // The overlay never has focus, so both rates are the same.
    return runScene(cv, scene, { fps: 20, idleFps: 20, fieldScale: 3, maxDpr: 2 });
  }, [scene]);
  if (!scene) return null;
  return (
    <canvas
      ref={ref}
      className="qt-card-scene"
      data-scene={scene}
      aria-hidden="true"
    />
  );
};

export default QtCardScene;
