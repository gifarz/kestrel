import { useEffect, useRef, useState } from "react";

interface TaglineRevealProps {
  text: string;
}

/**
 * Mandatory word-by-word scroll-linked tagline reveal (B11).
 * Words start muted (~28% opacity) and illuminate sequentially in reading order
 * via requestAnimationFrame-throttled viewport progress. Respects prefers-reduced-motion.
 */
export function TaglineReveal({ text }: TaglineRevealProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const words = text.split(" ");
  const [activeCount, setActiveCount] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setActiveCount(words.length);
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      // Progress from 0 when element enters bottom 85% of viewport to 1 at upper 30%
      const start = vh * 0.88;
      const end = vh * 0.28;
      const raw = (start - rect.top) / (start - end);
      const clamped = Math.max(0, Math.min(1, raw));
      setActiveCount(Math.round(clamped * words.length));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [words.length]);

  return (
    <div ref={containerRef} className="mx-auto max-w-[680px] py-20 text-center sm:py-24">
      <p className="text-3xl font-semibold tracking-tight leading-tight sm:text-5xl [text-wrap:balance]">
        {words.map((word, idx) => {
          const lit = idx < activeCount;
          const isHighlight = word === "GnoVM" || word === "Kestrel" || word === "transparently";
          return (
            <span
              key={`${word}-${idx}`}
              className={`inline-block transition-colors duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                lit ? (isHighlight ? "text-[#c06bff]" : "text-[#f7f7f8]") : "text-[#f7f7f8]/25"
              }`}
            >
              {word}
              {idx < words.length - 1 ? "\u00A0" : ""}
            </span>
          );
        })}
      </p>
    </div>
  );
}
