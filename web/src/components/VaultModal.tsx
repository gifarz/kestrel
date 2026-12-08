import { useEffect, useState } from "react";
import { X, Droplets, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { PRICE_SCALE, assetLabel, fmtScaled, type ConnectionMode, type UserState } from "../lib/types";

interface VaultModalProps {
  open: boolean;
  onClose: () => void;
  userState: UserState;
  mode: ConnectionMode;
  busy: boolean;
  onFaucet: (symbol: "kUSD" | "kBTC") => Promise<void>;
  onDeposit: (asset: string, amountScaled: number) => Promise<void>;
  onWithdraw: (asset: string, amountScaled: number) => Promise<void>;
}

export function VaultModal({ open, onClose, userState, mode, busy, onFaucet, onDeposit, onWithdraw }: VaultModalProps) {
  const [asset, setAsset] = useState("ugnot");
  const [amount, setAmount] = useState("10");

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const amtScaled = Math.round((parseFloat(amount) || 0) * PRICE_SCALE);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kestrel Escrow Vault and Faucet"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
    >
      <div className="pro-shell animate-pro-rise w-full max-w-md p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-white">Kestrel Escrow Vault &amp; Faucet</h3>
              <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#d4d4d8]">
                {mode === "sim" ? "Sandbox" : "onyx-1"}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#8e8e96]">Zero-dust on-chain subaccount balances</p>
          </div>
          <button
            type="button"
            aria-label="Close vault modal"
            onClick={onClose}
            className="pro-btn-outline p-1.5 text-[#8e8e96] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 space-y-2 rounded-xl border border-white/[0.08] bg-[#08080a] p-3.5 text-xs">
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

        <div className="mb-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-white">
            <Droplets className="h-3.5 w-3.5" /> Testnet Faucet{" "}
            <code className="rounded bg-[#151519] px-2 py-0.5 text-[10px] text-[#d4d4d8]">r/kestrel/tokens</code>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onFaucet("kUSD")}
              className="pro-btn-outline py-2 text-xs font-semibold text-white"
            >
              +10,000 kUSD
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onFaucet("kBTC")}
              className="pro-btn-outline py-2 text-xs font-semibold text-white"
            >
              +1.0 kBTC
            </button>
          </div>
        </div>

        <div className="space-y-3 border-t border-white/[0.08] pt-4">
          <div className="grid grid-cols-2 gap-2.5">
            <select
              value={asset}
              onChange={(e) => setAsset(e.target.value)}
              className="rounded-lg border border-white/10 bg-[#08080a] px-3 py-2 text-xs text-white outline-none focus:border-white/50"
            >
              <option value="ugnot">GNOT (native)</option>
              <option value="kUSD">kUSD (GRC20)</option>
              <option value="kBTC">kBTC (GRC20)</option>
            </select>
            <input
              type="text"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(",", ".").replace(/[^0-9.]/g, ""))}
              className="font-mono-num rounded-lg border border-white/10 bg-[#08080a] px-3 py-2 text-xs text-white outline-none focus:border-white/50"
            />
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy || amtScaled <= 0}
              onClick={() => onDeposit(asset, amtScaled)}
              className="pro-btn-white flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <ArrowDownToLine className="h-3.5 w-3.5" /> Deposit
            </button>
            <button
              type="button"
              disabled={busy || amtScaled <= 0}
              onClick={() => onWithdraw(asset, amtScaled)}
              className="pro-btn-outline flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
