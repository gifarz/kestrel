import { useEffect, useRef } from "react";

interface Star {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  tint: boolean;
}

interface Streak {
  angle: number; // angle along bottom arc of inverted planet (radians around PI/2)
  progress: number; // 0..1 outward travel
  speed: number;
  length: number;
  width: number;
  hue: number; // 272..295 violet-magenta
}

/**
 * 60fps Zapline-inspired Royal Violet cosmic horizon renderer:
 * - Pure #000000 twinkling starfield
 * - Rippling Royal Violet & Magenta plasma arc on the inverted planet rim
 * - Outward-racing luminous light streaks & breathing corona
 * Automatically falls back to a crisp static frame under prefers-reduced-motion.
 */
export function CosmicBackdrop() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let rafId = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let stars: Star[] = [];
    let streaks: Streak[] = [];

    const initScene = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = Math.min(window.innerHeight, 960);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      // Deterministic starfield
      let seed = 918273;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      const starCount = Math.min(190, Math.floor((width * height) / 6200));
      stars = Array.from({ length: starCount }, () => ({
        x: rand() * width,
        y: rand() * height,
        r: rand() > 0.84 ? 1.4 : 0.85,
        baseAlpha: 0.16 + rand() * 0.5,
        phase: rand() * Math.PI * 2,
        speed: 0.6 + rand() * 1.6,
        tint: rand() > 0.72,
      }));

      // Outward-racing plasma light streaks along the bottom arc
      streaks = Array.from({ length: 28 }, () => ({
        angle: Math.PI * 0.5 + (rand() - 0.5) * 1.15,
        progress: rand(),
        speed: 0.18 + rand() * 0.34,
        length: 45 + rand() * 95,
        width: 1 + rand() * 2.1,
        hue: 270 + rand() * 26,
      }));
    };

    const drawFrame = (tSec: number) => {
      ctx.clearRect(0, 0, width, height);

      // 1. Twinkling starfield
      for (const s of stars) {
        const twinkle = reducedMotion ? 1 : 0.55 + 0.45 * Math.sin(tSec * s.speed + s.phase);
        const alpha = s.baseAlpha * twinkle;
        ctx.fillStyle = s.tint ? `rgba(218, 174, 255, ${alpha})` : `rgba(247, 247, 248, ${alpha})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Planet geometry (inverted horizon curving smoothly down from top center)
      const cx = width * 0.5;
      const breath = reducedMotion ? 1 : 1 + 0.014 * Math.sin(tSec * 1.15);
      const rx = Math.max(460, width * 0.42) * breath;
      const ry = 310 * breath;
      const cy = -ry + 118; // bottom rim sits cleanly at y ≈ 118px

      ctx.save();
      ctx.globalCompositeOperation = "screen";

      // 2. Wide breathing violet-magenta ambient corona
      const coronaPulse = reducedMotion ? 0.52 : 0.46 + 0.12 * Math.sin(tSec * 1.4);
      const coronaGrad = ctx.createRadialGradient(cx, cy + ry * 0.88, 10, cx, cy + ry * 0.92, rx * 1.15);
      coronaGrad.addColorStop(0, `rgba(182, 74, 255, ${coronaPulse})`);
      coronaGrad.addColorStop(0.35, `rgba(147, 18, 255, ${coronaPulse * 0.58})`);
      coronaGrad.addColorStop(0.68, `rgba(122, 28, 248, ${coronaPulse * 0.18})`);
      coronaGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = coronaGrad;
      ctx.fillRect(0, 0, width, Math.min(height, 460));

      // 3. Outward-racing luminous plasma streaks
      for (const st of streaks) {
        if (!reducedMotion) {
          st.progress += st.speed * 0.016;
          if (st.progress > 1) {
            st.progress = 0;
            st.angle = Math.PI * 0.5 + (Math.random() - 0.5) * 1.18;
          }
        }
        const cosA = Math.cos(st.angle);
        const sinA = Math.sin(st.angle);
        const rimX = cx + rx * cosA;
        const rimY = cy + ry * sinA;

        // Outward normal direction
        const dist = st.progress * 145;
        const x1 = rimX + cosA * dist;
        const y1 = rimY + sinA * dist * 1.35;
        const x2 = x1 + cosA * st.length * (0.4 + st.progress * 0.8);
        const y2 = y1 + sinA * st.length * (0.55 + st.progress * 0.95);

        const fade = Math.sin(st.progress * Math.PI);
        const grad = ctx.createLinearGradient(x1, y1, x2, y2);
        grad.addColorStop(0, `hsla(${st.hue}, 100%, 76%, ${fade * 0.65})`);
        grad.addColorStop(0.5, `hsla(${st.hue - 8}, 100%, 60%, ${fade * 0.35})`);
        grad.addColorStop(1, "rgba(0,0,0,0)");

        ctx.strokeStyle = grad;
        ctx.lineWidth = st.width;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }

      // 4. Multi-layered rippling plasma rim along the inverted planet arc
      const drawPlasmaArc = (
        offsetY: number,
        lineWidth: number,
        blur: number,
        color: string,
        amp: number,
        freq: number,
        phaseMul: number
      ) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.shadowColor = "#a020ff";
        ctx.shadowBlur = blur;
        ctx.beginPath();
        const steps = 96;
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const ang = Math.PI * 0.14 + frac * (Math.PI * 0.72);
          const wave = reducedMotion
            ? 0
            : Math.sin(ang * freq + tSec * phaseMul) * amp +
              Math.cos(ang * (freq * 1.7) - tSec * (phaseMul * 0.7)) * (amp * 0.5);
          const px = cx + (rx + wave) * Math.cos(ang);
          const py = cy + (ry + offsetY + wave * 0.7) * Math.sin(ang);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.restore();
      };

      // Outer magenta-violet plasma halo arc
      drawPlasmaArc(2, 18, 34, "rgba(147, 18, 255, 0.55)", 4.5, 5, 2.1);
      // Mid electric violet ripple arc
      drawPlasmaArc(0, 7, 18, "rgba(192, 107, 255, 0.85)", 3.0, 8, -2.8);
      // Razor-sharp bright white-violet core rim
      drawPlasmaArc(-1, 2.4, 10, "rgba(246, 228, 255, 0.96)", 1.6, 11, 3.4);

      ctx.restore();

      // 5. Dark occulting planet body above the rim so the arc pops with deep contrast
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx - 1, ry - 1, 0, 0, Math.PI * 2);
      const bodyGrad = ctx.createRadialGradient(cx, cy + ry * 0.45, ry * 0.25, cx, cy + ry * 0.55, ry * 1.05);
      bodyGrad.addColorStop(0, "#020105");
      bodyGrad.addColorStop(0.76, "#06020d");
      bodyGrad.addColorStop(0.94, "rgba(62, 10, 118, 0.42)");
      bodyGrad.addColorStop(1, "rgba(160, 32, 255, 0.0)");
      ctx.fillStyle = bodyGrad;
      ctx.fill();
      ctx.restore();
    };

    initScene();

    if (reducedMotion) {
      drawFrame(0);
    } else {
      const start = performance.now();
      const loop = (now: number) => {
        drawFrame((now - start) / 1000);
        rafId = window.requestAnimationFrame(loop);
      };
      rafId = window.requestAnimationFrame(loop);
    }

    const onResize = () => {
      initScene();
      if (reducedMotion) drawFrame(0);
    };
    window.addEventListener("resize", onResize);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-black" aria-hidden="true">
      <canvas ref={canvasRef} className="block h-full w-full" />
    </div>
  );
}
