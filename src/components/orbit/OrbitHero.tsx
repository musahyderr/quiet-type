// Quiet Type: the living mercury Q at the top of the main settings page.
// Calm by design: it breathes slowly, a rainbow drifts through the metal, and
// when the pointer arrives it gives one small splash and leans gently toward it.
// Drawn about 30 times a second and only while it is on screen.
import React, { useEffect, useRef } from "react";
import { drawBead } from "@/overlay/OrbitOrb";
import mark from "@/assets/quiet-type-q.png";

const PALETTE = [
  "rgb(78,112,226)",
  "rgb(142,104,222)",
  "rgb(214,104,168)",
  "rgb(236,128,112)",
  "rgb(236,186,104)",
  "rgb(92,196,176)",
];

const OrbitHero: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointer = useRef({ x: 0, y: 0, over: false, enteredAt: -1e9 });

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
      const d = window.devicePixelRatio || 1;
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
      const breath = 1 + 0.02 * Math.sin(t * 1.6);
      const S = Math.min(w, h) * 0.86 * breath;
      // Soft shadow under the floating Q.
      const sh = g.createRadialGradient(cx, h * 0.93, 0, cx, h * 0.93, S * 0.4);
      sh.addColorStop(0, "rgba(0,0,0,0.22)");
      sh.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = sh;
      g.beginPath();
      g.ellipse(cx, h * 0.93, S * 0.4, S * 0.08, 0, 0, Math.PI * 2);
      g.fill();
      if (img.complete && img.naturalWidth) {
        g.save();
        g.translate(cx + lx, cy + ly - S * 0.03);
        g.rotate(0.025 * Math.sin(t * 0.9));
        g.drawImage(img, -S / 2, -S / 2, S, S);
        // A rainbow drifting slowly through the metal (only where the Q is).
        g.globalCompositeOperation = "source-atop";
        const cg = g.createConicGradient(t * 0.35, 0, 0);
        PALETTE.forEach((c, i) => cg.addColorStop(i / PALETTE.length, c));
        cg.addColorStop(1, PALETTE[0]);
        g.globalAlpha = 0.14;
        g.fillStyle = cg;
        g.fillRect(-S / 2, -S / 2, S, S);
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
        const ty = cy + ly + S * 0.3;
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
    <div className="orbit-hero">
      <canvas
        ref={canvasRef}
        className="orbit-hero-drop"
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
      <div className="orbit-hero-text">
        {/* eslint-disable-next-line i18next/no-literal-string */}
        <h1>Talk, and it types.</h1>
        {/* eslint-disable-next-line i18next/no-literal-string */}
        <p>
          Hold your talk key and speak. Your words appear as you go, and they
          land where your cursor is. Nothing leaves your computer.
        </p>
      </div>
    </div>
  );
};

export default OrbitHero;
