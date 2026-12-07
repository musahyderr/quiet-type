// Quiet Type: the living mercury Q at the top of the main settings page.
// Calm by design: it floats and bobs, its surface ripples like liquid metal,
// the colour theme's rainbow turns through it and a sheen of light passes
// over it now and then. When the pointer arrives it gives one small splash and
// leans gently toward it. Drawn about 30 times a second, only while on screen.
import React, { useEffect, useRef } from "react";
import { drawBead } from "@/overlay/QtOrb";
import mark from "@/assets/quiet-type-q.png";
import { QT_PILL_PALETTES, useQtTheme } from "@/lib/qtTheme";

const QtHero: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: 0, y: 0, over: false, enteredAt: -1e9 });
  const theme = useQtTheme();
  const palette = useRef<string[]>([]);
  palette.current = QT_PILL_PALETTES[theme].map(
    (c) => `rgb(${c[0]},${c[1]},${c[2]})`,
  );

  useEffect(() => {
    const cv = canvasRef.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    const img = new Image();
    img.src = mark;
    let raf = 0;
    let last = 0;
    let visible = true;
    let lx = 0;
    let ly = 0;
    let drops: { a: number; d: number; r: number; at: number }[] = [];
    let splashedFor = -1e9;
    const buf = document.createElement("canvas");
    let stillKey = "";
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    io.observe(cv);

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      if (!visible || document.hidden || now - last < 33) return;
      last = now;
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) return;
      const d = window.devicePixelRatio || 1;
      // Reduced motion: one still frame, painted again only if the size changes.
      const key = `${w}x${h}x${d}x${img.complete}x${palette.current[0]}`;
      if (reduce && key === stillKey) return;
      stillKey = key;
      if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) {
        cv.width = Math.round(w * d);
        cv.height = Math.round(h * d);
      }
      g.setTransform(d, 0, 0, d, 0, 0);
      g.clearRect(0, 0, w, h);
      const t = reduce ? 0 : now / 1000; // one steady clock: no sudden spins
      const p = pointer.current;
      // One small splash each time the pointer arrives.
      if (p.over && p.enteredAt !== splashedFor && !reduce) {
        splashedFor = p.enteredAt;
        for (let i = 0; i < 4; i++)
          drops.push({
            a: -0.8 + Math.random() * 2.2,
            d: w * (0.12 + Math.random() * 0.1),
            r: w * (0.02 + Math.random() * 0.02),
            at: now + i * 40,
          });
      }
      const cx = w / 2;
      const cy = h / 2;
      // Lean a few pixels toward the pointer, eased slowly.
      lx += ((p.over ? (p.x - cx) * 0.05 : 0) - lx) * 0.06;
      ly += ((p.over ? (p.y - cy) * 0.05 : 0) - ly) * 0.06;
      // Float: a slow bob, and a soft squash and stretch like a drop of
      // mercury, keeping its volume.
      const bob = Math.sin(t * 1.1) * Math.min(w, h) * 0.035;
      const sq = 0.03 * Math.sin(t * 2.2);
      const S = Math.min(w, h) * 0.86;
      // Shadow: smaller and fainter as the Q rises.
      const lift = 0.5 - bob / (Math.min(w, h) * 0.07);
      const sh = g.createRadialGradient(cx, h * 0.93, 0, cx, h * 0.93, S * 0.4);
      sh.addColorStop(0, `rgba(0,0,0,${0.16 + 0.1 * lift})`);
      sh.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = sh;
      g.beginPath();
      g.ellipse(
        cx,
        h * 0.93,
        S * (0.32 + 0.08 * lift),
        S * (0.06 + 0.02 * lift),
        0,
        0,
        Math.PI * 2,
      );
      g.fill();
      if (img.complete && img.naturalWidth) {
        // Paint the Q into its own buffer: liquid ripples, then colour and
        // light only where the metal is.
        const B = Math.ceil(S * d);
        if (buf.width !== B) buf.width = buf.height = B;
        const b = buf.getContext("2d");
        if (b) {
          b.setTransform(1, 0, 0, 1, 0, 0);
          b.globalCompositeOperation = "source-over";
          b.globalAlpha = 1;
          b.clearRect(0, 0, B, B);
          const iw = img.naturalWidth,
            ih = img.naturalHeight,
            rows = 64,
            amp = reduce ? 0 : B * 0.006;
          for (let r = 0; r < rows; r++) {
            const y0 = (r / rows) * ih,
              y1 = ((r + 1) / rows) * ih;
            const dx = Math.sin(r * 0.45 + t * 2.4) * amp;
            b.drawImage(
              img,
              0,
              y0,
              iw,
              y1 - y0,
              dx,
              (r / rows) * B,
              B,
              B / rows + 1,
            );
          }
          b.globalCompositeOperation = "source-atop";
          const cg = b.createConicGradient(t * 0.5, B * 0.45, B * 0.45);
          const pal = palette.current;
          pal.forEach((c, i) => cg.addColorStop(i / pal.length, c));
          cg.addColorStop(1, pal[0]);
          b.globalAlpha = 0.26;
          b.fillStyle = cg;
          b.fillRect(0, 0, B, B);
          // A sheen sweeping across every seven seconds.
          const k = ((t / 7) % 1) * 2.4 - 0.7;
          const sw = b.createLinearGradient(B * k, 0, B * (k + 0.35), B);
          sw.addColorStop(0, "rgba(255,255,255,0)");
          sw.addColorStop(0.5, "rgba(255,255,255,0.55)");
          sw.addColorStop(1, "rgba(255,255,255,0)");
          b.globalAlpha = reduce ? 0 : 0.5;
          b.fillStyle = sw;
          b.fillRect(0, 0, B, B);
        }
        g.save();
        g.translate(cx + lx, cy + ly - S * 0.03 + bob);
        g.rotate(0.04 * Math.sin(t * 0.9));
        g.scale(1 + sq, 1 - sq);
        g.drawImage(buf, -S / 2, -S / 2, S, S);
        g.restore();
      }
      // Droplets flung from the tail, then pulled back in.
      drops = drops.filter((dr) => now - dr.at < 900);
      for (const dr of drops) {
        const k = Math.max(0, Math.min(1, (now - dr.at) / 900));
        const reach =
          k < 0.35
            ? 1 - Math.pow(1 - k / 0.35, 3)
            : Math.pow(1 - (k - 0.35) / 0.65, 2);
        const tx = cx + lx + S * 0.3;
        const ty = cy + ly + S * 0.3 + bob;
        drawBead(
          g,
          tx + Math.cos(dr.a) * dr.d * reach,
          ty + Math.sin(dr.a) * dr.d * reach,
          dr.r * (0.5 + 0.5 * reach),
          0,
          t,
        );
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, []);

  return (
    <div className="qt-hero">
      <canvas
        ref={canvasRef}
        className="qt-hero-drop"
        aria-hidden="true"
        onPointerEnter={() => {
          pointer.current.over = true;
          pointer.current.enteredAt = performance.now();
        }}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect();
          pointer.current.x = e.clientX - b.left;
          pointer.current.y = e.clientY - b.top;
        }}
        onPointerLeave={() => (pointer.current.over = false)}
      />
    </div>
  );
};

export default QtHero;
