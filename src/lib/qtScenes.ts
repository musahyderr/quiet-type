// Quiet Type: the website's five colour-theme scenes, grown into small living
// places for the settings window and the recording pill. Each has one slow
// story (a car driving to the sun, a sailboat crossing the lagoon, a balloon
// rising) and quiet life around it. Everything moves at breathing pace.

type Rgb = [number, number, number] | number[];
type Ctx = CanvasRenderingContext2D;
type Stop = [number, string];
export type SceneId = "synth" | "aero" | "graphite" | "lagoon" | "candy";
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
type Painter = (g: Ctx, w: number, h: number, t: number, st: SceneState) => void;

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
const rgba = (c: Rgb, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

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

function lin(g: Ctx, x0: number, y0: number, x1: number, y1: number, stops: Stop[]) {
  const gr = g.createLinearGradient(x0, y0, x1, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}
function rad(g: Ctx, x: number, y: number, r0: number, r1: number, stops: Stop[]) {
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
  if (!st.buf || !st.bctx || !st.img || st.buf.width !== W || st.buf.height !== H) {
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

// A cloud: a cluster of circles filled with one gradient, light on top and a
// tinted underside, plus a thin rim where the light catches it.
function cloud(
  g: Ctx,
  x: number,
  y: number,
  s: number,
  top: string,
  under: string,
  rim: string | null,
) {
  const puffs = [
    [0, 0, 0.5],
    [0.42, -0.18, 0.42],
    [0.85, 0.02, 0.36],
    [-0.45, 0.06, 0.34],
    [0.2, 0.12, 0.45],
  ];
  g.beginPath();
  for (const [dx, dy, r] of puffs) {
    g.moveTo(x + dx * s + r * s, y + dy * s);
    g.arc(x + dx * s, y + dy * s, r * s, 0, TAU);
  }
  g.fillStyle = lin(g, 0, y - s * 0.6, 0, y + s * 0.5, [
    [0, top],
    [0.55, top],
    [1, under],
  ]);
  g.fill();
  if (rim) {
    g.save();
    g.clip();
    g.fillStyle = lin(g, 0, y - s * 0.65, 0, y - s * 0.3, [
      [0, rim],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(x - s, y - s, s * 2.4, s);
    g.restore();
  }
}

function sparkle(g: Ctx, x: number, y: number, r: number, c: string, a: number) {
  if (a <= 0.01) return;
  g.save();
  g.translate(x, y);
  g.globalAlpha = a;
  g.fillStyle = c;
  g.beginPath();
  for (let i = 0; i < 4; i++) {
    const an = (i * TAU) / 4;
    g.lineTo(Math.cos(an) * r, Math.sin(an) * r);
    g.lineTo(Math.cos(an + TAU / 8) * r * 0.22, Math.sin(an + TAU / 8) * r * 0.22);
  }
  g.closePath();
  g.fill();
  g.restore();
}

/** A slow 0..1 breath: about one cycle every `period` seconds. */
const breath = (t: number, period: number, phase = 0) =>
  0.5 + 0.5 * Math.sin((t / period) * TAU + phase);

export const SCENES: Record<SceneId, Painter> = {
  // Synthwave: dusk over a city at the edge of a grid plain. The striped sun
  // sinks behind two ridges, windows come on one by one, a lone car drives
  // the long road towards the sun, and now and then a star falls.
  synth(g, w, h, t, st) {
    const H = h * 0.62,
      cx = w / 2;
    g.fillStyle = lin(g, 0, 0, 0, H, [
      [0, "#0d0418"],
      [0.38, "#260a3d"],
      [0.72, "#5e1866"],
      [1, "#d0346d"],
    ]);
    g.fillRect(0, 0, w, H);
    // Stars, each breathing on its own slow clock.
    for (let i = 0; i < 90; i++) {
      const x = hash(i, 3) * w,
        y = hash(i, 9) * H * 0.55;
      const a = (0.15 + 0.55 * hash(i, 5)) * (0.55 + 0.45 * breath(t, 5 + hash(i, 7) * 9, i));
      g.fillStyle = `rgba(255,224,255,${a})`;
      const s = hash(i, 13) > 0.92 ? 2 : 1;
      g.fillRect(x, y, s, s);
    }
    // A falling star about every 17 seconds, gone in under a second.
    const fall = frac(t / 17);
    if (fall < 0.05) {
      const k = fall / 0.05,
        n = Math.floor(t / 17);
      const x0 = w * (0.15 + 0.6 * hash(n, 21)),
        y0 = H * (0.08 + 0.2 * hash(n, 23));
      const x = x0 + k * w * 0.18,
        y = y0 + k * H * 0.12;
      g.strokeStyle = lin(g, x - w * 0.06, y - H * 0.04, x, y, [
        [0, "rgba(255,230,255,0)"],
        [1, `rgba(255,240,255,${0.9 * (1 - k)})`],
      ]);
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x - w * 0.06, y - H * 0.04);
      g.lineTo(x, y);
      g.stroke();
    }
    // Haze in the low sky, drifting.
    for (let i = 0; i < 3; i++) {
      const y = H * (0.5 + i * 0.12),
        off = Math.sin(t * 0.05 + i * 2) * w * 0.05;
      g.fillStyle = lin(g, 0, y - 10, 0, y + 10, [
        [0, "rgba(255,120,180,0)"],
        [0.5, `rgba(255,140,190,${0.06 + i * 0.02})`],
        [1, "rgba(255,120,180,0)"],
      ]);
      g.fillRect(off - w * 0.1, y - 10, w * 1.2, 20);
    }
    // The sun, its bands sliding down very slowly.
    const cy = H - h * 0.1,
      r = Math.min(w * 0.2, h * 0.28);
    glow(g, cx, cy, r * 2.4, [255, 70, 130], 0.35 + 0.08 * breath(t, 9));
    const L = st.layer || (st.layer = document.createElement("canvas")),
      l = L.getContext("2d");
    if (!l) return;
    if (L.width !== Math.ceil(w) || L.height !== Math.ceil(h)) {
      L.width = Math.ceil(w);
      L.height = Math.ceil(h);
    }
    l.clearRect(0, 0, w, h);
    l.fillStyle = lin(l, 0, cy - r, 0, cy + r, [
      [0, "#ffe29a"],
      [0.45, "#ffb347"],
      [1, "#ff3f7f"],
    ]);
    l.beginPath();
    l.arc(cx, cy, r, 0, TAU);
    l.fill();
    l.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 7; i++) {
      const k = frac(i / 7 + t * 0.025),
        y = cy - r * 0.1 + k * r * 1.1;
      l.fillRect(0, y, w, 1 + k * r * 0.15);
    }
    l.globalCompositeOperation = "source-over";
    g.drawImage(L, 0, 0, w, h);
    // Far ridge, then the city on the horizon, then the near ridge.
    const ridge = (amp: number, f: number, ph: number, col: string, rim: string) => {
      g.beginPath();
      g.moveTo(0, H);
      for (let x = 0; x <= w; x += 3)
        g.lineTo(
          x,
          H - amp * Math.abs(Math.sin((x / w) * f + ph)) - amp * 0.3 * noise(x * 0.05, ph),
        );
      g.lineTo(w, H);
      g.closePath();
      g.fillStyle = col;
      g.fill();
      g.strokeStyle = rim;
      g.lineWidth = 1;
      g.stroke();
    };
    ridge(h * 0.1, 3.2, 1.4, "#3a1458", "rgba(255,120,190,.3)");
    let bx = 0,
      bi = 0;
    while (bx < w) {
      const bw = 8 + hash(bi, 31) * 22,
        bh = h * (0.015 + hash(bi, 37) * hash(bi, 41) * 0.08);
      const near = Math.abs(bx + bw / 2 - cx) < r * 0.9;
      const top = H - (near ? bh * 0.35 : bh);
      g.fillStyle = "#1a0829";
      g.fillRect(bx, top, bw - 1, H - top);
      // Windows: each comes on and off on its own slow schedule.
      for (let wy = top + 3; wy < H - 2; wy += 4)
        for (let wx = bx + 2; wx < bx + bw - 3; wx += 4) {
          const id = (wx | 0) * 7 + (wy | 0);
          if (noise(id * 0.37, t / 23) > 0.62)
            g.fillStyle = hash(id & 255, 3) > 0.5 ? "rgba(255,206,140,.75)" : "rgba(140,240,255,.55)";
          else continue;
          g.fillRect(wx, wy, 1.5, 1.5);
        }
      bx += bw;
      bi++;
    }
    ridge(h * 0.05, 5.1, 0.3, "#1c0930", "rgba(255,150,200,.45)");
    // The plain: floor, the sun's reflection, the grid rolling towards you.
    g.fillStyle = lin(g, 0, H, 0, h, [
      [0, "#2a0a3e"],
      [1, "#090312"],
    ]);
    g.fillRect(0, H, w, h - H);
    for (let i = 0; i < 14; i++) {
      const y = H + 3 + i * i * ((h - H) / 220),
        ww = r * (1.2 - i * 0.06) * (0.85 + 0.15 * Math.sin(t * 0.6 + i));
      g.fillStyle = `rgba(255,${150 - i * 6},${120 + i * 4},${0.28 - i * 0.018})`;
      g.fillRect(cx - ww / 2, y, ww, 1.4);
    }
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 10; i++) {
      const z = frac(i / 10 + t * 0.06),
        y = H + (h - H) * z * z;
      g.strokeStyle = `rgba(255,63,127,${0.1 + z * 0.5})`;
      g.lineWidth = 0.5 + z;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(w, y);
      g.stroke();
    }
    for (let i = -10; i <= 10; i++) {
      g.strokeStyle = "rgba(255,63,127,.35)";
      g.lineWidth = 0.7;
      g.beginPath();
      g.moveTo(cx + i * 3, H);
      g.lineTo(cx + i * w * 0.16, h);
      g.stroke();
    }
    g.restore();
    // The car: two red tail-lights driving away down the road, a 26 second
    // trip from your feet to the horizon, then it starts again.
    const trip = frac(t / 26),
      z = 1 - trip,
      cyCar = H + (h - H) * z * z,
      spread = 2 + z * w * 0.03;
    const fade = smooth(0, 0.08, trip) * (1 - smooth(0.85, 1, trip));
    glow(g, cx, cyCar, spread * 4, [255, 40, 80], 0.35 * fade);
    g.fillStyle = `rgba(255,70,90,${fade})`;
    g.fillRect(cx - spread, cyCar - 1, 1.5 + z * 2, 1.5 + z * 1.5);
    g.fillRect(cx + spread - 1.5 - z * 2, cyCar - 1, 1.5 + z * 2, 1.5 + z * 1.5);
    // The horizon line.
    g.fillStyle = lin(g, 0, H - 6, 0, H + 6, [
      [0, "rgba(255,90,150,0)"],
      [0.5, "rgba(255,120,170,.45)"],
      [1, "rgba(255,90,150,0)"],
    ]);
    g.fillRect(0, H - 6, w, 12);
    g.fillStyle = "rgba(46,230,214,.8)";
    g.fillRect(0, H - 0.5, w, 1);
  },

  // Frutiger Aero: a bright, open morning. Sun rays turning slowly, clouds in
  // two layers drifting at different speeds, birds gliding over glossy green
  // hills, grass leaning in the breeze and soap bubbles rising.
  aero(g, w, h, t) {
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#0a5fb0"],
      [0.35, "#1e90ff"],
      [0.6, "#6fd0ff"],
      [0.75, "#d6f3ff"],
      [1, "#d6f3ff"],
    ]);
    g.fillRect(0, 0, w, h);
    const sx = w * 0.82,
      sy = h * 0.12;
    // Rays, very faint, turning one degree every few seconds.
    g.save();
    g.translate(sx, sy);
    g.rotate(t * 0.006);
    for (let i = 0; i < 14; i++) {
      g.rotate(TAU / 14);
      g.fillStyle = lin(g, 0, 0, Math.max(w, h), 0, [
        [0, "rgba(255,255,245,.12)"],
        [1, "rgba(255,255,245,0)"],
      ]);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.max(w, h), -Math.max(w, h) * 0.06);
      g.lineTo(Math.max(w, h), Math.max(w, h) * 0.06);
      g.closePath();
      g.fill();
    }
    g.restore();
    glow(g, sx, sy, Math.max(w, h) * 0.5, [255, 255, 240], 0.7);
    // A soft lens flare along the diagonal.
    for (const [k, rr, a] of [
      [0.35, 0.03, 0.18],
      [0.55, 0.012, 0.25],
      [0.8, 0.05, 0.1],
    ]) {
      const fx = sx + (w * 0.5 - sx) * k * 2,
        fy = sy + (h * 0.5 - sy) * k * 2;
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(fx, fy, Math.max(w, h) * rr, 0, TAU);
      g.stroke();
    }
    // Far clouds drift slowly; near clouds a little faster.
    const lane = (y: number, s: number, speed: number, top: string, under: string, n: number, seed: number) => {
      for (let i = 0; i < n; i++) {
        const span = w + s * 3,
          x = frac(hash(i, seed) + (t * speed) / span) * span - s * 1.5;
        cloud(g, x, y + (hash(i, seed + 1) - 0.5) * h * 0.08, s * (0.7 + hash(i, seed + 2) * 0.5), top, under, null);
      }
    };
    lane(h * 0.18, Math.min(w, h) * 0.16, 3, "#f4faff", "#c9e2f3", 3, 40);
    // Birds: three gliding left to right, wings beating now and then.
    for (let i = 0; i < 3; i++) {
      const trip = frac(t / 48 + i * 0.13),
        x = -w * 0.1 + trip * w * 1.2,
        y = h * (0.28 + i * 0.035) + Math.sin(t * 0.4 + i) * h * 0.01;
      const flap = Math.sin(t * 5 + i * 2) * (frac(t / 6 + i * 0.3) < 0.35 ? 1 : 0.15),
        s = 4 + i * 1.2;
      g.strokeStyle = "rgba(20,60,110,.55)";
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x - s, y - s * 0.3 - flap * s * 0.5);
      g.quadraticCurveTo(x - s * 0.4, y - s * 0.2, x, y);
      g.quadraticCurveTo(x + s * 0.4, y - s * 0.2, x + s, y - s * 0.3 - flap * s * 0.5);
      g.stroke();
    }
    lane(h * 0.42, Math.min(w, h) * 0.13, 7, "#ffffff", "#b9dcf2", 2, 50);
    // Hills: far and hazy, then the glossy front hill.
    g.beginPath();
    g.moveTo(0, h * 0.7);
    for (let x = 0; x <= w; x += 3)
      g.lineTo(x, h * 0.66 - Math.sin((x / w) * 2.4 + 0.4) * h * 0.05 - noise(x * 0.01, 3) * h * 0.02);
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fillStyle = lin(g, 0, h * 0.6, 0, h * 0.8, [
      [0, "#7cc6a0"],
      [1, "#4fa23a"],
    ]);
    g.fill();
    const crest = (x: number) => h * 0.76 + Math.sin((x / w) * 3.1 + 2) * h * 0.04;
    g.beginPath();
    g.moveTo(0, crest(0));
    for (let x = 0; x <= w; x += 3) g.lineTo(x, crest(x));
    g.lineTo(w, h);
    g.lineTo(0, h);
    g.closePath();
    g.fillStyle = lin(g, 0, h * 0.72, 0, h, [
      [0, "#a6e866"],
      [0.4, "#6cc93a"],
      [1, "#2f8a2a"],
    ]);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = rad(g, w * 0.35, h * 0.78, 2, w * 0.6, [
      [0, "rgba(255,255,255,.5)"],
      [0.25, "rgba(255,255,255,.1)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(0, h * 0.7, w, h * 0.3);
    g.restore();
    // Grass along the crest, leaning with a wave of wind passing through.
    g.strokeStyle = "rgba(60,140,40,.7)";
    g.lineWidth = 1;
    g.beginPath();
    for (let x = 2; x < w; x += 5) {
      const y = crest(x) + 1,
        len = 4 + hash(x & 255, 9) * 6;
      const lean = (Math.sin(x * 0.012 - t * 0.9) * 0.5 + 0.3) * len;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + lean * 0.3, y - len * 0.6, x + lean, y - len);
    }
    g.stroke();
    // Bubbles rising, each with a highlight and a little colour where the
    // film is thin.
    for (let i = 0; i < 7; i++) {
      const sp = 0.025 + hash(i, 61) * 0.03,
        ph = hash(i, 63),
        R = Math.min(w, h) * (0.025 + hash(i, 65) * 0.06);
      const y = h * (1.15 - frac(t * sp + ph) * 1.4),
        x = w * hash(i, 67) + Math.sin(t * 0.5 + ph * 9) * w * 0.02;
      g.fillStyle = rad(g, x, y, R * 0.5, R, [
        [0, "rgba(160,230,255,0)"],
        [0.82, "rgba(200,245,255,.16)"],
        [1, "rgba(255,255,255,.7)"],
      ]);
      g.beginPath();
      g.arc(x, y, R, 0, TAU);
      g.fill();
      g.fillStyle = "rgba(255,255,255,.85)";
      g.beginPath();
      g.ellipse(x - R * 0.38, y - R * 0.4, R * 0.22, R * 0.13, -0.6, 0, TAU);
      g.fill();
      g.fillStyle = "rgba(255,190,240,.3)";
      g.beginPath();
      g.arc(x + R * 0.45, y + R * 0.45, R * 0.12, 0, TAU);
      g.fill();
    }
  },

  // Graphite: a quiet photo studio. A charcoal backdrop, one beam of light
  // from the top left with dust turning slowly in it, a matte sphere on a
  // satin floor, and a cool blue rim light that breathes.
  graphite(g, w, h, t) {
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#3b4049"],
      [0.55, "#23272e"],
      [1, "#121418"],
    ]);
    g.fillRect(0, 0, w, h);
    glow(g, w * 0.2, h * 0.02, Math.max(w, h) * 0.9, [222, 230, 244], 0.14);
    const sweep = (frac(t / 40) * 1.6 - 0.3) * w;
    g.fillStyle = lin(g, sweep - w * 0.3, 0, sweep + w * 0.3, 0, [
      [0, "rgba(255,255,255,0)"],
      [0.5, "rgba(230,236,248,.045)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(0, 0, w, h);
    const fy = h * 0.8,
      r = Math.min(w * 0.13, h * 0.2),
      cx = w * 0.62,
      cy = fy - r * 0.92;
    // The beam: from a light off the top left down to the sphere.
    const lx = -w * 0.05,
      ly = -h * 0.1;
    g.save();
    g.globalCompositeOperation = "lighter";
    g.fillStyle = lin(g, lx, ly, cx, cy, [
      [0, "rgba(220,228,245,.10)"],
      [1, "rgba(220,228,245,.02)"],
    ]);
    g.beginPath();
    g.moveTo(lx, ly);
    g.lineTo(cx - r * 2.2, cy + r * 1.4);
    g.lineTo(cx + r * 1.6, cy - r * 1.8);
    g.closePath();
    g.fill();
    // Dust in the beam: each mote wanders on noise and only shows in the light.
    for (let i = 0; i < 70; i++) {
      const u = frac(hash(i, 71) + noise(i * 0.3, t * 0.03) * 0.3 - 0.15),
        v = frac(hash(i, 73) + t * 0.004 * (0.5 + hash(i, 75)));
      const x = lx + (cx - lx) * u + (v - 0.5) * r * 3 * u,
        y = ly + (cy - ly) * u + (0.5 - v) * r * 3 * u;
      const a = 0.25 + 0.45 * breath(t, 4 + hash(i, 77) * 6, i);
      g.fillStyle = `rgba(235,240,250,${a * (0.3 + 0.7 * u)})`;
      g.fillRect(x, y, hash(i, 79) > 0.85 ? 1.6 : 1, hash(i, 79) > 0.85 ? 1.6 : 1);
    }
    g.restore();
    g.fillStyle = lin(g, 0, fy - h * 0.06, 0, h, [
      [0, "rgba(38,41,48,0)"],
      [0.25, "#23262c"],
      [1, "#101215"],
    ]);
    g.fillRect(0, fy - h * 0.06, w, h - fy + h * 0.06);
    g.save();
    g.translate(cx, fy + 1);
    g.scale(1, 0.18);
    g.fillStyle = rad(g, 0, 0, 0, r * 1.5, [
      [0, "rgba(0,0,0,.75)"],
      [0.5, "rgba(0,0,0,.3)"],
      [1, "rgba(0,0,0,0)"],
    ]);
    g.fillRect(-r * 1.6, -r * 1.6, r * 3.2, r * 3.2);
    g.restore();
    g.fillStyle = rad(g, cx, fy + r * 0.45, 0, r * 0.9, [
      [0, "rgba(110,130,170,.10)"],
      [1, "rgba(110,130,170,0)"],
    ]);
    g.fillRect(cx - r, fy, r * 2, r);
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.clip();
    const sg = g.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.04, cx, cy, r * 1.02);
    sg.addColorStop(0, "#ffffff");
    sg.addColorStop(0.2, "#d3d8e0");
    sg.addColorStop(0.55, "#7d8592");
    sg.addColorStop(0.85, "#3a3f48");
    sg.addColorStop(1, "#262a31");
    g.fillStyle = sg;
    g.fillRect(cx - r, cy - r, r * 2, r * 2);
    glow(g, cx + r * 1.05, cy + r * 0.35, r * 1.1, [96, 142, 255], 0.38 + 0.18 * breath(t, 8));
    g.fillStyle = rad(g, cx, cy + r * 1.1, 0, r * 0.8, [
      [0, "rgba(160,170,190,.25)"],
      [1, "rgba(160,170,190,0)"],
    ]);
    g.fillRect(cx - r, cy, r * 2, r);
    g.restore();
    glow(g, cx - r * 0.42, cy - r * 0.48, r * 0.22, [255, 255, 255], 0.5);
  },

  // Blue Lagoon: a coral lagoon from straight above, around a sandbar with one
  // palm. Sunlight ripples on the floor, cloud shadows drift over the water,
  // fish circle in the shallows and a small sailboat crosses, trailing a wake.
  lagoon(g, w, h, t, st) {
    const DEEP = hex("#022b3a"),
      MID = hex("#0b6e7f"),
      SHAL = hex("#3fd0c4"),
      SAND = hex("#f4e3b8"),
      WET = hex("#cdb27e"),
      CORAL = hex("#ff6f61"),
      CORAL2 = hex("#ffa38f");
    const aspect = w / h;
    field(st, g, w, h, t, 0.2, (u, v) => {
      const dx = (u - 0.5) * aspect * 0.75,
        dy = (v - 0.62) * 1.1,
        a = Math.atan2(dy, dx);
      const d = Math.hypot(dx, dy) * (1 + 0.14 * Math.sin(a * 3 + 1) + 0.07 * fbm(u * 3, v * 3, 2));
      if (d < 0.07) {
        const k = smooth(0.055, 0.07, d);
        return mix(mix(SAND, [255, 248, 228], clamp((0.07 - d) * 6)), WET, k);
      }
      const surf = Math.max(0, Math.sin((d - 0.07) * 110 - t * 1.4)) * smooth(0.12, 0.07, d);
      const depth = smooth(0.08, 0.7, d + 0.06 * fbm(u * 4 + 9, v * 4, 3));
      let c = depth < 0.5 ? mix(SHAL, MID, depth * 2) : mix(MID, DEEP, (depth - 0.5) * 2);
      const reef = fbm(u * 7 + 3, v * 7 + 1, 3);
      if (depth > 0.08 && depth < 0.7 && reef > 0.55)
        c = mix(c, mix(CORAL, CORAL2, smooth(0.62, 0.78, reef)), (1 - depth) * smooth(0.55, 0.62, reef));
      const wx = u * 14 + fbm(u * 3 + t * 0.06, v * 3, 2) * 3,
        wy = v * 14 + fbm(u * 3, v * 3 - t * 0.05, 2) * 3;
      const k = Math.sin(wx + t * 0.45) + Math.sin(wy - t * 0.35),
        caustic = Math.exp(-k * k * 4) * (1 - depth) * 0.5;
      c = mix(c, [235, 255, 248], caustic + surf * 0.8);
      // Cloud shadows passing slowly over the water.
      const shade = smooth(0.55, 0.7, fbm(u * 1.6 - t * 0.012, v * 1.6 + 4, 3));
      c = mix(c, [2, 30, 45], shade * 0.28);
      return mix(c, [255, 250, 235], (1 - u) * (1 - v) * 0.1);
    });
    const ix = w * 0.5,
      iy = h * 0.62,
      unit = Math.min(w, h);
    // Fish: small shadows swimming slow loops in the shallows.
    for (let i = 0; i < 6; i++) {
      const rr = unit * (0.13 + hash(i, 81) * 0.12),
        sp = (0.05 + hash(i, 83) * 0.04) * (i % 2 ? 1 : -1),
        an = t * sp + hash(i, 85) * TAU;
      const x = ix + Math.cos(an) * rr * aspect * 0.9,
        y = iy + Math.sin(an) * rr * 0.75;
      const dir = an + (sp > 0 ? Math.PI / 2 : -Math.PI / 2),
        s = unit * 0.007 * (0.8 + hash(i, 87) * 0.6);
      g.save();
      g.translate(x, y);
      g.rotate(dir);
      g.fillStyle = "rgba(0,40,52,.35)";
      g.beginPath();
      g.ellipse(0, 0, s * 2.2, s * 0.8, 0, 0, TAU);
      g.fill();
      const wag = Math.sin(t * 6 + i) * s * 0.5;
      g.beginPath();
      g.moveTo(-s * 1.9, 0);
      g.lineTo(-s * 3, -s * 0.8 + wag);
      g.lineTo(-s * 3, s * 0.8 + wag);
      g.closePath();
      g.fill();
      g.restore();
    }
    // The sailboat: crosses the lagoon in a wide arc every 70 seconds.
    const trip = frac(t / 70),
      bx = -w * 0.08 + trip * w * 1.16,
      by = h * (0.24 + 0.06 * Math.sin(trip * Math.PI)),
      bs = unit * 0.012;
    for (let k = 1; k <= 10; k++) {
      const a = 0.22 * (1 - k / 11);
      g.strokeStyle = `rgba(240,255,250,${a})`;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(bx - k * bs * 1.6, by - k * bs * 0.55);
      g.lineTo(bx - k * bs * 1.6 - bs * 0.8, by);
      g.lineTo(bx - k * bs * 1.6, by + k * bs * 0.55);
      g.stroke();
    }
    g.fillStyle = "rgba(0,40,40,.25)";
    g.beginPath();
    g.ellipse(bx + bs * 0.4, by + bs * 0.5, bs * 1.6, bs * 0.6, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#fbf7ee";
    g.beginPath();
    g.ellipse(bx, by, bs * 1.5, bs * 0.5, 0, 0, TAU);
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(bx - bs * 0.3, by);
    g.lineTo(bx + bs * 0.9, by - bs * 0.2);
    g.lineTo(bx - bs * 0.3, by - bs * 1.4 * (0.9 + 0.1 * Math.sin(t)));
    g.closePath();
    g.fill();
    // Glints of sun on the water, coming and going.
    for (let i = 0; i < 10; i++) {
      const a = Math.max(0, Math.sin(t * 0.7 + i * 2.3)) * 0.6;
      sparkle(g, w * hash(i, 91), h * hash(i, 93), 2 + hash(i, 95) * 2.5, "#f2fffb", a);
    }
    // The island's palm, swaying a little.
    const r = unit * 0.018;
    g.fillStyle = "rgba(0,40,40,.25)";
    g.beginPath();
    g.ellipse(ix + 4, iy + 4, r * 2.8, r * 1.2, 0.5, 0, TAU);
    g.fill();
    for (let i = 0; i < 7; i++) {
      const an = (i * TAU) / 7 + Math.sin(t * 0.5 + i) * 0.07;
      g.fillStyle = i % 2 ? "#2f8f4e" : "#1f6b3e";
      g.beginPath();
      g.ellipse(ix + Math.cos(an) * r * 1.3, iy + Math.sin(an) * r * 1.3, r * 1.5, r * 0.45, an, 0, TAU);
      g.fill();
    }
    g.fillStyle = "#8a5a2b";
    g.beginPath();
    g.arc(ix, iy, r * 0.45, 0, TAU);
    g.fill();
  },

  // Cotton Candy: a lilac-to-peach morning. Clouds with violet undersides
  // drifting in layers, a far hot-air balloon rising, a heart balloon bobbing
  // close by, petals floating down and mint sparkles.
  candy(g, w, h, t) {
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#a99bff"],
      [0.32, "#d9a4f2"],
      [0.6, "#ff9ecb"],
      [0.86, "#ffd2bf"],
      [1, "#ffe6d6"],
    ]);
    g.fillRect(0, 0, w, h);
    const unit = Math.min(w, h);
    glow(g, w * 0.3, h * 0.62, Math.max(w, h) * 0.6, [255, 244, 230], 0.7 + 0.1 * breath(t, 10));
    g.fillStyle = "#fff4ea";
    g.beginPath();
    g.arc(w * 0.3, h * 0.62, unit * 0.08, 0, TAU);
    g.fill();
    const lane = (y: number, s: number, speed: number, top: string, under: string, rim: string, n: number, seed: number) => {
      for (let i = 0; i < n; i++) {
        const span = w + s * 3,
          x = frac(hash(i, seed) + (t * speed) / span) * span - s * 1.5;
        cloud(g, x, y + Math.sin(i * 2.1) * h * 0.02, s, top, under, rim);
      }
    };
    lane(h * 0.2, unit * 0.1, 2, "#efd6f7", "#c6a6ea", "rgba(255,255,255,.4)", 3, 10);
    // The far balloon: rising and drifting over about a minute and a half.
    const rise = frac(t / 90),
      hx = w * (0.62 + 0.15 * rise),
      hy = h * (0.75 - rise * 0.75),
      hs = unit * 0.035;
    const show = smooth(0, 0.06, rise) * (1 - smooth(0.9, 1, rise));
    g.save();
    g.globalAlpha = 0.75 * show;
    g.fillStyle = lin(g, hx - hs, 0, hx + hs, 0, [
      [0, "#ff7aa8"],
      [0.5, "#ffd27a"],
      [1, "#9c87ff"],
    ]);
    g.beginPath();
    g.ellipse(hx, hy, hs * 0.8, hs, 0, 0, TAU);
    g.fill();
    g.strokeStyle = "rgba(120,70,110,.6)";
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(hx - hs * 0.45, hy + hs * 0.8);
    g.lineTo(hx - hs * 0.18, hy + hs * 1.4);
    g.moveTo(hx + hs * 0.45, hy + hs * 0.8);
    g.lineTo(hx + hs * 0.18, hy + hs * 1.4);
    g.stroke();
    g.fillStyle = "#8a5a6b";
    g.fillRect(hx - hs * 0.2, hy + hs * 1.4, hs * 0.4, hs * 0.3);
    g.restore();
    lane(h * 0.4, unit * 0.13, 4, "#f6d3f2", "#c8a0e6", "rgba(255,255,255,.5)", 3, 20);
    // The heart balloon, bobbing on its string.
    const by = h * (0.3 + 0.025 * Math.sin(t * 0.8)),
      bx = w * 0.78 + Math.sin(t * 0.55) * 4,
      s = unit * 0.07;
    g.strokeStyle = "rgba(140,80,140,.55)";
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(bx, by + s * 1.15);
    g.bezierCurveTo(bx - 4, by + s * 1.8, bx + 5, by + s * 2.3, bx + Math.sin(t * 0.7) * 3, by + s * 3);
    g.stroke();
    g.beginPath();
    g.moveTo(bx, by + s * 1.1);
    g.bezierCurveTo(bx - s * 1.3, by + s * 0.1, bx - s * 0.7, by - s * 0.9, bx, by - s * 0.3);
    g.bezierCurveTo(bx + s * 0.7, by - s * 0.9, bx + s * 1.3, by + s * 0.1, bx, by + s * 1.1);
    g.fillStyle = rad(g, bx - s * 0.35, by - s * 0.3, 0, s * 1.6, [
      [0, "#ff9ab8"],
      [0.5, "#ff4f86"],
      [1, "#c2305f"],
    ]);
    g.fill();
    g.fillStyle = "rgba(255,255,255,.8)";
    g.beginPath();
    g.ellipse(bx - s * 0.45, by - s * 0.25, s * 0.18, s * 0.1, -0.7, 0, TAU);
    g.fill();
    lane(h * 0.8, unit * 0.18, 6, "#ffe3f1", "#e2a8d8", "rgba(255,255,255,.7)", 2, 30);
    // Petals: drifting down and across, turning as they fall.
    for (let i = 0; i < 16; i++) {
      const sp = 0.02 + hash(i, 101) * 0.02,
        k = frac(t * sp + hash(i, 103));
      const x = w * frac(hash(i, 105) + k * 0.25) + Math.sin(t * 0.6 + i) * 10,
        y = -10 + k * (h + 20);
      const ps = 2.5 + hash(i, 107) * 3,
        turn = t * (0.6 + hash(i, 109)) + i;
      g.save();
      g.translate(x, y);
      g.rotate(turn);
      g.scale(1, 0.4 + 0.6 * Math.abs(Math.sin(turn * 0.7)));
      g.fillStyle = i % 3 ? "rgba(255,214,232,.85)" : "rgba(255,255,255,.85)";
      g.beginPath();
      g.ellipse(0, 0, ps, ps * 0.6, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    for (let i = 0; i < 7; i++)
      sparkle(
        g,
        w * hash(i, 11),
        h * (0.08 + hash(i, 13) * 0.5),
        2 + hash(i, 17) * 3,
        i % 3 ? "#ffffff" : "#8ff0d0",
        0.25 + 0.6 * Math.max(0, Math.sin(t * 0.9 + i * 1.7)),
      );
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
export function runScene(canvas: HTMLCanvasElement, scene: SceneId, opts: SceneRunOptions) {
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
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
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
