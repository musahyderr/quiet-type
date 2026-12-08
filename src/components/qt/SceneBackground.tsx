import React, { useEffect, useRef } from "react";
import { runScene, type SceneId } from "@/lib/qtShaders";
import { useQtTheme } from "@/lib/qtTheme";

/**
 * The colour theme's living scene behind the whole settings window, under a
 * veil so text keeps its contrast. Slow (20 fps, 5 when the window isn't
 * focused, paused when hidden). "Original" paints nothing.
 */
const SceneBackground: React.FC<{
  /** Scene to paint when the theme is "Original" (the first-start screens). */
  fallback?: SceneId;
}> = ({ fallback }) => {
  const theme = useQtTheme();
  const ref = useRef<HTMLCanvasElement>(null);
  const scene: SceneId | null = theme === "prism" ? (fallback ?? null) : theme;

  useEffect(() => {
    const root = document.documentElement;
    if (scene) root.dataset.qtScene = scene;
    else delete root.dataset.qtScene;
    const cv = ref.current;
    const stop =
      scene && cv
        ? runScene(cv, scene, {
            fps: 20,
            idleFps: 5,
            maxDpr: 1,
          })
        : undefined;
    return () => {
      stop?.();
      delete root.dataset.qtScene;
    };
  }, [scene]);

  if (!scene) return null;
  return (
    <>
      <canvas ref={ref} className="qt-scene" aria-hidden="true" />
      <div className="qt-scene-veil" aria-hidden="true" />
    </>
  );
};

export default SceneBackground;
