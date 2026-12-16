import { useEffect } from "react";
import { BookOpen, Grid3x3, Landmark, MousePointerClick, Sparkles, X } from "lucide-react";
import { KestrelLogo } from "./KestrelLogo";

interface TerminalGuideModalProps {
  open: boolean;
  chainId?: string;
  onClose: () => void;
  onStartSandbox: () => void;
}

const GUIDE_STEPS = [
  {
    step: "01",
    icon: Sparkles,
    title: "Live onyx-1 or Instant Sandbox",
    body: "You are viewing live Gno.land onyx-1 orderbooks. Connect Adena Wallet to sign real transactions, or switch to Sandbox for instant zero-wallet trading with funded balances.",
  },
  {
    step: "02",
    icon: MousePointerClick,
    title: "Click Any Price to Fill Ticket",
    body: "Click any bid or ask row in the Order Book to populate your Limit price, or use the Bid / Mid / Ask pills and +/- tick steppers on the right.",
  },
  {
    step: "03",
    icon: Grid3x3,
    title: "Execute Market, Limit, or 1-TX Grid",
    body: "Place GTC / IOC / FOK / Post-Only (ALO) orders, or open the Grid tab to deploy 2–20 symmetric market-making levels in a single atomic transaction.",
  },
  {
    step: "04",
    icon: Landmark,
    title: "Vault Faucet & VolGuard Telemetry",
    body: "Open Vault & Mint to mint kUSD/kBTC or deposit GNOT, hover Price & Depth charts for live crosshairs, and monitor dynamic fees in the VolGuard Hook tab.",
  },
];

export function TerminalGuideModal({ open, chainId = "gnoland-1", onClose, onStartSandbox }: TerminalGuideModalProps) {
  const steps = GUIDE_STEPS.map((s) => {
    if (s.step === "01") {
      return {
        ...s,
        title: `Live ${chainId}, onyx-1, or Sandbox`,
        body: `You are connected to ${chainId}. Switch anytime between Sandbox, onyx-1, and Mainnet in the top bar — connect Adena Wallet to sign on-chain transactions, or use Sandbox for instant zero-wallet trading.`,
      };
    }
    if (s.step === "04" && chainId === "gnoland-1") {
      return {
        ...s,
        title: "Escrow Vault & VolGuard Telemetry",
        body: "Open Vault to deposit or withdraw GNOT, kUSD, and kBTC, hover Price & Depth charts for live crosshairs, and monitor dynamic fees in the VolGuard Hook tab.",
      };
    }
    return s;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kestrel Terminal Quick-Start Guide"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="pro-shell animate-pro-rise w-full max-w-xl p-6">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <KestrelLogo size={32} variant="dark" />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-semibold text-white">Quick-Start Trading Guide</h3>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#d4d4d8]">
                  <BookOpen className="h-2.5 w-2.5" /> 4 Steps
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#8e8e96]">
                Everything you need to navigate Kestrel&apos;s on-chain CLOB workstation
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close guide"
            onClick={onClose}
            className="pro-btn-outline p-1.5 text-[#8e8e96] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {steps.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-xl border border-white/[0.08] bg-[#08080a] p-4 transition hover:border-white/20"
              >
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/[0.08] text-white">
                    <Icon className="h-3.5 w-3.5" />
                  </div>
                  <span className="font-mono-num text-[10px] font-medium text-[#64646c]">STEP {item.step}</span>
                </div>
                <h4 className="text-xs font-semibold text-white">{item.title}</h4>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#9898a0]">{item.body}</p>
              </div>
            );
          })}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-4">
          <span className="text-[11px] text-[#71717a]">Re-open anytime from the Guide button in the top bar.</span>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="pro-btn-outline px-4 py-2 text-xs font-medium text-white"
            >
              Explore Live onyx-1
            </button>
            <button
              type="button"
              onClick={() => {
                onStartSandbox();
                onClose();
              }}
              className="pro-btn-white inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
            >
              <Sparkles className="h-3.5 w-3.5" /> Start in Sandbox
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
