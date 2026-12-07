// Quiet Type: runs a colour-theme scene (a fragment shader from
// qtShaderSources.ts) in a canvas. Slow by design: a few frames a second is
// enough for motion this gentle, it pauses while hidden, and with reduced
// motion it paints one still frame. If WebGL is missing, the canvas shows a
// soft gradient in the scene's own colours instead.

import { SCENE_GLOWS, SHADERS, type SceneId } from "./qtShaderSources";

export type { SceneId } from "./qtShaderSources";

const VERT = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

interface Prog {
  gl: WebGLRenderingContext;
  p: WebGLProgram;
  uR: WebGLUniformLocation | null;
  uT: WebGLUniformLocation | null;
  uM: WebGLUniformLocation | null;
}

/** Compile `scene` into `gl`; null if WebGL refuses (logged, never thrown). */
function build(gl: WebGLRenderingContext, scene: SceneId): Prog | null {
  const p = gl.createProgram();
  if (!p) return null;
  for (const [type, src] of [
    [gl.VERTEX_SHADER, VERT],
    [gl.FRAGMENT_SHADER, SHADERS[scene]],
  ] as const) {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error(`Scene ${scene}:`, gl.getShaderInfoLog(s));
      return null;
    }
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error(`Scene ${scene}:`, gl.getProgramInfoLog(p));
    return null;
  }
  gl.useProgram(p);
  const a = gl.getAttribLocation(p, "a");
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
    gl.STATIC_DRAW,
  );
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
  return {
    gl,
    p,
    uR: gl.getUniformLocation(p, "R"),
    uT: gl.getUniformLocation(p, "T"),
    uM: gl.getUniformLocation(p, "M"),
  };
}

function draw(
  pr: Prog,
  w: number,
  h: number,
  t: number,
  mx: number,
  my: number,
) {
  const { gl } = pr;
  gl.useProgram(pr.p);
  gl.viewport(0, 0, w, h);
  gl.uniform2f(pr.uR, w, h);
  gl.uniform1f(pr.uT, t);
  gl.uniform2f(pr.uM, mx, my);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

/** The scene's colours as a CSS gradient: the fallback without WebGL. */
export function sceneGradient(scene: SceneId): string {
  const c = SCENE_GLOWS[scene].map((v) => `rgb(${v.join(",")})`);
  return `linear-gradient(160deg, ${c[0]}, ${c[3]} 55%, ${c[5]})`;
}

/** An rgb() colour from the scene's glow, for the pill's halo. */
export function sceneHalo(scene: SceneId): string {
  return `rgb(${SCENE_GLOWS[scene][1].join(",")})`;
}

export interface SceneRunOptions {
  /** Frames a second while the window is focused. */
  fps: number;
  /** Frames a second while it is open but not focused. */
  idleFps: number;
  /** Highest device-pixel ratio to render at (the scene is soft anyway). */
  maxDpr: number;
  /** Paint only while this says so (the pill skips frames while closed). */
  isActive?: () => boolean;
}

const START = 20; // seconds: start mid-story, never at a blank frame zero

/**
 * Animates `scene` in `canvas`, sized to the canvas's box. Pauses while the
 * window is hidden or `isActive` says no, slows down while unfocused, and with
 * reduced motion paints one still frame (repainted when the size changes).
 * Returns a stop function.
 */
export function runScene(
  canvas: HTMLCanvasElement,
  scene: SceneId,
  opts: SceneRunOptions,
): () => void {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "low-power",
  });
  const pr = gl ? build(gl, scene) : null;
  if (!pr) {
    canvas.style.background = sceneGradient(scene);
    return () => {};
  }
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let aimX = 0,
    aimY = 0,
    mx = 0,
    my = 0,
    raf = 0,
    last = -1e9,
    stopped = false;
  const t0 = performance.now();
  const onMove = (e: PointerEvent) => {
    aimX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    aimY = 1 - (e.clientY / Math.max(1, window.innerHeight)) * 2;
  };
  const paint = (now: number) => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(opts.maxDpr, window.devicePixelRatio || 1);
    const W = Math.round(w * dpr),
      H = Math.round(h * dpr);
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
    if (!reduce) {
      mx += (aimX - mx) * 0.1;
      my += (aimY - my) * 0.1;
    }
    draw(pr, W, H, reduce ? START : START + (now - t0) / 1000, mx, my);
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
    window.addEventListener("pointermove", onMove, { passive: true });
    raf = requestAnimationFrame(frame);
  }
  const onLost = (e: Event) => e.preventDefault();
  canvas.addEventListener("webglcontextlost", onLost);
  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    ro?.disconnect();
    window.removeEventListener("pointermove", onMove);
    canvas.removeEventListener("webglcontextlost", onLost);
  };
}

// The picker's still frames share one hidden WebGL canvas, so four cards
// don't hold four contexts.
let still: {
  cv: HTMLCanvasElement;
  progs: Partial<Record<SceneId, Prog | null>>;
} | null = null;

/** One still frame of `scene` in a 2D `canvas` (for the theme picker). */
export function paintSceneStill(canvas: HTMLCanvasElement, scene: SceneId) {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  const g = canvas.getContext("2d");
  if (!w || !h || !g) return;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const W = Math.round(w * dpr),
    H = Math.round(h * dpr);
  if (!still) still = { cv: document.createElement("canvas"), progs: {} };
  const { cv, progs } = still;
  cv.width = W;
  cv.height = H;
  const gl = cv.getContext("webgl", {
    preserveDrawingBuffer: true,
    antialias: false,
  });
  if (gl && !(scene in progs)) progs[scene] = build(gl, scene);
  const pr = progs[scene];
  canvas.width = W;
  canvas.height = H;
  if (!gl || !pr) {
    canvas.style.background = sceneGradient(scene);
    return;
  }
  draw(pr, W, H, START, 0, 0);
  g.drawImage(cv, 0, 0);
}
