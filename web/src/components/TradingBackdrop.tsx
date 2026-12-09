/**
 * Subtle monochrome Gno-inspired obsidian backdrop with gently drifting radial spotlight
 * and fine vertical architectural hairlines.
 */
export function TradingBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#08080a]" aria-hidden="true">
      {/* Gently breathing monochrome top-center spotlight */}
      <div
        className="animate-ambient-float absolute left-1/2 -top-[220px] h-[560px] w-[1040px] rounded-full"
        style={{
          background:
            "radial-gradient(ellipse 60% 55% at 50% 50%, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.035) 45%, transparent 75%)",
          filter: "blur(52px)",
        }}
      />

      {/* Fine vertical architectural hairlines */}
      <div
        className="absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage: "linear-gradient(to right, rgba(255,255,255,0.75) 1px, transparent 1px)",
          backgroundSize: "120px 100%",
          maskImage: "radial-gradient(ellipse 80% 60% at 50% 20%, black 25%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(ellipse 80% 60% at 50% 20%, black 25%, transparent 80%)",
        }}
      />
    </div>
  );
}
