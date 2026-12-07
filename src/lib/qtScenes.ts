// Quiet Type: three colour-theme scenes for the settings window and the
// recording pill: Cotton Candy, Blue Lagoon and Frutiger Aero. Each is built
// from that style's own vocabulary (Shinkai-like pastel cloud banks, gouache
// lagoon bands from above, the Windows 7 light swoosh with glass bubbles) and
// moves at breathing pace.

type Rgb = [number, number, number] | number[];
type Ctx = CanvasRenderingContext2D;
type Stop = [number, string];
export type SceneId = "candy" | "lagoon" | "aero";
export interface SceneState {
  buf?: HTMLCanvasElement;
  bctx?: CanvasRenderingContext2D;
  img?: ImageData;
  layer?: HTMLCanvasElement;
  /** Lagoon water: when it was last repainted (seconds). */
  fieldAt?: number;
  /** Pixels per field cell; larger is cheaper. */
  fieldScale?: number;
}
type Painter = (
  g: Ctx,
  w: number,
  h: number,
  t: number,
  st: SceneState,
) => void;

const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const frac = (x: number) => x - Math.floor(x);
const smooth = (a: number, b: number, x: number) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const hex = (h: string): Rgb => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const rgba = (c: Rgb, a = 1) =>
  `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

// Smooth value noise and a few octaves of it.
const perm = new Uint8Array(512);
{
  let s = 7;
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) {
    s = (s * 16807) % 2147483647;
    const j = s % (i + 1);
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const hash = (x: number, y: number) => perm[(perm[x & 255] + y) & 511] / 255;
function noise(x: number, y: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi),
    b = hash(xi + 1, yi),
    c = hash(xi, yi + 1),
    d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, o = 4) => {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < o; i++) {
    s += a * noise(x * f, y * f);
    f *= 2;
    a *= 0.5;
  }
  return s / (1 - Math.pow(0.5, o));
};

function lin(
  g: Ctx,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stops: Stop[],
) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}
function rad(
  g: Ctx,
  x: number,
  y: number,
  r0: number,
  r1: number,
  stops: Stop[],
) {
  const gr = g.createRadialGradient(x, y, r0, x, y, r1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}
function glow(g: Ctx, x: number, y: number, r: number, c: Rgb, a: number) {
  if (r <= 0) return;
  g.fillStyle = rad(g, x, y, 0, r, [
    [0, rgba(c, a)],
    [0.4, rgba(c, a * 0.35)],
    [1, rgba(c, 0)],
  ]);
  g.fillRect(x - r, y - r, r * 2, r * 2);
}

// A per-pixel layer painted at low resolution and scaled up smoothly: soft like
// a painting. Repainted only every `every` seconds; drawn every frame.
function field(
  st: SceneState,
  g: Ctx,
  w: number,
  h: number,
  t: number,
  every: number,
  fn: (u: number, v: number) => Rgb,
) {
  const scale = st.fieldScale ?? 3;
  const W = Math.max(2, Math.ceil(w / scale)),
    H = Math.max(2, Math.ceil(h / scale));
  let fresh = false;
  if (
    !st.buf ||
    !st.bctx ||
    !st.img ||
    st.buf.width !== W ||
    st.buf.height !== H
  ) {
    st.buf = document.createElement("canvas");
    st.buf.width = W;
    st.buf.height = H;
    const bctx = st.buf.getContext("2d");
    if (!bctx) return;
    st.bctx = bctx;
    st.img = bctx.createImageData(W, H);
    fresh = true;
  }
  if (fresh || st.fieldAt === undefined || Math.abs(t - st.fieldAt) >= every) {
    const d = st.img.data;
    for (let y = 0, i = 0; y < H; y++)
      for (let x = 0; x < W; x++, i += 4) {
        const c = fn((x + 0.5) / W, (y + 0.5) / H);
        d[i] = c[0];
        d[i + 1] = c[1];
        d[i + 2] = c[2];
        d[i + 3] = 255;
      }
    st.bctx.putImageData(st.img, 0, 0);
    st.fieldAt = t;
  }
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = "high";
  g.drawImage(st.buf, 0, 0, w, h);
}

function sparkle(
  g: Ctx,
  x: number,
  y: number,
  r: number,
  c: string,
  a: number,
) {
  if (a <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.globalAlpha = a;
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const an = (i * TAU) / 4;
    g.lineTo(Math.cos(an) * r, Math.sin(an) * r);
    g.lineTo(
      Math.cos(an + TAU / 8) * r * 0.22,
      Math.sin(an + TAU / 8) * r * 0.22,
    );
  }
  g.closePath();
  g.fill();
  g.restore();
}

/** A slow 0..1 breath: about one cycle every `period` seconds. */
const breath = (t: number, period: number, phase = 0) =>
  0.5 + 0.5 * Math.sin((t / period) * TAU + phase);

/** A soft-edged cloud bank: overlapping blobs on a flat base, lit from the
 *  top, a lilac underside, and a crisp peach rim on the side facing the sun. */
function cloudBank(
  g: Ctx,
  x0: number,
  base: number,
  width: number,
  size: number,
  seed: number,
  lit: string,
  shade: string,
  rim: string,
  rimSide: number,
) {
  const n = Math.max(4, Math.round(width / (size * 0.55)));
  const path = new Path2D();
  let top = base;
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1),
      bump = Math.sin(k * Math.PI);
    const r = size * (0.35 + 0.65 * bump) * (0.7 + 0.5 * hash(i, seed));
    const cx = x0 + k * width + (hash(i, seed + 1) - 0.5) * size * 0.3,
      cy = base - r * (0.45 + 0.35 * hash(i, seed + 2));
    path.moveTo(cx + r, cy);
    path.arc(cx, cy, r, 0, TAU);
    top = Math.min(top, cy - r);
  }
  g.save();
  g.beginPath();
  g.rect(x0 - size * 2, top - 2, width + size * 4, base - top + 2);
  g.clip();
  g.fillStyle = lin(g, 0, top, 0, base, [
    [0, lit],
    [0.5, lit],
    [1, shade],
  ]);
  g.fill(path);
  // Rim light: the same blobs nudged towards the sun, seen only at the edge.
  g.clip(path);
  g.globalCompositeOperation = "source-atop";
  g.translate(rimSide * size * 0.08, size * 0.06);
  g.fillStyle = rim;
  g.globalAlpha = 0.55;
  g.fill(path);
  g.restore();
  // Restore the body over the nudged copy so only a thin rim stays.
  g.save();
  g.beginPath();
  g.rect(x0 - size * 2, top - 2, width + size * 4, base - top + 2);
  g.clip();
  g.translate(rimSide * size * 0.035, size * 0.03);
  g.fillStyle = lin(g, 0, top, 0, base, [
    [0, lit],
    [0.5, lit],
    [1, shade],
  ]);
  g.fill(path);
  g.restore();
}

/** A glass bubble: clear body, bright rim, a crescent highlight top left and
 *  a cyan-green refraction on the far edge. */
function bubble(g: Ctx, x: number, y: number, R: number, a: number) {
  g.save();
  g.globalAlpha = a;
  g.fillStyle = rad(g, x, y, R * 0.2, R, [
    [0, "rgba(255,255,255,0.02)"],
    [0.75, "rgba(190,240,255,0.10)"],
    [1, "rgba(255,255,255,0.45)"],
  ]);
  g.beginPath();
  g.arc(x, y, R, 0, TAU);
  g.fill();
  g.strokeStyle = "rgba(255,255,255,0.7)";
  g.lineWidth = Math.max(0.8, R * 0.04);
  g.stroke();
  g.strokeStyle = "rgba(255,255,255,0.9)";
  g.lineWidth = Math.max(1, R * 0.12);
  g.lineCap = "round";
  g.beginPath();
  g.arc(x, y, R * 0.72, Math.PI * 1.05, Math.PI * 1.45);
  g.stroke();
  g.strokeStyle = "rgba(140,255,200,0.45)";
  g.lineWidth = Math.max(0.8, R * 0.07);
  g.beginPath();
  g.arc(x, y, R * 0.8, Math.PI * 0.1, Math.PI * 0.45);
  g.stroke();
  g.fillStyle = "rgba(255,255,255,0.95)";
  g.beginPath();
  g.arc(x + R * 0.35, y + R * 0.42, Math.max(0.8, R * 0.06), 0, TAU);
  g.fill();
  g.restore();
}

export const SCENES: Record<SceneId, Painter> = {
  // Frutiger Aero, after the Windows 7 and Vista wallpapers: a clean sky, one
  // luminous swoosh of light sweeping up from the lower left, a glossy green
  // hill, glass bubbles gathered in the lower right and soft bokeh above.
  // The middle stays open for the settings.
  aero(g, w, h, t) {
    const unit = Math.min(w, h);
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#0a6fd8"],
      [0.45, "#3fb2f0"],
      [0.78, "#9be3f5"],
      [1, "#c9f1fa"],
    ]);
    g.fillRect(0, 0, w, h);
    glow(
      g,
      w * 0.86,
      h * 0.1,
      Math.max(w, h) * 0.55,
      [255, 255, 245],
      0.55 + 0.1 * breath(t, 12),
    );
    // Bokeh: soft hexagons high in the sky, each twinkling on its own clock.
    for (let i = 0; i < 9; i++) {
      const x = w * (0.1 + 0.85 * hash(i, 201)),
        y = h * (0.05 + 0.3 * hash(i, 203)),
        r = unit * (0.025 + 0.05 * hash(i, 205));
      const a = 0.05 + 0.08 * breath(t, 7 + hash(i, 207) * 8, i);
      g.fillStyle = `rgba(230,250,255,${a})`;
      g.beginPath();
      for (let k = 0; k < 6; k++) {
        const an = (k * TAU) / 6 + 0.3;
        g.lineTo(x + Math.cos(an) * r, y + Math.sin(an) * r);
      }
      g.closePath();
      g.fill();
    }
    // The hill: low on the left, glossy, with a hard highlight along its top.
    const hill = (x: number) =>
      h * 0.86 - Math.sin(clamp(1 - x / (w * 0.75)) * Math.PI * 0.5) * h * 0.2;
    g.beginPath();
    g.moveTo(0, hill(0));
    for (let x = 0; x <= w; x += 4)
      g.lineTo(x, hill(x) + noise(x * 0.008, 7) * h * 0.01);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fillStyle = lin(g, 0, h * 0.62, 0, h, [
      [0, "#a8e04a"],
      [0.45, "#5dbb2f"],
      [1, "#2f7f22"],
    ]);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = lin(g, 0, h * 0.62, 0, h * 0.82, [
      [0, "rgba(255,255,255,0.45)"],
      [0.35, "rgba(255,255,255,0.08)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(0, h * 0.6, w * 0.85, h * 0.25);
    g.restore();
    // The swoosh: four ribbons of light, added together, breathing slowly.
    g.save();
    g.globalCompositeOperation = "lighter";
    const ribbons: [string, number, number, number][] = [
      ["124,242,255", 0.0, 0.11, 0.22],
      ["182,255,138", 0.05, 0.07, 0.16],
      ["255,255,255", 0.09, 0.05, 0.24],
      ["124,242,255", 0.15, 0.09, 0.12],
    ];
    ribbons.forEach(([col, off, thick, alpha], i) => {
      const sway = Math.sin(t * 0.07 + i * 1.3) * h * 0.03,
        a = alpha * (0.75 + 0.25 * breath(t, 11, i));
      const y0 = h * (1.02 - off),
        y1 = h * (0.18 - off * 0.6);
      const c1y = h * (0.95 - off) + sway,
        c2y = h * (0.55 - off) - sway;
      const th = h * thick;
      g.beginPath();
      g.moveTo(-w * 0.05, y0);
      g.bezierCurveTo(w * 0.35, c1y, w * 0.6, c2y, w * 1.05, y1);
      g.lineTo(w * 1.05, y1 + th * 0.4);
      g.bezierCurveTo(
        w * 0.6,
        c2y + th,
        w * 0.35,
        c1y + th,
        -w * 0.05,
        y0 + th * 0.6,
      );
      g.closePath();
      g.fillStyle = lin(g, 0, 0, w, 0, [
        [0, `rgba(${col},0)`],
        [0.35, `rgba(${col},${a})`],
        [0.75, `rgba(${col},${a * 0.8})`],
        [1, `rgba(${col},0)`],
      ]);
      g.fill();
    });
    g.restore();
    // Glass bubbles, gathered in the lower right, rising with a slow sway.
    for (let i = 0; i < 11; i++) {
      const R = unit * (0.008 + 0.075 * Math.pow(hash(i, 211), 2)),
        sp = 0.012 + 0.018 * hash(i, 213),
        k = frac(t * sp + hash(i, 215));
      const x =
          w * (0.66 + 0.3 * hash(i, 217)) +
          Math.sin(t * 0.35 + i) * unit * 0.02,
        y = h * (1.1 - k * 0.75);
      bubble(g, x, y, R, smooth(0, 0.1, k) * (1 - smooth(0.75, 1, k)));
    }
  },

  // Blue Lagoon, from above, in flat painted bands: a pale sandbar curving
  // from upper left to lower right, shallows of mint and turquoise, deep blue
  // at the edges. Broken surf lines breathe in and out, a fine net of light
  // drifts in the shallows, and one small boat crosses.
  lagoon(g, w, h, t, st) {
    const SAND = hex("#f6e9c8"),
      WET = hex("#e2cf9f"),
      SHAL = hex("#a8f0e0"),
      TURQ = hex("#2ec4c0"),
      TEAL = hex("#0e8fa8"),
      DEEP = hex("#0b4f7a");
    const aspect = w / h;
    // Distance from a curved sandbar spine (a gentle S from upper left to lower right).
    const bar = (u: number, v: number) => {
      const x = u * aspect,
        sx =
          (0.15 + 0.7 * v) * aspect + Math.sin(v * 3.2 + 0.6) * 0.08 * aspect;
      return (x - sx) / Math.max(1, aspect * 0.9);
    };
    const surf = Math.sin((t / 9) * TAU) * 0.004;
    field(st, g, w, h, t, 0.15, (u, v) => {
      const wob = (fbm(u * 5, v * 5, 3) - 0.5) * 0.03;
      const d = Math.abs(bar(u, v)) + wob,
        width = 0.035 + 0.025 * Math.sin(v * 5 + 1);
      if (d < width) return mix(SAND, WET, smooth(width * 0.6, width, d));
      const e = d - width;
      // Water bands, soft but few, like gouache.
      let c: Rgb;
      if (e < 0.05) c = mix(SHAL, TURQ, smooth(0.01, 0.05, e));
      else if (e < 0.16) c = mix(TURQ, TEAL, smooth(0.07, 0.16, e));
      else c = mix(TEAL, DEEP, smooth(0.18, 0.45, e));
      // A net of light in the shallows only.
      const n = noise(u * 22 + t * 0.12, v * 22 - t * 0.08),
        net = Math.pow(1 - Math.abs(n * 2 - 1), 10);
      c = mix(c, [240, 255, 250], net * 0.12 * (1 - smooth(0.02, 0.14, e)));
      // Two broken surf lines that come and go.
      const f1 = Math.abs(e - (0.012 + surf)),
        f2 = Math.abs(e - (0.03 + surf * 1.6));
      const broken = smooth(0.42, 0.55, noise(u * 30, v * 30 + t * 0.05));
      c = mix(c, [255, 255, 255], (1 - smooth(0, 0.0035, f1)) * broken * 0.85);
      c = mix(c, [255, 255, 255], (1 - smooth(0, 0.003, f2)) * broken * 0.35);
      return c;
    });
    const unit = Math.min(w, h);
    // The palm, on the widest part of the bar, swaying.
    const px = w * (0.15 + 0.7 * 0.42) + Math.sin(0.42 * 3.2 + 0.6) * 0.08 * w,
      py = h * 0.42,
      r = unit * 0.02;
    g.fillStyle = "rgba(20,70,80,.22)";
    g.beginPath();
    g.ellipse(px + r * 1.2, py + r * 1.1, r * 2.4, r * 1.1, 0.6, 0, TAU);
    g.fill();
    for (let i = 0; i < 8; i++) {
      const an = (i * TAU) / 8 + Math.sin(t * 0.45 + i) * 0.06;
      g.strokeStyle = i % 2 ? "#3f8f55" : "#2c7445";
      g.lineWidth = r * 0.5;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(px, py);
      g.quadraticCurveTo(
        px + Math.cos(an) * r * 1.2,
        py + Math.sin(an) * r * 1.2 - r * 0.2,
        px + Math.cos(an) * r * 2,
        py + Math.sin(an) * r * 2 + r * 0.25,
      );
      g.stroke();
    }
    g.fillStyle = "#9a6a3a";
    g.beginPath();
    g.arc(px, py, r * 0.3, 0, TAU);
    g.fill();
    // The boat: crosses the deep water on the right every 80 seconds.
    const trip = frac(t / 80 + 0.3),
      bx = w * (0.6 + 0.35 * trip),
      by = -h * 0.05 + trip * h * 1.1,
      bs = unit * 0.011,
      dir = Math.atan2(h * 1.1, w * 0.35);
    g.save();
    g.translate(bx, by);
    g.rotate(dir);
    for (let k = 1; k <= 9; k++) {
      g.strokeStyle = `rgba(240,255,252,${0.25 * (1 - k / 10)})`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(-k * bs * 1.5, -k * bs * 0.5);
      g.lineTo(-bs * 1.2 - k * bs * 1.5 + bs, 0);
      g.lineTo(-k * bs * 1.5, k * bs * 0.5);
      g.stroke();
    }
    g.fillStyle = "rgba(10,50,60,.25)";
    g.beginPath();
    g.ellipse(bs * 0.3, bs * 0.4, bs * 1.6, bs * 0.55, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#fffaf0";
    g.beginPath();
    g.ellipse(0, 0, bs * 1.5, bs * 0.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#ff8f6b";
    g.fillRect(-bs * 0.25, -bs * 0.15, bs * 0.5, bs * 0.3);
    g.restore();
    // Glints in the shallows, appearing and fading.
    for (let i = 0; i < 8; i++) {
      const a = Math.max(0, Math.sin(t * 0.6 + i * 2.1)) * 0.55;
      const v = hash(i, 231),
        x =
          w * (0.15 + 0.7 * v) +
          Math.sin(v * 3.2 + 0.6) * 0.08 * w +
          (hash(i, 233) - 0.5) * unit * 0.18;
      sparkle(g, x, h * v, 1.5 + hash(i, 235) * 2, "#f4fffc", a);
    }
  },

  // Cotton Candy: a pastel evening sky. A low peach sun just right of centre,
  // a big cloud bank across the bottom, a middle layer and pale streaks
  // above, each drifting at its own speed. Lilac shadows, never grey, and a
  // few stars coming out.
  candy(g, w, h, t) {
    const unit = Math.min(w, h);
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#d9c2fb"],
      [0.4, "#efcdf3"],
      [0.7, "#ffd6e8"],
      [1, "#ffe3cf"],
    ]);
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const a =
        (0.25 + 0.5 * hash(i, 241)) * breath(t, 5 + hash(i, 243) * 7, i);
      g.fillStyle = `rgba(255,255,255,${a * 0.8})`;
      const x = w * hash(i, 245),
        y = h * 0.35 * hash(i, 247);
      g.fillRect(x, y, 1.2, 1.2);
    }
    const sx = w * 0.6,
      sy = h * 0.68;
    glow(
      g,
      sx,
      sy,
      Math.max(w, h) * 0.55,
      [255, 214, 186],
      0.55 + 0.12 * breath(t, 10),
    );
    glow(g, sx, sy, unit * 0.12, [255, 246, 236], 0.9);
    // Pale streaks high up, barely moving.
    for (let i = 0; i < 4; i++) {
      const y = h * (0.12 + i * 0.07),
        x = frac(hash(i, 251) + t * 0.002) * w * 1.4 - w * 0.2,
        len = w * (0.25 + 0.2 * hash(i, 253));
      g.fillStyle = lin(g, x, 0, x + len, 0, [
        [0, "rgba(255,246,240,0)"],
        [0.5, "rgba(255,246,240,0.35)"],
        [1, "rgba(255,246,240,0)"],
      ]);
      g.beginPath();
      g.ellipse(x + len / 2, y, len / 2, unit * 0.006, 0, 0, TAU);
      g.fill();
    }
    // Three depths of cloud, drifting at different speeds.
    const layer = (
      base: number,
      size: number,
      speed: number,
      n: number,
      seed: number,
      lit: string,
      shade: string,
      rimA: number,
    ) => {
      const bw = size * 4.5,
        span = w + bw;
      for (let i = 0; i < n; i++) {
        const x = frac(hash(i, seed) + (t * speed) / span) * span - bw;
        const side = x + bw / 2 < sx ? 1 : -1;
        cloudBank(
          g,
          x,
          base + (hash(i, seed + 3) - 0.5) * size * 0.4,
          bw * (0.7 + 0.5 * hash(i, seed + 5)),
          size,
          seed + i * 7,
          lit,
          shade,
          `rgba(255,190,150,${rimA})`,
          side,
        );
      }
    };
    layer(h * 0.5, unit * 0.05, 1, 4, 300, "#f6e3f4", "#e2c9ea", 0.4);
    layer(h * 0.72, unit * 0.09, 2, 3, 400, "#fff3f4", "#dcbbe6", 0.6);
    layer(h * 1.02, unit * 0.17, 3.5, 3, 500, "#fff6f0", "#d9b8e8", 0.8);
  },
};

/** Film grain, made once and laid over every scene. */
let grain: HTMLCanvasElement | null = null;
function grainTile(): HTMLCanvasElement {
  if (grain) return grain;
  grain = document.createElement("canvas");
  grain.width = grain.height = 96;
  const gc = grain.getContext("2d");
  if (gc) {
    const im = gc.createImageData(96, 96);
    for (let i = 0; i < im.data.length; i += 4) {
      const v = Math.random() * 255;
      im.data[i] = im.data[i + 1] = im.data[i + 2] = v;
      im.data[i + 3] = 255;
    }
    gc.putImageData(im, 0, 0);
  }
  return grain;
}

export interface SceneRunOptions {
  /** Frames a second while the window is focused. */
  fps: number;
  /** Frames a second while it is open but not focused. */
  idleFps: number;
  /** Lagoon water cell size in pixels; larger is cheaper. */
  fieldScale: number;
  maxDpr: number;
}

/**
 * Animates `scene` in `canvas`, sized to the canvas's box. Pauses while the
 * window is hidden and slows down while it isn't focused. With reduced motion
 * it paints one still frame (repainted on resize). Returns a stop function.
 */
export function runScene(
  canvas: HTMLCanvasElement,
  scene: SceneId,
  opts: SceneRunOptions,
) {
  const st: SceneState = { fieldScale: opts.fieldScale };
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let raf = 0,
    last = -1e9,
    stopped = false;
  const start = performance.now() - 30_000; // start mid-story, not at frame zero
  const paint = (now: number) => {
    const g = canvas.getContext("2d");
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!g || !w || !h) return;
    const dpr = Math.min(opts.maxDpr, window.devicePixelRatio || 1);
    if (
      canvas.width !== Math.round(w * dpr) ||
      canvas.height !== Math.round(h * dpr)
    ) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    SCENES[scene](g, w, h, reduce ? 33 : (now - start) / 1000, st);
    g.globalCompositeOperation = "overlay";
    g.globalAlpha = 0.07;
    const pattern = g.createPattern(grainTile(), "repeat");
    if (pattern) {
      g.fillStyle = pattern;
      g.fillRect(0, 0, w, h);
    }
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
  };
  const frame = (now: number) => {
    if (stopped) return;
    raf = requestAnimationFrame(frame);
    if (document.hidden) return;
    const fps = document.hasFocus() ? opts.fps : opts.idleFps;
    if (now - last < 1000 / fps) return;
    last = now;
    paint(now);
  };
  const onResize = () => paint(performance.now());
  if (reduce) {
    paint(performance.now());
    window.addEventListener("resize", onResize);
  } else {
    raf = requestAnimationFrame(frame);
  }
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", onResize);
  };
}

/** One still frame of `scene` in `canvas` (for the theme picker's cards). */
export function paintSceneStill(canvas: HTMLCanvasElement, scene: SceneId) {
  const g = canvas.getContext("2d");
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!g || !w || !h) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  SCENES[scene](g, w, h, 33, { fieldScale: 1 });
}
