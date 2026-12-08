/**
 * Subtle monochrome Gno-inspired obsidian backdrop with soft white radial glow
 * and fine vertical architectural hairlines (matching Traders Hub structure).
 */
export function TradingBackdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden bg-[#080808]" aria-hidden="true">
      {/* Subtle monochrome top-center spotlight */}
      <div
        className="absolute left-1/2 -top-[240px] h-[540px] w-[1040px] -translate-x-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(ellipse 60% 55% at 50% 50%, rgba(255, 255, 255, 0.09) 0%, rgba(255, 255, 255, 0.03) 45%, transparent 75%)",
          filter: "blur(52px)",
        }}
      />

      {/* Fine vertical architectural hairlines */}
      <div
        className="absolute inset-0 opacity-[0.04]"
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
