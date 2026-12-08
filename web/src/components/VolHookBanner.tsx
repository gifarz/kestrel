import { ShieldCheck, Activity } from "lucide-react";
import type { VolHookRegime } from "../lib/types";

interface VolHookBannerProps {
  regime: VolHookRegime;
}

export function VolHookBanner({ regime }: VolHookBannerProps) {
  const badgeColor =
    regime.regime === "VOLATILE"
      ? "border-[#ef4444]/50 bg-[#ef4444]/15 text-[#ef4444]"
      : regime.regime === "ACTIVE"
        ? "border-[#d4d4d4]/50 bg-[#d4d4d4]/15 text-[#d4d4d4]"
        : "border-[#ffffff]/45 bg-[#ffffff]/12 text-[#ffffff]";

  return (
    <div className="pro-card flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-xs">
      <div className="flex items-center gap-2.5">
        <ShieldCheck className="h-4 w-4 text-[#ffffff]" />
        <span className="font-semibold text-[#f5f7f6]">VolGuard Cross Realm Hook</span>
        <span className={`font-mono-num rounded-full border px-2.5 py-0.5 text-[10px] font-semibold ${badgeColor}`}>
          {regime.regime}
        </span>
      </div>

      <div className="font-mono-num flex flex-wrap items-center gap-4 text-[11px] text-[#848b88]">
        <span className="flex items-center gap-1">
          <Activity className="h-3.5 w-3.5 text-[#ffffff]" />
          EWMA Vol: <strong className="text-[#f5f7f6]">{regime.ewmaVolBps} bps</strong>
        </span>
        <span>
          Taker Fee: <strong className="text-[#f5f7f6]">{regime.takerFeeBps} bps</strong>
        </span>
        <span>
          Maker Rebate: <strong className="text-[#22c55e]">{regime.makerFeeBps} bps</strong>
        </span>
        <span>
          Circuit Breaker: <strong className="text-[#d4d4d4]">±{regime.circuitBreakerBps / 100}%</strong> ({regime.ordersBlocked} blocked)
        </span>
      </div>
    </div>
  );
}
