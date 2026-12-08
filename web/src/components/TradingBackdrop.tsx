/**
 * Subtle institutional obsidian backdrop with ambient lime-olive radial spotlight
 * and crisp hairline grid — matches prop-trading terminal clarity with zero visual noise.
 */
export function TradingBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#050606]" aria-hidden="true">
      {/* Subtle top-center ambient lime-olive spotlight */}
      <div
        className="absolute left-1/2 -top-[220px] h-[560px] w-[1080px] -translate-x-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse 60% 55% at 50% 50%, rgba(159, 239, 0, 0.13) 0%, rgba(107, 168, 0, 0.05) 45%, transparent 75%)",
          filter: "blur(48px)",
        }}
      />

      {/* Faint architectural trading grid */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
          maskImage: "radial-gradient(ellipse 75% 55% at 50% 18%, black 20%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse 75% 55% at 50% 18%, black 20%, transparent 80%)",
        }}
      />
    </div>
  );
}
