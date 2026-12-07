// Quiet Type: the recording pill's living layer, drawn on one canvas behind the words.
//
// Both designs share a soft prismatic glow at the bottom of the glass: several
// lobes of muted rainbow light that drift, rise and fall on their own, slowly
// trade colours, and swell or flare with your voice.
//
//   "caret" - the mercury is the cursor: a silver bead at the end of your words
//             that rolls forward and ripples as each word lands.
//   "bloom" - the mercury is a halftone sphere of tiny dots beside your words
//             that blooms into petals as you speak.
import React, { useEffect, useRef } from "react";
import type { QtDesign } from "./qtDesign";
import { getQtTheme, QT_PILL_PALETTES, QT_THEME_KEY } from "@/lib/qtTheme";

type Props = {
  design: QtDesign;
  levels: number[];
  ready: boolean;
  calm?: boolean; // transcribing / processing
  open?: boolean; // live text is showing
  leaving?: boolean; // overlay is hiding
};

const ROW_H = 40; // matches --ov-base-h in QtPill.css
// The canvas reaches this far past the card on every side so the mercury drop
// is never cut off (matches --qt-bleed in QtPill.css).
const BLEED = 30;
export const BLOOM_GUTTER = 58; // left space kept for the bloom in an open card (px)

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const out = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

// The glow's six colours: the colour theme picked in settings (the website's
// themes), Prism by default. Filled in place, so a change in settings reaches
// the pill on its next frame through the shared localStorage.
const PALETTE: [number, number, number][] = [];
const loadPalette = () => {
  PALETTE.splice(0, PALETTE.length, ...QT_PILL_PALETTES[getQtTheme()]);
};
loadPalette();
if (typeof window !== "undefined") {
  window.addEventListener("storage", (e) => {
    if (e.key === QT_THEME_KEY) loadPalette();
  });
}
function paletteAt(f: number): [number, number, number] {
  const n = PALETTE.length;
  const x = ((f % n) + n) % n;
  const i = Math.floor(x);
  const k = x - i;
  const a = PALETTE[i];
  const b = PALETTE[(i + 1) % n];
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
}

// Seven overlapping lobes so every colour bleeds into its neighbours.
// Each: horizontal offset (share of width), colour slot, drift speed, phase.
const LOBES: [number, number, number, number][] = [
  [-0.36, 0, 0.31, 0],
  [-0.22, 1, 0.43, 1.7],
  [-0.08, 2, 0.37, 3.1],
  [0.06, 3, 0.29, 4.4],
  [0.2, 4, 0.47, 2.2],
  [0.34, 5, 0.35, 5.3],
  [0.0, 1.5, 0.52, 0.9],
];

// TV-static grain: light and dark specks, made once and shifted every frame.
function makeGrain(size = 160): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const x = c.getContext("2d");
  if (!x) return c;
  const img = x.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const r = Math.random();
    const v = r < 0.5 ? 255 : 0;
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] =
      Math.random() < 0.55 ? Math.round(90 + Math.random() * 110) : 0;
  }
  x.putImageData(img, 0, 0);
  return c;
}

type Flare = { x: number; at: number; slot: number };
const FLARE_MS = 900;

// The light is blurred anyway, so it is painted at half resolution: same look,
// a quarter of the pixels, which keeps the animation smooth.
const LAYER_SCALE = 0.5;

function drawAurora(
  g: CanvasRenderingContext2D,
  layer: HTMLCanvasElement,
  grain: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  cx: number,
  maxRise: number,
  lv: number,
  bands: number[],
  boom: number,
  t: number,
  flares: Flare[],
  now: number,
) {
  const s = dpr * LAYER_SCALE;
  const resized =
    layer.width !== Math.round(w * s) || layer.height !== Math.round(h * s);
  if (resized) {
    layer.width = Math.round(w * s);
    layer.height = Math.round(h * s);
  }
  const L = layer.getContext("2d");
  if (!L) return;
  // The blurred light changes slowly, so it is repainted on every other frame
  // and reused in between; this halves the most expensive drawing work and
  // leaves more processor time for the speech model.
  const repaint =
    resized ||
    flares.length > 0 ||
    (layer.dataset.flip = layer.dataset.flip === "1" ? "0" : "1") === "1";
  if (!repaint) {
    g.save();
    g.drawImage(layer, 0, 0, w, h);
    g.globalCompositeOperation = "screen";
    g.globalAlpha = 0.22 + lv * 0.25 + boom * 0.2;
    g.drawImage(layer, -w * 0.04, -h * 0.06, w * 1.08, h * 1.06);
    g.restore();
    drawGrain(g, grain, w, h, lv, t);
    return;
  }
  L.setTransform(s, 0, 0, s, 0, 0);
  L.clearRect(0, 0, w, h);

  // 1. A continuous band of rainbow along the bottom, so there are no dark gaps
  //    between colours. Its hues slide slowly sideways.
  const bandH = maxRise * (0.42 + lv * 0.35 + boom * 0.15);
  const hz = L.createLinearGradient(0, 0, w, 0);
  const shift = t * 0.05;
  for (let i = 0; i <= 6; i++) {
    const [r, gg, b] = paletteAt(i + shift);
    hz.addColorStop(i / 6, `rgb(${r},${gg},${b})`);
  }
  L.fillStyle = hz;
  L.fillRect(0, h - bandH, w, bandH);
  // Fade the band upward so it melts into the glass.
  L.save();
  L.globalCompositeOperation = "destination-in";
  const fadeUp = L.createLinearGradient(0, h - bandH, 0, h);
  fadeUp.addColorStop(0, "rgba(0,0,0,0)");
  fadeUp.addColorStop(1, "rgba(0,0,0,0.9)");
  L.fillStyle = fadeUp;
  L.fillRect(0, 0, w, h);
  L.restore();

  // 2. Overlapping patches on top, each following its own part of the voice
  //    (low to high pitch), so the colours dance separately.
  L.save();
  L.filter = `blur(${Math.max(1, Math.round((8 + lv * 4) * s))}px) saturate(1.4)`;
  const lobe = (
    x: number,
    rise: number,
    hw: number,
    rgb: [number, number, number],
    alpha: number,
  ) => {
    const [r, gg, b] = rgb;
    const grad = L.createRadialGradient(x, h, 0, x, h, Math.max(hw, rise));
    grad.addColorStop(0, `rgba(${r},${gg},${b},0.95)`);
    grad.addColorStop(0.6, `rgba(${r},${gg},${b},0.5)`);
    grad.addColorStop(1, `rgba(${r},${gg},${b},0)`);
    L.fillStyle = grad;
    L.globalAlpha = alpha;
    L.beginPath();
    L.ellipse(x, h + rise * 0.1, hw, rise, 0, Math.PI, 0);
    L.fill();
  };
  LOBES.forEach(([off, slot, sp, ph], i) => {
    const band = bands[i % bands.length] ?? 0;
    const x = cx + w * (off + 0.06 * Math.sin(t * sp * 2 + ph));
    const breathe = 0.78 + 0.22 * Math.sin(t * sp * 3 + ph * 1.3);
    const rise =
      maxRise *
      Math.min(1.05, (0.42 + lv * 0.25 + band * 0.55 + boom * 0.2) * breathe);
    const hw = w * (0.2 + 0.04 * Math.sin(t * sp + ph) + band * 0.04);
    lobe(x, rise, hw, paletteAt(slot + shift), 0.75 + band * 0.25);
  });
  // Word bursts: each new word blooms a patch of colour up from where it landed.
  for (const f of flares) {
    const k = (now - f.at) / FLARE_MS;
    if (k < 0 || k > 1) continue;
    const grow = out(k / 0.35);
    const fadeOut = 1 - clamp((k - 0.35) / 0.65, 0, 1);
    lobe(
      f.x,
      maxRise * (0.45 + 0.6 * grow),
      w * (0.08 + 0.13 * grow),
      paletteAt(f.slot),
      0.95 * fadeOut,
    );
  }
  L.restore();

  // 3. Onto the card: the light, plus a soft brighter copy for the bloom.
  g.save();
  g.imageSmoothingQuality = "high";
  g.drawImage(layer, 0, 0, w, h);
  g.globalCompositeOperation = "screen";
  g.globalAlpha = 0.22 + lv * 0.25 + boom * 0.2;
  g.drawImage(layer, -w * 0.04, -h * 0.06, w * 1.08, h * 1.06);
  g.restore();

  // 4. Static: specks over the light only.
  drawGrain(g, grain, w, h, lv, t);
}

// Specks flicker about twelve times a second, only on the light (at this point
// the canvas holds nothing but the light).
function drawGrain(
  g: CanvasRenderingContext2D,
  grain: HTMLCanvasElement,
  w: number,
  h: number,
  lv: number,
  t: number,
) {
  g.save();
  g.globalCompositeOperation = "source-atop";
  g.globalAlpha = 0.24 + lv * 0.1;
  const step = Math.floor(t * 12);
  const ox = -((step * 53) % grain.width);
  const oy = -((step * 29) % grain.height);
  for (let y = oy; y < h; y += grain.height) {
    for (let x = ox; x < w; x += grain.width) {
      g.drawImage(grain, x, y);
    }
  }
  g.restore();
}

// Silver bead whose lower half reflects the rainbow beneath it.
export function drawBead(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  lv: number,
  t: number,
  hop = 0,
  stretch = 0, // -1..1: leaning and stretching in the direction it is moving
  prism = 0, // 0..1: a rainbow swirling inside the mercury (the starting orb)
) {
  const amp = 0.35 + lv * r * 0.26;
  g.save();
  // A word landing makes the bead squash and stretch as it hops forward.
  g.translate(x, y);
  // Moving fast, it stretches along its path like a drop of liquid.
  const st = Math.abs(stretch);
  g.scale(1 + hop * 0.32 + st * 0.35, 1 - hop * 0.22 - st * 0.18);
  g.translate(-x, -y);
  g.beginPath();
  for (let i = 0; i <= 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    // As a free drop (prism > 0) the outline is organic: slow, uneven bulges
    // that drift around it, and a heavier, flatter underside, like real mercury.
    const d =
      amp * (Math.sin(a * 5 + t * 6.5) * 0.6 + Math.sin(a * 3 - t * 4) * 0.4) +
      prism *
        r *
        (0.07 * Math.sin(a * 2 + t * 1.1) + 0.05 * Math.sin(a * 3 - t * 1.7));
    const below = Math.sin(a) > 0 ? 1 - 0.14 * prism : 1;
    const px = x + Math.cos(a) * (r + d) * (1 + 0.06 * prism);
    const py = y + Math.sin(a) * (r + d) * below;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.clip();
  // Every layer below covers the whole wobbling outline, not just the radius,
  // or its bulges are left unpainted and the drop looks cut off.
  const m = r * 0.3 + amp + 4;
  const cover = () =>
    g.fillRect(x - r - m, y - r - m, (r + m) * 2, (r + m) * 2);
  const base = g.createRadialGradient(
    x - r * 0.35,
    y - r * 0.45,
    r * 0.05,
    x,
    y,
    r + amp,
  );
  base.addColorStop(0, "#ffffff");
  base.addColorStop(0.28, "#e6e7ec");
  base.addColorStop(0.6, "#a4a7b2");
  base.addColorStop(0.86, "#5d606b");
  base.addColorStop(1, "#33353c");
  g.fillStyle = base;
  g.fillRect(x - r - m, y - r - m, (r + m) * 2, (r + m) * 2);
  if (prism > 0.01) {
    // Two rainbow swirls turning opposite ways inside the silver, like light
    // trapped in a drop of mercury. The centre stays a little clearer.
    for (const [dir, alpha] of [
      [1, 0.55],
      [-0.6, 0.35],
    ] as const) {
      const cg2 = g.createConicGradient(t * 0.9 * dir, x, y);
      PALETTE.forEach(([pr, pg, pb], i) =>
        cg2.addColorStop(i / PALETTE.length, `rgb(${pr},${pg},${pb})`),
      );
      cg2.addColorStop(
        1,
        `rgb(${PALETTE[0][0]},${PALETTE[0][1]},${PALETTE[0][2]})`,
      );
      g.globalAlpha = alpha * prism;
      g.fillStyle = cg2;
      cover();
    }
    g.globalAlpha = 1;
    const core = g.createRadialGradient(x, y, 0, x, y, r);
    core.addColorStop(0, `rgba(255,255,255,${0.35 * prism})`);
    core.addColorStop(0.55, "rgba(255,255,255,0)");
    core.addColorStop(1, `rgba(20,22,28,${0.35 * prism})`);
    g.fillStyle = core;
    cover();
  }
  const [cr, cg, cb] = paletteAt(1 + t * 0.06);
  const [ar, ag, ab] = paletteAt(3 + t * 0.06);
  // The lower half reflects the rainbow. It fades in just above the middle
  // instead of starting on a hard line, which read as the drop being cut.
  const top = y - r * 0.3;
  const hz = g.createLinearGradient(0, top, 0, y + r);
  hz.addColorStop(0, "rgba(40,42,50,0)");
  hz.addColorStop(0.25, "rgba(40,42,50,0.35)");
  hz.addColorStop(0.62, `rgba(${cr},${cg},${cb},0.4)`);
  hz.addColorStop(1, `rgba(${ar},${ag},${ab},0.5)`);
  g.fillStyle = hz;
  g.fillRect(x - r - m, top, (r + m) * 2, y + r + m - top);
  // The shine drifts around the top as the bead rolls.
  const sa = -2.3 + 0.45 * Math.sin(t * 1.3) + hop * 0.6;
  const sx = x + Math.cos(sa) * r * 0.55;
  const sy = y + Math.sin(sa) * r * 0.55;
  const sp = g.createRadialGradient(sx, sy, 0, sx, sy, r * 0.38);
  sp.addColorStop(0, "rgba(255,255,255,0.95)");
  sp.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = sp;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

// Halftone sphere of dots that blooms into petals.
function drawBloom(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  R: number,
  energy: number,
  spin: number,
  t: number,
) {
  const petals = 6;
  const depth = 0.04 + energy * 0.22;
  const gap = R > 14 ? 2.5 : 2.1;
  for (let y = cy - R * 1.32; y <= cy + R * 1.32; y += gap) {
    for (let x = cx - R * 1.32; x <= cx + R * 1.32; x += gap) {
      const dx = x - cx;
      const dy = y - cy;
      const a = Math.atan2(dy, dx);
      const edge =
        R *
        (1 +
          depth * Math.sin(petals * (a + spin)) +
          energy * 0.05 * Math.sin(3 * a - t * 2));
      const d = Math.hypot(dx, dy);
      if (d > edge) continue;
      const nx = dx / edge;
      const ny = dy / edge;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const light = clamp(-0.45 * nx - 0.55 * ny + 0.7 * nz, 0, 1);
      const twinkle =
        0.85 + 0.15 * Math.sin(x * 12.9 + y * 7.3 + t * (3 + energy * 6));
      const rad = (0.32 + light * 0.85) * twinkle * (gap / 2.5);
      const [r, gg, b] = paletteAt(
        ((a + spin * 0.5) / (Math.PI * 2)) * 5 + t * 0.06,
      );
      const mixW = 0.25 + light * 0.6; // lit dots lean silver-white, shaded dots keep the tint
      g.fillStyle = `rgb(${Math.round(lerp(r, 236, mixW))},${Math.round(lerp(gg, 238, mixW))},${Math.round(lerp(b, 244, mixW))})`;
      g.globalAlpha = 0.35 + light * 0.65;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.globalAlpha = 1;
}

const QtOrb: React.FC<Props> = ({
  design,
  levels,
  ready,
  calm,
  open,
  leaving,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const props = useRef({
    target: 0,
    bands: [] as number[],
    calm: false,
    open: false,
    leaving: false,
    design,
  });

  useEffect(() => {
    const live = ready && !calm;
    const avg = levels.reduce((a, v) => a + v, 0) / Math.max(1, levels.length);
    props.current.target = live ? Math.min(1, Math.pow(avg, 0.6) * 2) : 0;
    // Per-pitch levels, low to high, for the colour patches.
    props.current.bands = levels.map((v) =>
      live ? Math.min(1, Math.pow(v, 0.6) * 1.8) : 0,
    );
  }, [levels, ready, calm]);

  useEffect(() => {
    Object.assign(props.current, {
      calm: !!calm,
      open: !!open,
      leaving: !!leaving,
      design,
    });
  }, [calm, open, leaving, design]);

  useEffect(() => {
    const cv = canvasRef.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let shown = 0;
    let boom = 0;
    let spin = 0;
    let bx = -1;
    let by = -1;
    let vx = 0; // bead velocity: it moves on a spring, so it overshoots a little
    let vy = 0; // and wobbles to rest like a real drop
    let openK = 0; // 0 = the round starting orb, 1 = the full card
    let nextGlint = 0;
    let glintAt = -1e9;
    let glowX = -1;
    let wordCount = 0;
    let leaveAt = 0;
    let drops: { x: number; y: number; at: number }[] = [];
    let flares: Flare[] = [];
    let droplets: { x: number; y: number; at: number; r: number }[] = [];
    let bandShown: number[] = [];
    let hop = 0; // squash-and-stretch kick when a word lands
    let kick = 0; // extra bloom energy when a word lands
    const layer = document.createElement("canvas");
    const grain = makeGrain();
    let raf = 0;

    let lastFrame = 0;
    const draw = (now: number) => {
      // About 30 frames a second is smooth for this motion and halves the work.
      if (now - lastFrame < 31) {
        raf = requestAnimationFrame(draw);
        return;
      }
      lastFrame = now;
      const p = props.current;
      // Card size: the canvas is BLEED larger on every side.
      const w = cv.clientWidth - 2 * BLEED;
      const h = cv.clientHeight - 2 * BLEED;
      const dpr = window.devicePixelRatio || 1;
      if (w && h) {
        const cw = Math.round((w + 2 * BLEED) * dpr);
        const ch = Math.round((h + 2 * BLEED) * dpr);
        if (cv.width !== cw || cv.height !== ch) {
          cv.width = cw;
          cv.height = ch;
        }
        // Card coordinates: (0, 0) is the card's top-left corner.
        g.setTransform(dpr, 0, 0, dpr, BLEED * dpr, BLEED * dpr);
        g.clearRect(-BLEED, -BLEED, w + 2 * BLEED, h + 2 * BLEED);
        const t = reduce ? 0 : now / 1000;
        // Everything is cut to the card's exact rounded shape, so no light ever
        // spills over its edges or corners.
        const radius = Math.min(h / 2, w / 2, h > ROW_H + 12 ? 20 : h / 2);
        g.save();
        g.beginPath();
        g.roundRect(0, 0, w, h, radius);
        g.clip();
        // Per-pitch levels: rise fast, settle smoothly.
        bandShown = p.bands.map((v, i) => {
          const prev = bandShown[i] ?? 0;
          return prev + (v - prev) * (v > prev ? 0.55 : 0.19);
        });

        // Voice: rise fast, settle slowly. A sudden jump "booms" the light.
        if (p.target - shown > 0.18)
          boom = Math.min(1, boom + (p.target - shown) * 1.6);
        boom *= 0.81;
        shown += (p.target - shown) * (p.target > shown ? 0.48 : 0.13); // tuned for ~30 fps
        spin += (0.2 + shown * 1.4 + kick * 1.2) * 0.016;
        if (p.leaving && !leaveAt) leaveAt = now;
        if (!p.leaving) leaveAt = 0;
        const fade = leaveAt ? 1 - out((now - leaveAt) / 280) : 1;

        hop *= 0.74;
        kick *= 0.85;
        flares = flares.filter((f) => now - f.at < FLARE_MS);
        droplets = droplets.filter((d) => now - d.at < 650);
        const rowCy = h - Math.min(h, ROW_H) / 2;
        const isOpen = h > ROW_H + 12;
        const host = cv.parentElement;
        // In an open card the light stays low, under the words, so they stay readable.
        const glowRise = isOpen ? Math.min(h * 0.4, 46) : h * 0.62;

        // Where the writing is: the word being typed right now and how far
        // through it the reveal has got (QtLiveWords stamps each word with
        // data-start / data-dur on this same clock). The bead rides that point.
        let endX = -1;
        let endY = -1;
        if (host) {
          const words = host.querySelectorAll<HTMLElement>(".ow");
          let active = -1;
          let progress = 1;
          for (let i = words.length - 1; i >= 0; i--) {
            const start = Number(words[i].dataset.start || 0);
            if (start <= now) {
              active = i;
              progress = clamp(
                (now - start) / Math.max(1, Number(words[i].dataset.dur || 1)),
                0,
                1,
              );
              break;
            }
          }
          if (active >= 0) {
            const el = words[active].getBoundingClientRect();
            const box = cv.getBoundingClientRect();
            if (el.width > 0) {
              // The span includes a trailing space; ride the letters, not the gap.
              const letters = el.width - 4;
              endX = el.left - box.left - BLEED + letters * progress;
              endY = el.top + el.height / 2 - box.top - BLEED;
            }
          }
          if (active > wordCount - 1 && endX >= 0 && !reduce) {
            // A word starts typing: ripple, colour burst, and a hop or a bloom kick.
            drops.push({ x: endX + 11, y: endY, at: now });
            const fx = p.design === "caret" ? endX + 11 : bx > 0 ? bx : w / 2;
            flares.push({ x: fx, at: now, slot: (active + 1) * 1.37 });
            hop = 1;
            kick = 1;
          }
          wordCount = active + 1;
        }

        // The card is "open" once words show, or while working with a label.
        openK = lerp(openK, isOpen || p.calm ? 1 : 0, 0.22);
        if (p.design === "caret") {
          // Bead: at the end of the words when there are any, otherwise centred
          // (or at the left end while working, so the label fits).
          const tx = endX >= 0 ? endX + 11 : p.calm ? 21 : w / 2;
          const ty = endX >= 0 ? endY : rowCy - (isOpen || p.calm ? 0 : 2);
          if (bx < 0) {
            bx = tx;
            by = ty;
          }
          // Snap forward quickly so the bead never sits on the newest word.
          // Spring motion: pulled toward its target, a little bouncy, settling fast.
          // Forward jumps get a stronger pull so the bead never covers a word.
          const pull = tx > bx ? 0.42 : 0.24;
          vx = (vx + (tx - bx) * pull) * 0.6;
          vy = (vy + (ty - by) * 0.32) * 0.58;
          bx += vx;
          by += vy;
          glowX = glowX < 0 ? bx : lerp(glowX, bx, 0.11);
          // At the start the rainbow lives inside the orb; as the card opens it
          // pours out into the glow along the bottom.
          if (openK > 0.03) {
            drawAurora(
              g,
              layer,
              grain,
              w,
              h,
              dpr,
              glowX,
              glowRise * openK,
              shown,
              bandShown.length ? bandShown : [0],
              boom,
              t,
              flares,
              now,
            );
          }
          drops = drops.filter((d) => now - d.at < 700);
          for (const d of drops) {
            const k = (now - d.at) / 700;
            g.strokeStyle = `rgba(236,236,238,${(1 - k) * 0.55})`;
            g.lineWidth = 1;
            g.beginPath();
            g.arc(d.x, d.y, 4 + out(k) * 15, 0, Math.PI * 2);
            g.stroke();
          }
          // The mercury is free: lift the card clip so it can swell past the
          // card's edge without being cut off (the glow above stays inside).
          g.restore();
          // Tiny silver droplets left behind as the bead hops forward.
          for (const d of droplets) {
            const k = clamp((now - d.at) / 650, 0, 1);
            if (now < d.at) continue;
            g.fillStyle = `rgba(214,218,226,${(1 - k) * 0.85})`;
            g.beginPath();
            g.arc(
              d.x,
              d.y + k * 3,
              Math.max(0.3, d.r * (1 - k)),
              0,
              Math.PI * 2,
            );
            g.fill();
          }
          // Idle breathing, plus swelling with the voice and on each word.
          const breath = reduce ? 1 : 1 + 0.045 * Math.sin(t * 2.2);
          const startR = Math.min(h, ROW_H) * 0.5;
          const r =
            (lerp(startR, isOpen ? 6.5 : 8, openK) + shown * 2.6 + kick * 1.2) *
            breath;
          const prism = 1 - openK;
          const stretch = clamp(vx / 9, -1, 1);
          // A faint liquid tail when it moves quickly.
          if (Math.abs(vx) > 1.2 && r * fade > 0.5) {
            for (let i = 1; i <= 3; i++) {
              g.globalAlpha = 0.22 / i;
              drawBead(
                g,
                bx - vx * i * 0.9,
                by - vy * i * 0.9,
                r * fade * (1 - i * 0.18),
                0,
                t,
              );
            }
            g.globalAlpha = 1;
          }
          if (prism > 0.05 && r * fade > 0.5) {
            // A soft shadow under the free drop so it floats on the screen.
            const sh = g.createRadialGradient(
              bx,
              by + r * 0.95,
              0,
              bx,
              by + r * 0.95,
              r * 1.1,
            );
            sh.addColorStop(0, `rgba(0,0,0,${0.45 * prism * fade})`);
            sh.addColorStop(1, "rgba(0,0,0,0)");
            g.fillStyle = sh;
            g.beginPath();
            g.ellipse(bx, by + r * 0.95, r * 1.1, r * 0.35, 0, 0, Math.PI * 2);
            g.fill();
          }
          if (r * fade > 0.5)
            drawBead(g, bx, by, r * fade, shown, t, hop, stretch, prism);
          // Now and then light catches it: a small four-point sparkle on the shine.
          if (!reduce && now > nextGlint) {
            glintAt = now;
            nextGlint = now + 2200 + Math.random() * 2600;
          }
          const gk = (now - glintAt) / 520;
          if (gk >= 0 && gk <= 1 && r * fade > 2) {
            const a = Math.sin(gk * Math.PI);
            const gx = bx - r * 0.42;
            const gy = by - r * 0.46;
            const len = r * (0.5 + a * 0.6);
            g.save();
            g.globalAlpha = a * 0.95;
            g.strokeStyle = "#ffffff";
            g.lineWidth = 0.9;
            g.lineCap = "round";
            g.beginPath();
            g.moveTo(gx - len, gy);
            g.lineTo(gx + len, gy);
            g.moveTo(gx, gy - len);
            g.lineTo(gx, gy + len);
            g.stroke();
            g.restore();
          }
          // Put the card clip back for the shared restore below.
          g.save();
        } else {
          // Bloom: left of the words in an open card, centred in the small capsule.
          const R = isOpen ? Math.min(19, h * 0.24) : p.calm ? 9 : 11;
          const tx = isOpen ? BLOOM_GUTTER / 2 + 2 : p.calm ? 21 : w / 2;
          const ty = isOpen ? (h - ROW_H) / 2 + 6 : rowCy;
          if (bx < 0) {
            bx = tx;
            by = ty;
          }
          bx = lerp(bx, tx, 0.14);
          by = lerp(by, ty, 0.14);
          glowX =
            glowX < 0 ? w / 2 : lerp(glowX, isOpen ? w * 0.4 : w / 2, 0.05);
          drawAurora(
            g,
            layer,
            grain,
            w,
            h,
            dpr,
            glowX,
            glowRise,
            shown,
            bandShown.length ? bandShown : [0],
            boom,
            t,
            flares,
            now,
          );
          if (R * fade > 1)
            drawBloom(
              g,
              bx,
              by,
              R * fade * (1 + kick * 0.08),
              Math.min(1, shown + kick * 0.5),
              spin,
              t,
            );
        }
        g.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  return <canvas ref={canvasRef} className="qt-waves" aria-hidden="true" />;
};

export default QtOrb;
