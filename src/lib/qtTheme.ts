import { useEffect, useState } from "react";

// Quiet Type: the website's colour themes, as the six page accents of the
// settings window. Stored in localStorage; applied as CSS variables on <html>
// so qt.css picks them up per page. Pale website colours are deepened a little
// so they still read on the light background.

export type QtTheme =
  | "prism"
  | "synth"
  | "aero"
  | "graphite"
  | "candy"
  | "lagoon";

export const QT_THEME_KEY = "qt-colour-theme";
const KEY = QT_THEME_KEY;

/** Page order the accents follow. */
const PAGES = [
  "general",
  "models",
  "history",
  "advanced",
  "postprocessing",
  "about",
] as const;

type Accents = readonly [string, string, string, string, string, string];

export const QT_THEMES: Record<QtTheme, Accents> = {
  prism: ["#ec8070", "#8e68de", "#5cc4b0", "#d668a8", "#ecba68", "#4e70e2"],
  synth: ["#ff3f7f", "#aa5cdc", "#20c8ba", "#ff6eaa", "#f0962a", "#ffb347"],
  aero: ["#1e90ff", "#0a5fb0", "#14beaf", "#60b414", "#3aa9e6", "#2f7fd8"],
  graphite: ["#608eff", "#8494b0", "#84a8ff", "#6f7a8e", "#9aa6ba", "#4f78e6"],
  candy: ["#ff4f86", "#9c87ff", "#3fcfa4", "#f07ab8", "#f0a08a", "#c47fe8"],
  lagoon: ["#ff6f61", "#0b8a9f", "#3fd0c4", "#ff8f7a", "#d9b870", "#2aa8b8"],
};

export const QT_THEME_IDS = Object.keys(QT_THEMES) as QtTheme[];

const isTheme = (v: string | null): v is QtTheme =>
  v !== null && Object.prototype.hasOwnProperty.call(QT_THEMES, v);

export function getQtTheme(): QtTheme {
  try {
    const v = localStorage.getItem(KEY);
    return isTheme(v) ? v : "prism";
  } catch {
    return "prism";
  }
}

export function applyQtTheme(theme: QtTheme) {
  const style = document.documentElement.style;
  QT_THEMES[theme].forEach((colour, i) =>
    style.setProperty(`--qt-a-${PAGES[i]}`, colour),
  );
}

const CHANGE = "qt-theme-change";

export function setQtTheme(theme: QtTheme) {
  applyQtTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Storage blocked: the theme lasts until the window closes.
  }
  window.dispatchEvent(new CustomEvent(CHANGE, { detail: theme }));
}

/** The current colour theme, updated when it is changed in this window. */
export function useQtTheme(): QtTheme {
  const [theme, setTheme] = useState<QtTheme>(getQtTheme);
  useEffect(() => {
    const on = (e: Event) => {
      const v = (e as CustomEvent<string>).detail;
      if (isTheme(v)) setTheme(v);
    };
    window.addEventListener(CHANGE, on);
    return () => window.removeEventListener(CHANGE, on);
  }, []);
  return theme;
}

type Rgb = [number, number, number];

/** The recording pill's glow: the website demo pill's six colours per theme. */
export const QT_PILL_PALETTES: Record<QtTheme, Rgb[]> = {
  prism: [
    [78, 112, 226],
    [142, 104, 222],
    [214, 104, 168],
    [236, 128, 112],
    [236, 186, 104],
    [92, 196, 176],
  ],
  synth: [
    [255, 63, 127],
    [90, 27, 110],
    [255, 179, 71],
    [255, 110, 170],
    [46, 230, 214],
    [255, 226, 154],
  ],
  aero: [
    [30, 144, 255],
    [126, 211, 33],
    [111, 208, 255],
    [10, 95, 176],
    [200, 245, 140],
    [63, 240, 224],
  ],
  graphite: [
    [96, 142, 255],
    [168, 176, 190],
    [62, 68, 80],
    [214, 220, 230],
    [132, 168, 255],
    [236, 239, 244],
  ],
  candy: [
    [255, 158, 203],
    [185, 167, 255],
    [255, 210, 191],
    [143, 240, 208],
    [255, 79, 134],
    [217, 164, 242],
  ],
  lagoon: [
    [63, 208, 196],
    [255, 111, 97],
    [244, 227, 184],
    [11, 110, 127],
    [255, 163, 143],
    [120, 230, 220],
  ],
};
