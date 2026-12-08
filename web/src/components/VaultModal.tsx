import { useState } from "react";
import { X, Droplets, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { PRICE_SCALE, assetLabel, fmtScaled, type UserState } from "../lib/types";

interface VaultModalProps {
  open: boolean;
  onClose: () => void;
  userState: UserState;
  busy: boolean;
  onFaucet: (symbol: "kUSD" | "kBTC") => Promise<void>;
  onDeposit: (asset: string, amountScaled: number) => Promise<void>;
  onWithdraw: (asset: string, amountScaled: number) => Promise<void>;
}

export function VaultModal({ open, onClose, userState, busy, onFaucet, onDeposit, onWithdraw }: VaultModalProps) {
  const [asset, setAsset] = useState("ugnot");
  const [amount, setAmount] = useState("10");

  if (!open) return null;

  const amtScaled = Math.round((parseFloat(amount) || 0) * PRICE_SCALE);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Kestrel Escrow Vault and Faucet"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="zap-shell animate-zap-rise w-full max-w-md p-5">
        <div className="relative z-10">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#f7f7f8]">Kestrel Escrow Vault & Faucet</h3>
              <p className="text-xs text-[#8b8988]">Deterministic on-chain subaccount balances</p>
            </div>
            <button
              onClick={onClose}
              className="rounded-full border border-white/10 bg-[#16121d] p-1.5 text-[#8b8988] transition hover:border-[#9312ff]/50 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Balances */}
          <div className="mb-4 space-y-2 rounded-xl border border-[#9312ff]/20 bg-black/60 p-3.5 text-xs">
            {["ugnot", "kUSD", "kBTC"].map((a) => {
              const bal = userState.balances[a] || { available: 0, locked: 0 };
              return (
                <div key={a} className="flex items-center justify-between">
                  <span className="font-semibold text-[#f7f7f8]">{assetLabel(a)}</span>
                  <span className="font-mono-num text-[#f7f7f8]">
                    Free: <strong className="text-[#45b558]">{fmtScaled(bal.available, 3)}</strong>{" "}
                    <span className="text-[#8b8988]">| Locked: {fmtScaled(bal.locked, 3)}</span>
                  </span>
                </div>
              );
            })}
          </div>

          {/* Testnet Faucet */}
          <div className="mb-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-[#d896ff]">
              <Droplets className="h-3.5 w-3.5 text-[#a020ff]" /> Testnet Faucet{" "}
              <code className="rounded-full border border-white/10 bg-[#16121d] px-2 py-0.5 text-[10px] text-[#c06bff]">
                r/kestrel/tokens
              </code>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => onFaucet("kUSD")}
                className="zap-btn-secondary py-2 text-xs font-semibold text-[#d896ff]"
              >
                +10,000 kUSD
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => onFaucet("kBTC")}
                className="zap-btn-secondary py-2 text-xs font-semibold text-[#d896ff]"
              >
                +1.0 kBTC
              </button>
            </div>
          </div>

          {/* Deposit / Withdraw */}
          <div className="space-y-3 border-t border-white/10 pt-4">
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={asset}
                onChange={(e) => setAsset(e.target.value)}
                className="rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
              >
                <option value="ugnot">GNOT (native)</option>
                <option value="kUSD">kUSD (GRC20)</option>
                <option value="kBTC">kBTC (GRC20)</option>
              </select>
              <input
                type="number"
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="font-mono-num rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy || amtScaled <= 0}
                onClick={() => onDeposit(asset, amtScaled)}
                className="zap-btn-primary flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <ArrowDownToLine className="h-3.5 w-3.5" /> Deposit
              </button>
              <button
                type="button"
                disabled={busy || amtScaled <= 0}
                onClick={() => onWithdraw(asset, amtScaled)}
                className="zap-btn-secondary flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
