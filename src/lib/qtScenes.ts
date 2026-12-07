// Quiet Type: three colour-theme scenes for the settings window and the
// recording pill: Cotton Candy, Blue Lagoon and Frutiger Aero. Each is built
// from that style's own vocabulary (Shinkai-like pastel cloud banks, gouache
// lagoon bands from above, the Windows 7 light swoosh with glass bubbles),
// painted in layers at different depths that slide past each other as the
// camera drifts, and moves at breathing pace.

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
  /** Eased camera offset, -1..1 each way: the pointer plus a slow drift. */
  px?: number;
  py?: number;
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
  // Rounded up to whole steps of 8 cells, so a canvas that is changing size
  // (the pill opening) doesn't rebuild its buffer every frame.
  const W = Math.max(8, Math.ceil(w / scale / 8) * 8),
    H = Math.max(8, Math.ceil(h / scale / 8) * 8);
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

/** How far a layer at `depth` shifts with the camera, in pixels. Far layers
 *  (small depth) barely move and near ones move more: that is what reads as
 *  real distance rather than a flat picture. */
const shift = (
  st: SceneState,
  depth: number,
  unit: number,
): [number, number] => [
  (st.px ?? 0) * depth * unit * 0.025,
  (st.py ?? 0) * depth * unit * 0.018,
];

/** A soft beam of light: three nested wedges, so its edges fade instead of
 *  ending in a hard line. Draw with "lighter". */
function beam(
  g: Ctx,
  x: number,
  y: number,
  an: number,
  spread: number,
  len: number,
  col: string,
  a: number,
) {
  for (const j of [1, 0.6, 0.3]) {
    g.fillStyle = rad(g, x, y, 0, len, [
      [0, `rgba(${col},${a * 0.4})`],
      [0.6, `rgba(${col},${a * 0.15})`],
      [1, `rgba(${col},0)`],
    ]);
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(
      x + Math.cos(an - spread * j) * len,
      y + Math.sin(an - spread * j) * len,
    );
    g.lineTo(
      x + Math.cos(an + spread * j) * len,
      y + Math.sin(an + spread * j) * len,
    );
    g.closePath();
    g.fill();
  }
}

/** A bird far off: two soft wing strokes, flapping now and then. */
function bird(g: Ctx, x: number, y: number, s: number, t: number, c: string) {
  const f = Math.sin(t * 5) * (0.5 + 0.5 * Math.sin(t * 0.7)) * 0.6;
  g.strokeStyle = c;
  g.lineWidth = Math.max(0.8, s * 0.18);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(x - s, y - s * f);
  g.quadraticCurveTo(x - s * 0.45, y - s * (0.35 + f * 0.4), x, y);
  g.quadraticCurveTo(x + s * 0.45, y - s * (0.35 + f * 0.4), x + s, y - s * f);
  g.stroke();
}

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
  const blobs: [number, number, number][] = [];
  let top = base;
  for (let i = 0; i < n; i++) {
    const k = 0.06 + (0.88 * i) / (n - 1),
      bump = Math.sin(k * Math.PI);
    const r = size * (0.55 + 0.45 * bump) * (0.7 + 0.5 * hash(i, seed));
    const cx = x0 + k * width + (hash(i, seed + 1) - 0.5) * size * 0.3,
      cy = base - r * (0.45 + 0.35 * hash(i, seed + 2));
    path.moveTo(cx + r, cy);
    path.arc(cx, cy, r, 0, TAU);
    blobs.push([cx, cy, r]);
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
  // Each billow is rounded: lit on its sunward top, shaded where it tucks
  // under the next one. This is what makes the bank look solid, not flat.
  g.clip(path);
  for (const [cx, cy, r] of blobs) {
    g.fillStyle = rad(g, cx + rimSide * r * 0.25, cy - r * 0.4, 0, r * 0.95, [
      [0, "rgba(255,255,255,0.42)"],
      [0.55, "rgba(255,255,255,0.10)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(cx - r * 1.5, cy - r * 1.5, r * 3, r * 3);
    g.fillStyle = rad(g, cx - rimSide * r * 0.55, cy + r * 0.55, 0, r * 0.8, [
      [0, rgba(hex(shade), 1)],
      [1, rgba(hex(shade), 0)],
    ]);
    g.globalAlpha = 0.35;
    g.fillRect(cx - r * 1.5, cy - r * 0.5, r * 3, r * 2);
    g.globalAlpha = 1;
  }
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

/** A palm from above: feathered fronds with leaflets, each frond swaying on
 *  its own, a shadow cast to the lower right and coconuts in the crown. */
function palmTop(
  g: Ctx,
  x: number,
  y: number,
  r: number,
  t: number,
  seed: number,
) {
  const n = 9;
  const frond = (
    dx: number,
    dy: number,
    col: string,
    tip: string,
    w: number,
  ) => {
    for (const pass of [0, 1]) {
      g.strokeStyle = pass ? tip : col;
      g.lineWidth = pass ? w * 0.7 : w;
      g.lineCap = "round";
      g.beginPath();
      for (let i = 0; i < n; i++) {
        const a =
          (i * TAU) / n +
          hash(i, seed) * 0.5 +
          Math.sin(t * 0.5 + i * 1.7 + seed) * 0.07;
        const L = r * (0.85 + 0.3 * hash(i, seed + 1));
        const ca = Math.cos(a),
          sa = Math.sin(a);
        const pt = (s: number): [number, number] => {
          const bend = Math.sin(s * Math.PI) * L * 0.14;
          return [
            x + dx + ca * s * L - sa * bend,
            y + dy + sa * s * L + ca * bend,
          ];
        };
        const s0 = pass ? 0.55 : 0;
        let [px, py] = pt(s0);
        g.moveTo(px, py);
        for (let s = s0 + 0.1; s <= 1.001; s += 0.1) {
          [px, py] = pt(s);
          g.lineTo(px, py);
        }
        // Leaflets: angled towards the tip, longest mid-frond.
        for (let s = Math.max(0.15, s0); s < 0.98; s += 0.085) {
          const [lx, ly] = pt(s);
          const len = L * 0.26 * Math.sin(s * Math.PI) + L * 0.04;
          for (const side of [-1, 1]) {
            const la = a + side * 0.95;
            g.moveTo(lx, ly);
            g.lineTo(lx + Math.cos(la) * len, ly + Math.sin(la) * len);
          }
        }
      }
      g.stroke();
    }
  };
  frond(r * 0.55, r * 0.5, "rgba(10,60,70,0.22)", "rgba(10,60,70,0)", r * 0.07);
  frond(0, 0, "#2f7a3e", "#5fae55", r * 0.065);
  g.fillStyle = "#7a5228";
  for (let i = 0; i < 3; i++) {
    const a = (i * TAU) / 3 + seed;
    g.beginPath();
    g.arc(
      x + Math.cos(a) * r * 0.08,
      y + Math.sin(a) * r * 0.08,
      r * 0.075,
      0,
      TAU,
    );
    g.fill();
  }
}

/** A boat from above: a motor launch with a long wake, a yacht with a white
 *  sail, or a red kayak. `dir` is its heading in radians. */
function boatTop(
  g: Ctx,
  x: number,
  y: number,
  dir: number,
  s: number,
  kind: number,
  t: number,
) {
  g.save();
  g.translate(x, y);
  g.rotate(dir);
  const wake = kind === 0 ? 12 : kind === 1 ? 6 : 3;
  for (let k = 1; k <= wake; k++) {
    g.strokeStyle = `rgba(240,255,252,${(kind === 0 ? 0.32 : 0.2) * (1 - k / (wake + 1))})`;
    g.lineWidth = 1;
    g.beginPath();
    const spread = kind === 0 ? 0.5 : 0.35;
    g.moveTo(-k * s * 1.5, -k * s * spread);
    g.lineTo(-s * 1.1 - (k - 1) * s * 1.5, 0);
    g.lineTo(-k * s * 1.5, k * s * spread);
    g.stroke();
  }
  // Hull shadow on the water, then the hull.
  const len = kind === 2 ? 1.3 : kind === 1 ? 1.4 : 1.6,
    beam = kind === 2 ? 0.22 : 0.5;
  g.fillStyle = "rgba(6,45,60,.25)";
  g.beginPath();
  g.ellipse(s * 0.35, s * 0.45, s * len, s * beam * 1.1, 0, 0, TAU);
  g.fill();
  g.fillStyle = kind === 2 ? "#ff6a4d" : "#fffaf2";
  g.beginPath();
  g.moveTo(s * len * 1.05, 0);
  g.quadraticCurveTo(s * len * 0.4, -s * beam, -s * len, -s * beam * 0.8);
  g.lineTo(-s * len, s * beam * 0.8);
  g.quadraticCurveTo(s * len * 0.4, s * beam, s * len * 1.05, 0);
  g.fill();
  if (kind === 0) {
    g.fillStyle = "#cfe9f2";
    g.fillRect(-s * 0.3, -s * 0.25, s * 0.6, s * 0.5);
    g.fillStyle = "#ff8f6b";
    g.fillRect(-s * 1.2, -s * 0.2, s * 0.3, s * 0.4);
  } else if (kind === 1) {
    // The sail, swinging a little with the wind, and its shadow.
    const sw = 0.35 + Math.sin(t * 0.3 + s) * 0.08;
    g.fillStyle = "rgba(6,45,60,.2)";
    g.beginPath();
    g.moveTo(s * 0.4 + s * 0.9, s * 0.9);
    g.lineTo(-s * 0.9 + s * 0.9, s * 0.9 + Math.sin(sw) * s * 1.4);
    g.lineTo(-s * 0.9 + s * 0.9, s * 0.9);
    g.closePath();
    g.fill();
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(s * 0.4, 0);
    g.lineTo(-s * 0.95, Math.sin(sw) * s * 1.3);
    g.lineTo(-s * 0.95, 0);
    g.closePath();
    g.fill();
    g.strokeStyle = "#8a6a4a";
    g.lineWidth = Math.max(1, s * 0.12);
    g.beginPath();
    g.moveTo(s * 0.4, 0);
    g.lineTo(-s * 0.95, 0);
    g.stroke();
  } else {
    g.strokeStyle = "#fff3e0";
    g.lineWidth = Math.max(1, s * 0.12);
    const pa = Math.sin(t * 3 + s) * 0.6;
    g.beginPath();
    g.moveTo(Math.cos(pa + 1.57) * s * 0.9, Math.sin(pa + 1.57) * s * 0.9);
    g.lineTo(Math.cos(pa - 1.57) * s * 0.9, Math.sin(pa - 1.57) * s * 0.9);
    g.stroke();
  }
  g.restore();
}

/** A broad, rounded tree in the Aero style: a curved trunk, a crown of
 *  lit leaf clusters lighter at the top left, swaying gently from the base. */
function aeroTree(
  g: Ctx,
  x: number,
  y: number,
  R: number,
  t: number,
  seed: number,
) {
  // Shadow on the grass.
  g.fillStyle = rad(g, x + R * 0.35, y + R * 0.05, 0, R * 1.1, [
    [0, "rgba(20,70,20,0.35)"],
    [1, "rgba(20,70,20,0)"],
  ]);
  g.beginPath();
  g.ellipse(x + R * 0.35, y + R * 0.05, R * 1.1, R * 0.22, 0, 0, TAU);
  g.fill();
  const sway = Math.sin(t * 0.55 + seed) * R * 0.035;
  const top = y - R * 1.3;
  // Trunk and two branches.
  g.strokeStyle = lin(g, x - R * 0.1, 0, x + R * 0.1, 0, [
    [0, "#5a3a1e"],
    [1, "#8a5f34"],
  ]);
  g.lineCap = "round";
  g.lineWidth = R * 0.16;
  g.beginPath();
  g.moveTo(x, y);
  g.quadraticCurveTo(x - R * 0.08, y - R * 0.6, x + sway * 0.5, top);
  g.stroke();
  g.lineWidth = R * 0.07;
  g.beginPath();
  g.moveTo(x - R * 0.03, y - R * 0.6);
  g.quadraticCurveTo(
    x - R * 0.35,
    y - R * 0.9,
    x - R * 0.45 + sway,
    top - R * 0.1,
  );
  g.moveTo(x, y - R * 0.75);
  g.quadraticCurveTo(x + R * 0.3, y - R * 1.0, x + R * 0.5 + sway, top);
  g.stroke();
  // The crown: clusters drawn back to front, dark below, sunlit above.
  const clusters: [number, number, number][] = [];
  for (let i = 0; i < 18; i++) {
    const a = hash(i, seed) * TAU,
      d = Math.sqrt(hash(i, seed + 1)) * 0.75;
    clusters.push([
      Math.cos(a) * d * R * 1.05,
      Math.sin(a) * d * R * 0.62,
      R * (0.32 + 0.22 * hash(i, seed + 2)),
    ]);
  }
  clusters.sort((p, q) => p[1] - q[1]);
  for (const [ox, oy, r] of clusters) {
    const k = sway * (1 - oy / R);
    const cx = x + ox + k,
      cy = top + oy - R * 0.15;
    g.fillStyle = rad(g, cx - r * 0.35, cy - r * 0.4, r * 0.1, r * 1.15, [
      [0, "#c8f06a"],
      [0.45, "#6cc23a"],
      [1, "#2d7a24"],
    ]);
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
  }
  // A gloss along the top of the crown, very Aero.
  g.fillStyle = rad(g, x - R * 0.3 + sway, top - R * 0.45, 0, R * 0.8, [
    [0, "rgba(255,255,255,0.35)"],
    [1, "rgba(255,255,255,0)"],
  ]);
  g.beginPath();
  g.ellipse(x - R * 0.3 + sway, top - R * 0.45, R * 0.8, R * 0.4, 0, 0, TAU);
  g.fill();
}

/** A tuft of cotton candy: a few soft, overlapping puffs of one sugar colour
 *  with a bright side, turning slowly as it falls. */
function candyTuft(
  g: Ctx,
  x: number,
  y: number,
  r: number,
  col: Rgb,
  a: number,
  spin: number,
  seed: number,
) {
  if (a <= 0.01 || r <= 0.5) return;
  for (let i = 0; i < 6; i++) {
    const an = spin + (i * TAU) / 6 + hash(i, seed),
      d = r * 0.55 * hash(i, seed + 1);
    const px = x + Math.cos(an) * d,
      py = y + Math.sin(an) * d,
      pr = r * (0.45 + 0.3 * hash(i, seed + 2));
    g.fillStyle = rad(g, px - pr * 0.3, py - pr * 0.3, 0, pr, [
      [0, rgba(mix(col, [255, 255, 255], 0.75), a)],
      [0.5, rgba(mix(col, [255, 255, 255], 0.3), a * 0.55)],
      [1, rgba(col, 0)],
    ]);
    g.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }
}

export const SCENES: Record<SceneId, Painter> = {
  // Frutiger Aero, after the Windows 7 and Vista wallpapers: a clean sky with
  // slow beams of light, far hazy hills behind a glossy green one, a luminous
  // swoosh with motes of light running along it, lens flare, and glass
  // bubbles rising in the lower right. Each layer sits at its own depth.
  aero(g, w, h, t, st) {
    const unit = Math.min(w, h);
    g.fillStyle = lin(g, 0, 0, 0, h, [
      [0, "#0a6fd8"],
      [0.45, "#3fb2f0"],
      [0.78, "#9be3f5"],
      [1, "#c9f1fa"],
    ]);
    g.fillRect(0, 0, w, h);
    const [sx0, sy0] = shift(st, 0.15, unit);
    const sunX = w * 0.86 + sx0,
      sunY = h * 0.1 + sy0;
    glow(
      g,
      sunX,
      sunY,
      Math.max(w, h) * 0.55,
      [255, 255, 245],
      0.55 + 0.1 * breath(t, 12),
    );
    // Beams fanning down from the sun, each breathing on its own clock.
    g.save();
    g.globalCompositeOperation = "lighter";
    const len = Math.max(w, h) * 1.3;
    for (let i = 0; i < 7; i++) {
      const an = Math.PI * 0.6 + i * 0.1 + Math.sin(t * 0.02 + i) * 0.03,
        spread = 0.02 + 0.02 * hash(i, 261),
        a = 0.03 + 0.04 * breath(t, 9 + hash(i, 263) * 6, i);
      beam(g, sunX, sunY, an, spread * 1.6, len, "255,255,235", a);
    }
    g.restore();
    // Bokeh: soft hexagons high in the sky, each twinkling on its own clock.
    const [bx0, by0] = shift(st, 0.3, unit);
    for (let i = 0; i < 9; i++) {
      const x = w * (0.1 + 0.85 * hash(i, 201)) + bx0,
        y = h * (0.05 + 0.3 * hash(i, 203)) + by0,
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
    // Far hills on the right, blue with distance.
    const [fx, fy] = shift(st, 0.35, unit);
    const far = (x: number) =>
      h * 0.8 -
      Math.exp(-Math.pow((x - w * 0.72) / (w * 0.32), 2)) * h * 0.17 -
      noise(x * 0.004, 3) * h * 0.03;
    g.beginPath();
    g.moveTo(-30, h + 30);
    for (let x = -30; x <= w + 30; x += 6) g.lineTo(x + fx, far(x) + fy);
    g.lineTo(w + 30, h + 30);
    g.closePath();
    g.fillStyle = lin(g, 0, h * 0.6, 0, h, [
      [0, "#bfeac4"],
      [0.5, "#86cfa6"],
      [1, "#5aae8a"],
    ]);
    g.fill();
    g.fillStyle = lin(g, 0, h * 0.6, 0, h * 0.92, [
      [0, "rgba(201,241,250,0.55)"],
      [1, "rgba(201,241,250,0)"],
    ]);
    g.fill();
    // The near hill: low on the left, glossy, with a hard highlight along its
    // top, a breeze passing over the grass and dew catching the light.
    const [hx, hy] = shift(st, 0.8, unit);
    const hill = (x: number) =>
      h * 0.86 - Math.sin(clamp(1 - x / (w * 0.75)) * Math.PI * 0.5) * h * 0.2;
    g.save();
    g.translate(hx, hy);
    g.beginPath();
    g.moveTo(-40, hill(-40));
    for (let x = -40; x <= w + 40; x += 4)
      g.lineTo(x, hill(x) + noise(x * 0.008, 7) * h * 0.01);
    g.lineTo(w + 40, h + 40);
    g.lineTo(-40, h + 40);
    g.closePath();
    g.fillStyle = lin(g, 0, h * 0.62, 0, h, [
      [0, "#a8e04a"],
      [0.45, "#5dbb2f"],
      [1, "#2f7f22"],
    ]);
    g.fill();
    g.clip();
    g.fillStyle = lin(g, 0, h * 0.62, 0, h * 0.82, [
      [0, "rgba(255,255,255,0.45)"],
      [0.35, "rgba(255,255,255,0.08)"],
      [1, "rgba(255,255,255,0)"],
    ]);
    g.fillRect(-40, h * 0.6, w * 0.9, h * 0.25);
    const gust = frac(t / 14) * w * 1.6 - w * 0.4;
    g.fillStyle = lin(g, gust - w * 0.15, 0, gust + w * 0.15, 0, [
      [0, "rgba(230,255,190,0)"],
      [0.5, "rgba(230,255,190,0.16)"],
      [1, "rgba(230,255,190,0)"],
    ]);
    g.fillRect(gust - w * 0.15, h * 0.6, w * 0.3, h * 0.45);
    g.restore();
    for (let i = 0; i < 14; i++) {
      const x = w * 0.7 * hash(i, 221),
        y = hill(x) + h * (0.015 + 0.08 * hash(i, 223));
      const a = Math.max(0, Math.sin(t * 0.8 + i * 1.7)) * 0.8;
      sparkle(g, x + hx, y + hy, 1.4 + 1.6 * hash(i, 225), "#ffffff", a);
    }
    // Two broad trees on the near hill, the big one closer.
    g.save();
    g.translate(hx, hy);
    aeroTree(g, w * 0.085, hill(w * 0.085) + h * 0.01, unit * 0.075, t, 41);
    aeroTree(g, w * 0.26, hill(w * 0.26) + h * 0.012, unit * 0.12, t, 23);
    g.restore();
    // The swoosh: four ribbons of light, added together, breathing slowly,
    // with motes of light running up the brightest one.
    const [rx, ry] = shift(st, 0.6, unit);
    g.save();
    g.translate(rx, ry);
    g.globalCompositeOperation = "lighter";
    const ribbons: [string, number, number, number][] = [
      ["124,242,255", 0.0, 0.11, 0.22],
      ["182,255,138", 0.05, 0.07, 0.16],
      ["255,255,255", 0.09, 0.05, 0.24],
      ["124,242,255", 0.15, 0.09, 0.12],
    ];
    let spine: number[] = [];
    ribbons.forEach(([col, off, thick, alpha], i) => {
      const sway = Math.sin(t * 0.07 + i * 1.3) * h * 0.03,
        a = alpha * (0.75 + 0.25 * breath(t, 11, i));
      const y0 = h * (1.02 - off),
        y1 = h * (0.18 - off * 0.6);
      const c1y = h * (0.95 - off) + sway,
        c2y = h * (0.55 - off) - sway;
      const th = h * thick;
      if (i === 2) spine = [y0, c1y, c2y, y1, th];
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
    const bz = (a: number, b: number, c: number, d: number, s: number) => {
      const u = 1 - s;
      return (
        u * u * u * a + 3 * u * u * s * b + 3 * u * s * s * c + s * s * s * d
      );
    };
    const [y0, c1y, c2y, y1, th] = spine;
    for (let i = 0; i < 7; i++) {
      const s = frac(t * 0.022 + i / 7 + hash(i, 227) * 0.05);
      const x = bz(-w * 0.05, w * 0.35, w * 0.6, w * 1.05, s),
        y = bz(y0, c1y, c2y, y1, s) + th * 0.4;
      const a = Math.sin(Math.PI * s) * (0.5 + 0.4 * hash(i, 229));
      glow(g, x, y, unit * (0.02 + 0.015 * hash(i, 230)), [220, 255, 255], a);
    }
    g.restore();
    // Lens flare along the line from the sun, sliding against the camera.
    g.save();
    g.globalCompositeOperation = "lighter";
    const flares: [number, number, string][] = [
      [0.35, 0.03, "170,240,255"],
      [0.62, 0.016, "200,255,170"],
      [0.9, 0.05, "150,220,255"],
      [1.18, 0.022, "255,255,255"],
    ];
    for (const [k, r, col] of flares) {
      const x = sunX + (w * 0.42 - sunX) * k - sx0 * 3 * k,
        y = sunY + (h * 0.6 - sunY) * k - sy0 * 3 * k;
      const R = unit * r;
      g.fillStyle = rad(g, x, y, 0, R, [
        [0, `rgba(${col},0.02)`],
        [0.8, `rgba(${col},0.07)`],
        [1, `rgba(${col},0)`],
      ]);
      g.beginPath();
      g.arc(x, y, R, 0, TAU);
      g.fill();
    }
    g.restore();
    // Glass bubbles, gathered in the lower right, rising with a slow sway.
    // The big ones are nearer, so they move more with the camera.
    for (let i = 0; i < 14; i++) {
      const R = unit * (0.008 + 0.075 * Math.pow(hash(i, 211), 2)),
        sp = 0.012 + 0.018 * hash(i, 213),
        k = frac(t * sp + hash(i, 215));
      const [qx, qy] = shift(st, 0.6 + (R / unit) * 14, unit);
      const x =
          w * (0.62 + 0.34 * hash(i, 217)) +
          Math.sin(t * 0.35 + i) * unit * 0.02 +
          qx,
        y = h * (1.1 - k * 0.75) + qy;
      const near = R / unit > 0.03 ? 1 : 0.65;
      bubble(g, x, y, R, near * smooth(0, 0.1, k) * (1 - smooth(0.75, 1, k)));
    }
  },

  // Blue Lagoon, from above, in painted bands: a pale sandbar curving from
  // upper left to lower right, shallows of mint and turquoise with darker coral
  // heads, deep blue at the edges with sun glitter. Small clouds drift over at
  // their own height and cast their shadows on the water; gulls glide past and
  // one boat crosses.
  lagoon(g, w, h, t, st) {
    const SAND = hex("#f6e9c8"),
      WET = hex("#e2cf9f"),
      SHAL = hex("#a8f0e0"),
      TURQ = hex("#2ec4c0"),
      TEAL = hex("#0e8fa8"),
      DEEP = hex("#0b4f7a"),
      CORAL = hex("#167a86");
    const aspect = w / h;
    const unit = Math.min(w, h);
    // Distance from a curved sandbar spine (a gentle S from upper left to lower right).
    const bar = (u: number, v: number) => {
      const x = u * aspect,
        sx =
          (0.15 + 0.7 * v) * aspect + Math.sin(v * 3.2 + 0.6) * 0.08 * aspect;
      return (x - sx) / Math.max(1, aspect * 0.9);
    };
    const surf = Math.sin((t / 9) * TAU) * 0.004;
    const [wx, wy] = shift(st, 0.3, unit);
    g.save();
    g.translate(w / 2 + wx, h / 2 + wy);
    g.scale(1.05, 1.05);
    g.translate(-w / 2, -h / 2);
    field(st, g, w, h, t, 0.15, (u, v) => {
      const wob = (fbm(u * 5, v * 5, 3) - 0.5) * 0.03;
      const d = Math.abs(bar(u, v)) + wob,
        width = 0.035 + 0.025 * Math.sin(v * 5 + 1);
      if (d < width) {
        // Ripple marks in the sand, from the tide.
        const rip =
          0.5 + 0.5 * Math.sin((u + v) * 160 + fbm(u * 8, v * 8, 2) * 6);
        return mix(
          mix(SAND, WET, smooth(width * 0.6, width, d)),
          WET,
          rip * 0.18,
        );
      }
      const e = d - width;
      // Water bands, soft but few, like gouache.
      let c: Rgb;
      if (e < 0.05) c = mix(SHAL, TURQ, smooth(0.01, 0.05, e));
      else if (e < 0.16) c = mix(TURQ, TEAL, smooth(0.07, 0.16, e));
      else c = mix(TEAL, DEEP, smooth(0.18, 0.45, e));
      // Coral heads: darker patches seen through the shallow water.
      const reef = fbm(u * 9 + 3, v * 9, 3);
      c = mix(
        c,
        CORAL,
        smooth(0.6, 0.72, reef) *
          0.4 *
          smooth(0.02, 0.05, e) *
          (1 - smooth(0.12, 0.18, e)),
      );
      // A net of light in the shallows only.
      const n = noise(u * 22 + t * 0.12, v * 22 - t * 0.08),
        net = Math.pow(1 - Math.abs(n * 2 - 1), 10);
      c = mix(c, [240, 255, 250], net * 0.14 * (1 - smooth(0.02, 0.14, e)));
      // Two broken surf lines that come and go.
      const f1 = Math.abs(e - (0.012 + surf)),
        f2 = Math.abs(e - (0.03 + surf * 1.6));
      const broken = smooth(0.42, 0.55, noise(u * 30, v * 30 + t * 0.05));
      c = mix(c, [255, 255, 255], (1 - smooth(0, 0.0035, f1)) * broken * 0.85);
      c = mix(c, [255, 255, 255], (1 - smooth(0, 0.003, f2)) * broken * 0.35);
      return c;
    });
    const spine = (v: number) =>
      w * (0.15 + 0.7 * v) + Math.sin(v * 3.2 + 0.6) * 0.08 * w;
    // Palms along the bar, biggest where it is widest.
    const palms: [number, number, number][] = [
      [0.17, -0.004, 0.03],
      [0.31, 0.006, 0.038],
      [0.4, -0.004, 0.047],
      [0.46, 0.008, 0.032],
      [0.6, -0.005, 0.04],
      [0.76, 0.004, 0.034],
      [0.9, -0.002, 0.028],
    ];
    palms.forEach(([v, off, pr], i) =>
      palmTop(g, spine(v) + off * w, h * v, unit * pr, t, 11 + i * 5),
    );
    // A fleet on the deep water, each boat keeping to its own lane alongside
    // the bar: launches, yachts under sail and kayaks, some heading each way.
    const fleet: [number, number, number, number, number][] = [
      [-0.22, 1 / 70, 0.1, 0, 0.012],
      [-0.34, 1 / 150, 0.5, 1, 0.014],
      [-0.15, 1 / 110, 0.8, 2, 0.008],
      [0.2, 1 / 60, 0.3, 0, 0.011],
      [0.3, 1 / 140, 0.65, 1, 0.015],
      [0.42, 1 / 120, 0.05, 1, 0.012],
      [0.16, 1 / 90, 0.45, 2, 0.008],
      [-0.42, 1 / 80, 0.9, 0, 0.01],
      [0.36, 1 / 75, 0.2, 0, 0.01],
      [-0.28, 1 / 160, 0.35, 1, 0.012],
      [0.25, 1 / 200, 0.75, 1, 0.017],
    ];
    fleet.forEach(([off, sp, ph, kind, sz], i) => {
      const up = i % 3 === 1;
      const k = frac(t * sp + ph),
        v = up ? 1.1 - k * 1.2 : -0.1 + k * 1.2;
      const dx = 0.7 * w + Math.cos(v * 3.2 + 0.6) * 3.2 * 0.08 * w;
      const dir = up ? Math.atan2(-h, -dx) : Math.atan2(h, dx);
      boatTop(g, spine(v) + off * w, h * v, dir, unit * sz, kind, t);
    });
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
    // Clouds: their puffs, and the shadows they cast on the water, offset
    // away from the sun. The shadows move with the water, the clouds with
    // their own, nearer, layer.
    const clouds: {
      x: number;
      y: number;
      puffs: [number, number, number][];
    }[] = [];
    for (let k = 0; k < 3; k++) {
      const R = unit * (0.06 + 0.05 * hash(k, 271));
      const x =
          frac(hash(k, 273) + t * 0.0035 * (1 + hash(k, 275))) * (w + R * 8) -
          R * 4,
        y =
          h * (0.12 + 0.76 * hash(k, 277)) +
          Math.sin(t * 0.03 + k) * unit * 0.02;
      const puffs: [number, number, number][] = [];
      for (let i = 0; i < 7; i++)
        puffs.push([
          (hash(i, 280 + k) - 0.5) * R * 2.2,
          (hash(i, 290 + k) - 0.5) * R * 1.1,
          R * (0.45 + 0.5 * hash(i, 300 + k)),
        ]);
      clouds.push({ x, y, puffs });
      for (const [ox, oy, pr] of puffs) {
        const qx = x + ox + R * 0.9,
          qy = y + oy + R * 1.2;
        g.fillStyle = rad(g, qx, qy, 0, pr * 1.1, [
          [0, "rgba(4,40,62,0.12)"],
          [0.6, "rgba(4,40,62,0.07)"],
          [1, "rgba(4,40,62,0)"],
        ]);
        g.fillRect(qx - pr * 1.1, qy - pr * 1.1, pr * 2.2, pr * 2.2);
      }
    }
    // Sun glitter on the deep water, towards the upper right: points of
    // light that flash and fade, each on its own clock.
    for (let i = 0; i < 22; i++) {
      const a = Math.pow(
        Math.max(0, Math.sin(t * (0.9 + hash(i, 341)) + i * 2.3)),
        6,
      );
      const x = w * (0.62 + 0.36 * hash(i, 343)),
        y = h * (0.02 + 0.4 * hash(i, 345));
      sparkle(g, x, y, 1.6 + 2.4 * hash(i, 347), "#fffdf2", a * 0.85);
    }
    g.restore();
    const [cx0, cy0] = shift(st, 1.4, unit);
    for (const { x, y, puffs } of clouds) {
      for (const [ox, oy, pr] of puffs) {
        // Shaded underside first, then the sunlit top over it.
        g.fillStyle = rad(
          g,
          x + ox + cx0 + pr * 0.15,
          y + oy + cy0 + pr * 0.2,
          0,
          pr,
          [
            [0, "rgba(196,224,236,0.75)"],
            [1, "rgba(196,224,236,0)"],
          ],
        );
        g.fillRect(x + ox + cx0 - pr, y + oy + cy0 - pr, pr * 2.4, pr * 2.4);
      }
      for (const [ox, oy, pr] of puffs) {
        g.fillStyle = rad(
          g,
          x + ox + cx0 - pr * 0.2,
          y + oy + cy0 - pr * 0.25,
          0,
          pr * 0.85,
          [
            [0, "rgba(255,255,255,0.95)"],
            [0.6, "rgba(255,255,255,0.45)"],
            [1, "rgba(255,255,255,0)"],
          ],
        );
        g.fillRect(
          x + ox + cx0 - pr * 1.2,
          y + oy + cy0 - pr * 1.2,
          pr * 2.2,
          pr * 2.2,
        );
      }
    }
    // Gulls gliding across, their shadows far below on the water.
    for (let i = 0; i < 6; i++) {
      const k = frac(t * 0.012 + hash(i, 311)),
        x = k * w * 1.3 - w * 0.15 + cx0 * 1.2,
        y =
          h * (0.2 + 0.5 * hash(i, 313)) +
          Math.sin(t * 0.4 + i * 2) * unit * 0.02 +
          cy0,
        s = unit * (0.011 + 0.004 * hash(i, 315));
      bird(g, x + unit * 0.06, y + unit * 0.08, s, t + i, "rgba(4,40,62,0.22)");
      bird(g, x, y, s, t + i, "rgba(255,255,255,0.92)");
    }
  },

  // Cotton Candy: a pastel evening sky. A low peach sun just right of centre
  // with soft rays, rounded cloud banks at three depths with haze between
  // them, pale streaks above, stars coming out, the odd shooting star, two
  // birds far off and specks of warm light drifting up close to the eye.
  candy(g, w, h, t, st) {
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
    // A shooting star, about twice a minute, high up.
    const shot = Math.floor(t / 29),
      sk = frac(t / 29);
    if (sk < 0.045) {
      const p = sk / 0.045,
        x0 = w * (0.15 + 0.5 * hash(shot, 281)),
        y0 = h * (0.05 + 0.12 * hash(shot, 283)),
        L = w * 0.22;
      const hx = x0 + Math.cos(0.38) * L * p,
        hy = y0 + Math.sin(0.38) * L * p;
      g.strokeStyle = lin(
        g,
        hx - Math.cos(0.38) * L * 0.4,
        hy - Math.sin(0.38) * L * 0.4,
        hx,
        hy,
        [
          [0, "rgba(255,255,255,0)"],
          [1, `rgba(255,255,255,${0.9 * (1 - p)})`],
        ],
      );
      g.lineWidth = 1.4;
      g.beginPath();
      g.moveTo(hx - Math.cos(0.38) * L * 0.4, hy - Math.sin(0.38) * L * 0.4);
      g.lineTo(hx, hy);
      g.stroke();
    }
    const [sx0, sy0] = shift(st, 0.2, unit);
    const sx = w * 0.6 + sx0,
      sy = h * 0.68 + sy0;
    glow(
      g,
      sx,
      sy,
      Math.max(w, h) * 0.55,
      [255, 214, 186],
      0.55 + 0.12 * breath(t, 10),
    );
    // Soft rays rising from the sun, slipping between the clouds.
    g.save();
    g.globalCompositeOperation = "lighter";
    const len = Math.max(w, h);
    for (let i = 0; i < 9; i++) {
      const an = -Math.PI * 0.92 + i * 0.36 + Math.sin(t * 0.015 + i) * 0.04,
        spread = 0.025 + 0.03 * hash(i, 255),
        a = 0.012 + 0.02 * breath(t, 11 + hash(i, 257) * 7, i);
      beam(g, sx, sy, an, spread * 1.4, len, "255,236,220", a);
    }
    g.restore();
    glow(g, sx, sy, unit * 0.12, [255, 246, 236], 0.9);
    // Pale streaks high up, barely moving.
    const [tx0, ty0] = shift(st, 0.3, unit);
    for (let i = 0; i < 4; i++) {
      const y = h * (0.12 + i * 0.07) + ty0,
        x = frac(hash(i, 251) + t * 0.002) * w * 1.4 - w * 0.2 + tx0,
        len2 = w * (0.25 + 0.2 * hash(i, 253));
      g.fillStyle = lin(g, x, 0, x + len2, 0, [
        [0, "rgba(255,246,240,0)"],
        [0.5, "rgba(255,246,240,0.35)"],
        [1, "rgba(255,246,240,0)"],
      ]);
      g.beginPath();
      g.ellipse(x + len2 / 2, y, len2 / 2, unit * 0.006, 0, 0, TAU);
      g.fill();
    }
    // Two birds far off, crossing slowly.
    for (let i = 0; i < 2; i++) {
      const k = frac(t * 0.008 + hash(i, 321)),
        x = k * w * 1.2 - w * 0.1 + tx0,
        y = h * (0.28 + 0.1 * i) + Math.sin(t * 0.3 + i) * unit * 0.01 + ty0;
      bird(g, x, y, unit * 0.008, t * 0.8 + i * 3, "rgba(140,100,165,0.5)");
    }
    // Three depths of cloud, drifting at different speeds, with haze between.
    const layer = (
      base: number,
      size: number,
      speed: number,
      n: number,
      seed: number,
      lit: string,
      shade: string,
      rimA: number,
      depth: number,
    ) => {
      const bw = size * 4.5,
        span = w + bw;
      const [lx, ly] = shift(st, depth, unit);
      for (let i = 0; i < n; i++) {
        const x = frac(hash(i, seed) + (t * speed) / span) * span - bw + lx;
        const side = x + bw / 2 < sx ? 1 : -1;
        cloudBank(
          g,
          x,
          base + (hash(i, seed + 3) - 0.5) * size * 0.4 + ly,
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
    const haze = (y0: number, y1: number, a: number) => {
      g.fillStyle = lin(g, 0, y0, 0, y1, [
        [0, "rgba(255,226,238,0)"],
        [0.7, `rgba(255,226,238,${a})`],
        [1, "rgba(255,226,238,0)"],
      ]);
      g.fillRect(0, y0, w, y1 - y0);
    };
    layer(h * 0.5, unit * 0.05, 1, 4, 300, "#f6e3f4", "#e2c9ea", 0.4, 0.45);
    haze(h * 0.36, h * 0.62, 0.3);
    layer(h * 0.72, unit * 0.09, 2, 3, 400, "#fff3f4", "#dcbbe6", 0.6, 0.8);
    haze(h * 0.58, h * 0.86, 0.18);
    // Cotton candy falling like soft rain: tufts in four sugar colours, far
    // ones small and slow behind the front clouds, near ones big in front.
    const SUGAR: Rgb[] = [
      hex("#ff9ecf"),
      hex("#9fd8ff"),
      hex("#cdb4ff"),
      hex("#ffc2a8"),
    ];
    const rain = (from: number, to: number) => {
      for (let i = from; i < to; i++) {
        const depth = i / 36,
          r = unit * (0.006 + 0.03 * depth * depth),
          k = frac(
            t * (0.02 + 0.03 * depth) * (0.8 + 0.4 * hash(i, 351)) +
              hash(i, 353),
          );
        const [mx, my] = shift(st, 0.4 + depth * 1.8, unit);
        const x = w * hash(i, 355) + Math.sin(t * 0.4 + i) * unit * 0.03 + mx,
          y = -r * 2 + k * (h + r * 4) + my;
        candyTuft(
          g,
          x,
          y,
          r,
          SUGAR[i % 4],
          Math.min(0.6, 0.3 + 0.4 * depth),
          t * 0.3 * (hash(i, 357) - 0.5) + i,
          360 + i,
        );
      }
    };
    rain(0, 24);
    layer(h * 1.02, unit * 0.17, 3.5, 3, 500, "#fff6f0", "#d9b8e8", 0.8, 1.3);
    rain(24, 36);
    // Sugar sprinkles falling faster between the tufts.
    g.lineCap = "round";
    for (let i = 0; i < 46; i++) {
      const k = frac(t * (0.07 + 0.06 * hash(i, 371)) + hash(i, 373)),
        [mx, my] = shift(st, 1.2, unit),
        x = w * hash(i, 375) + Math.sin(t * 0.5 + i) * unit * 0.01 + mx,
        y = k * h * 1.1 - h * 0.05 + my,
        L = unit * (0.008 + 0.008 * hash(i, 377));
      g.strokeStyle = rgba(SUGAR[(i + 1) % 4], 0.75);
      g.lineWidth = Math.max(1.2, unit * 0.0035);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + L * 0.25, y + L);
      g.stroke();
    }
    // Specks of warm light drifting up, close to the eye: big, soft, and
    // moving most with the camera.
    for (let i = 0; i < 12; i++) {
      const near = hash(i, 331),
        R = unit * (0.004 + 0.02 * near * near),
        k = frac(t * (0.006 + 0.01 * hash(i, 333)) + hash(i, 335));
      const [mx, my] = shift(st, 1 + near * 1.6, unit);
      const x = w * hash(i, 337) + Math.sin(t * 0.2 + i) * unit * 0.03 + mx,
        y = h * (1.05 - k * 1.1) + my;
      const a = (0.25 + 0.25 * (1 - near)) * Math.sin(Math.PI * k);
      glow(g, x, y, R * 2.2, i % 3 ? [255, 236, 222] : [255, 255, 255], a);
    }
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
  /** Paint as if the canvas were this tall, scaled down to fit: a small
   *  canvas (the pill) then shows a proper slice of landscape instead of a
   *  whole scene squeezed in. */
  virtualHeight?: number;
  /** Paint only while this says so (the pill skips frames while closed). */
  isActive?: () => boolean;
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
  // The camera: follows the pointer a little and drifts slowly on its own,
  // so the layers slide past each other and the scene has real depth.
  let aimX = 0,
    aimY = 0;
  const onMove = (e: PointerEvent) => {
    aimX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    aimY = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
  };
  if (!reduce)
    window.addEventListener("pointermove", onMove, { passive: true });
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
    const k = opts.virtualHeight ? Math.max(1, opts.virtualHeight / h) : 1;
    // Keep the per-pixel water at the same real cost however large the
    // virtual canvas is.
    st.fieldScale = opts.fieldScale * k;
    g.setTransform(dpr / k, 0, 0, dpr / k, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    const t = reduce ? 33 : (now - start) / 1000;
    if (!reduce) {
      const dx = aimX * 0.8 + 0.4 * Math.sin(t * 0.05),
        dy = aimY * 0.8 + 0.3 * Math.sin(t * 0.037 + 1);
      st.px = (st.px ?? dx) + (dx - (st.px ?? dx)) * 0.08;
      st.py = (st.py ?? dy) + (dy - (st.py ?? dy)) * 0.08;
    }
    SCENES[scene](g, w * k, h * k, t, st);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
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
    if (document.hidden || (opts.isActive && !opts.isActive())) return;
    const fps = document.hasFocus() ? opts.fps : opts.idleFps;
    if (now - last < 1000 / fps) return;
    last = now;
    paint(now);
  };
  // With reduced motion, one still frame, repainted whenever the canvas
  // changes size (including a size of zero at mount turning into a real one).
  let ro: ResizeObserver | null = null;
  if (reduce) {
    let pending = 0;
    ro = new ResizeObserver(() => {
      cancelAnimationFrame(pending);
      pending = requestAnimationFrame(() => paint(performance.now()));
    });
    ro.observe(canvas);
    paint(performance.now());
  } else {
    raf = requestAnimationFrame(frame);
  }
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    window.removeEventListener("pointermove", onMove);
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
