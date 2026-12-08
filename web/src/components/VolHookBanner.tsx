import { ShieldCheck, Activity } from "lucide-react";
import type { VolHookRegime } from "../lib/types";

interface VolHookBannerProps {
  regime: VolHookRegime;
}

export function VolHookBanner({ regime }: VolHookBannerProps) {
  const badgeColor =
    regime.regime === "VOLATILE"
      ? "border-[#f03b2a]/50 bg-[#f03b2a]/15 text-[#ff7c70]"
      : regime.regime === "ACTIVE"
        ? "border-[#a020ff]/55 bg-[#9312ff]/20 text-[#d896ff]"
        : "border-[#45b558]/50 bg-[#45b558]/15 text-[#45b558]";

  return (
    <div className="zap-card flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs">
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="h-4 w-4 text-[#a020ff]" />
        <span className="font-semibold text-[#f7f7f8]">VolGuard Hook Realm</span>
        <span className={`font-mono-num rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeColor}`}>
          {regime.regime}
        </span>
      </div>

      <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-[#8b8988]">
        <span className="flex items-center gap-1">
          <Activity className="h-3.5 w-3.5 text-[#9312ff]" />
          EWMA Vol: <strong className="text-[#f7f7f8]">{regime.ewmaVolBps} bps</strong>
        </span>
        <span>
          Taker Fee: <strong className="text-[#f7f7f8]">{regime.takerFeeBps} bps</strong>
        </span>
        <span>
          Maker Rebate: <strong className="text-[#45b558]">{regime.makerFeeBps} bps</strong>
        </span>
        <span>
          Circuit Breaker: <strong className="text-[#c06bff]">±{regime.circuitBreakerBps / 100}%</strong> ({regime.ordersBlocked} blocked)
        </span>
      </div>
    </div>
  );
}
