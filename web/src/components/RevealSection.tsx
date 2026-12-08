import { useEffect, useRef, useState, type ReactNode } from "react";

interface RevealSectionProps {
  id?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Snappy one-shot IntersectionObserver scroll reveal (14px upward rise, 480ms expo-out).
 * Positive rootMargin ensures sections begin illuminating immediately as they approach
 * the viewport so users never encounter blank dark dead zones while scrolling.
 */
export function RevealSection({ id, className = "", children }: RevealSectionProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) {
      setVisible(true);
      return;
    }
    const el = ref.current;
    if (!el) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.01, rootMargin: "0px 0px 100px 0px" }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      id={id}
      ref={ref}
      className={`transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
        visible ? "translate-y-0 opacity-100" : "translate-y-3.5 opacity-0"
      } ${className}`}
    >
      {children}
    </div>
  );
}
