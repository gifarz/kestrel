import { useEffect, useState } from "react";
import { X, Copy, Check, LogOut, ArrowDownToLine, Landmark, ExternalLink, RefreshCw } from "lucide-react";
import { ONYX_FAUCET_URL, type WalletBalances } from "../lib/gnoClient";
import { assetLabel, fmtScaled, type UserState } from "../lib/types";

interface WalletModalProps {
  open: boolean;
  onClose: () => void;
  address: string;
  chainId?: string;
  explorerBase?: string;
  dexSubpath?: string;
  walletBalances: WalletBalances;
  userState: UserState;
  busy: boolean;
  onRefresh: () => void;
  onDeposit: (asset: string, amountScaled: number) => Promise<void>;
  onOpenVault: () => void;
  onDisconnect: () => void;
}

export function WalletModal({
  open,
  onClose,
  address,
  chainId = "onyx-1",
  explorerBase = "https://onyx.testnets.gno.land",
  dexSubpath = "dex",
  walletBalances,
  userState,
  busy,
  onRefresh,
  onDeposit,
  onOpenVault,
  onDisconnect,
}: WalletModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const copyAddr = () => {
    navigator.clipboard?.writeText(address).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Connected Adena Wallet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="pro-shell w-full max-w-md p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
            <h3 className="text-base font-semibold text-white">Adena Wallet</h3>
            <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#d4d4d8]">
              {chainId}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Refresh balances"
              onClick={onRefresh}
              className="pro-btn-outline p-1.5 text-[#8e8e96] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Close wallet modal"
              onClick={onClose}
              className="pro-btn-outline p-1.5 text-[#8e8e96] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Address Bar */}
        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#08080a] px-3 py-2.5">
          <code className="font-mono-num truncate text-xs text-[#e4e4e7]">{address}</code>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={copyAddr}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.05] px-2 py-1 text-[10.5px] font-medium text-[#d4d4d8] hover:border-white/30 hover:text-white"
            >
              {copied ? <Check className="h-3 w-3 text-[#22c55e]" /> : <Copy className="h-3 w-3" />}
              {copied ? "Copied" : "Copy"}
            </button>
            <a
              href={`${explorerBase}/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/${dexSubpath}`}
              target="_blank"
              rel="noopener noreferrer"
              title={`View on ${chainId}`}
              className="rounded-md border border-white/10 bg-white/[0.05] p-1 text-[#8e8e96] hover:border-white/30 hover:text-white"
            >
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>

        {/* Wallet Balances (On-Chain Adena + GRC20) */}
        <div className="mb-3">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-[#8e8e96]">
            <span>Wallet Balances (Adena / GRC20)</span>
            {chainId !== "gnoland-1" ? (
              <a
                href={ONYX_FAUCET_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#d4d4d8] underline decoration-white/25 underline-offset-2 hover:text-white"
              >
                GNOT Faucet ↗
              </a>
            ) : (
              <span className="text-[10.5px] text-[#71717a]">gnoland-1</span>
            )}
          </div>
          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#08080a] p-3 text-xs">
            {(["ugnot", "kUSD", "kBTC"] as const).map((a) => {
              const bal = walletBalances[a];
              const dec = a === "kUSD" ? 2 : 4;
              const canQuickDeposit = a !== "ugnot" && bal > 0;
              return (
                <div key={a} className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{assetLabel(a)}</span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-white">{fmtScaled(bal, dec)}</span>
                    {canQuickDeposit && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onDeposit(a, bal)}
                        className="inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/[0.08] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-white/15 disabled:opacity-50"
                      >
                        <ArrowDownToLine className="h-2.5 w-2.5" /> Deposit
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* DEX Escrow Vault Balances */}
        <div className="mb-4">
          <div className="mb-1.5 text-[11px] font-medium text-[#8e8e96]">Kestrel Escrow Vault (Tradable)</div>
          <div className="space-y-2 rounded-xl border border-white/[0.08] bg-[#08080a] p-3 text-xs">
            {["ugnot", "kUSD", "kBTC"].map((a) => {
              const bal = userState.balances[a] || { available: 0, locked: 0 };
              const dec = a === "kUSD" ? 2 : 4;
              return (
                <div key={a} className="flex items-center justify-between">
                  <span className="font-semibold text-white">{assetLabel(a)}</span>
                  <span className="font-mono-num text-white">
                    Free: <strong className="text-[#22c55e]">{fmtScaled(bal.available, dec)}</strong>{" "}
                    <span className="text-[#787880]">| Locked: {fmtScaled(bal.locked, dec)}</span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenVault();
            }}
            className="pro-btn-outline flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-white"
          >
            <Landmark className="h-3.5 w-3.5" /> {chainId === "gnoland-1" ? "Escrow Vault" : "Vault & Faucet"}
          </button>
          <button
            type="button"
            onClick={() => {
              onDisconnect();
              onClose();
            }}
            className="flex items-center justify-center gap-1.5 rounded-full border border-red-500/35 bg-red-500/10 py-2 text-xs font-semibold text-red-300 transition hover:border-red-400/60 hover:bg-red-500/20 hover:text-red-200"
          >
            <LogOut className="h-3.5 w-3.5" /> Disconnect
          </button>
        </div>
      </div>
    </div>
  );
}
