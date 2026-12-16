import { useEffect, useState } from "react";
import {
  X,
  Droplets,
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  AlertTriangle,
  Loader2,
} from "lucide-react";
import { ONYX_FAUCET_URL, type WalletBalances } from "../lib/gnoClient";
import { PRICE_SCALE, assetLabel, fmtScaled, type ConnectionMode, type UserState } from "../lib/types";

interface VaultModalProps {
  open: boolean;
  onClose: () => void;
  userState: UserState;
  mode: ConnectionMode;
  chainId?: string;
  busy: boolean;
  adenaConnected?: boolean;
  nativeUgnot?: number | null;
  walletBalances?: WalletBalances;
  onFaucet: (symbol: "kUSD" | "kBTC") => Promise<void>;
  onDeposit: (asset: string, amountScaled: number) => Promise<void>;
  onWithdraw: (asset: string, amountScaled: number) => Promise<void>;
}

export function VaultModal({
  open,
  onClose,
  userState,
  mode,
  chainId = "onyx-1",
  busy,
  adenaConnected = false,
  nativeUgnot = null,
  walletBalances,
  onFaucet,
  onDeposit,
  onWithdraw,
}: VaultModalProps) {
  const [asset, setAsset] = useState("ugnot");
  const [amount, setAmount] = useState("10");
  const [pendingFaucet, setPendingFaucet] = useState<"kUSD" | "kBTC" | null>(null);
  const [pendingOp, setPendingOp] = useState<"deposit" | "withdraw" | null>(null);

  const handleFaucetClick = async (symbol: "kUSD" | "kBTC") => {
    setPendingFaucet(symbol);
    try {
      await onFaucet(symbol);
    } finally {
      setPendingFaucet(null);
    }
  };

  const handleVaultOp = async (op: "deposit" | "withdraw") => {
    setPendingOp(op);
    try {
      if (op === "deposit") {
        await onDeposit(asset, amtScaled);
      } else {
        await onWithdraw(asset, amtScaled);
      }
    } finally {
      setPendingOp(null);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isMainnet = mode === "live" && chainId === "gnoland-1";
  const amtScaled = Math.round((parseFloat(amount) || 0) * PRICE_SCALE);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isMainnet ? "Kestrel Escrow Vault" : "Kestrel Escrow Vault and Faucet"}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
    >
      <div className="pro-shell w-full max-w-md p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-semibold text-white">
                {isMainnet ? "Kestrel Escrow Vault" : "Kestrel Escrow Vault & Faucet"}
              </h3>
              <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-[#d4d4d8]">
                {mode === "sim" ? "Sandbox" : chainId}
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

        <div className="mb-3 space-y-2 rounded-xl border border-white/[0.08] bg-[#08080a] p-3.5 text-xs">
          <div className="text-[10.5px] font-medium tracking-wide text-[#787880] uppercase">Escrow Vault (Tradable)</div>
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

        {mode === "live" && adenaConnected && walletBalances && (walletBalances.kUSD > 0 || walletBalances.kBTC > 0) && (
          <div className="mb-4 space-y-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.07] p-3 text-xs">
            <div className="text-[10.5px] font-medium text-emerald-300">
              In Adena Wallet (ready to deposit to Vault)
            </div>
            {(["kUSD", "kBTC"] as const).map((sym) => {
              const bal = walletBalances[sym];
              if (bal <= 0) return null;
              return (
                <div key={sym} className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-white">
                    {fmtScaled(bal, sym === "kUSD" ? 2 : 4)} <strong>{sym}</strong>
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onDeposit(sym, bal)}
                    className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#08080a] hover:bg-[#e4e4e7] disabled:opacity-50"
                  >
                    <ArrowDownToLine className="h-3 w-3" /> Deposit All
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {!isMainnet ? (
          <div className="mb-4">
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-white">
              <Droplets className="h-3.5 w-3.5" /> Testnet Faucet{" "}
              <code className="rounded bg-[#151519] px-2 py-0.5 text-[10px] text-[#d4d4d8]">r/kestrel/tokens</code>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleFaucetClick("kUSD")}
                className={`pro-btn-outline flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition ${
                  pendingFaucet === "kUSD"
                    ? "border-white/50 bg-white/10 text-white"
                    : "text-white disabled:opacity-50"
                }`}
              >
                {pendingFaucet === "kUSD" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {mode === "live" ? "Minting kUSD..." : "Crediting..."}
                  </>
                ) : (
                  "+10,000 kUSD"
                )}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleFaucetClick("kBTC")}
                className={`pro-btn-outline flex items-center justify-center gap-1.5 py-2 text-xs font-semibold transition ${
                  pendingFaucet === "kBTC"
                    ? "border-white/50 bg-white/10 text-white"
                    : "text-white disabled:opacity-50"
                }`}
              >
                {pendingFaucet === "kBTC" ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {mode === "live" ? "Minting kBTC..." : "Crediting..."}
                  </>
                ) : (
                  "+1.0 kBTC"
                )}
              </button>
            </div>
            {pendingFaucet && (
              <div className="mt-2 flex items-center gap-2 rounded-lg border border-white/15 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-[#d4d4d8]">
                <Loader2 className="h-3 w-3 shrink-0 animate-spin text-white" />
                <span>
                  {mode === "live"
                    ? `Confirm in Adena · Minting ${pendingFaucet} + Depositing to Escrow Vault...`
                    : `Crediting ${pendingFaucet} to Sandbox Vault...`}
                </span>
              </div>
            )}
            {mode === "live" && adenaConnected && nativeUgnot !== null && nativeUgnot <= 0 && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div>
                  Your Adena wallet has <strong className="text-white">0 GNOT</strong> on{" "}
                  <code className="text-amber-300">{chainId}</code>. An unfunded address triggers{" "}
                  <code className="text-amber-300">/std.InvalidPubKeyError</code>.{" "}
                  <a
                    href={ONYX_FAUCET_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                  >
                    Get free onyx-1 GNOT at faucet.gno.land <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            )}
            {mode === "live" && !(adenaConnected && nativeUgnot !== null && nativeUgnot <= 0) && (
              <p className="mt-2 text-[11px] text-[#787880]">
                Requires native GNOT on <code className="text-[#a1a1aa]">{chainId}</code> for gas &amp; storage deposit
                {" · "}
                <a
                  href={ONYX_FAUCET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#d4d4d8] underline decoration-white/25 underline-offset-2 hover:text-white"
                >
                  Get GNOT <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </p>
            )}
          </div>
        ) : (
          <div className="mb-4">
            {adenaConnected && nativeUgnot !== null && nativeUgnot <= 0 ? (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-relaxed text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div>
                  Your Adena wallet has <strong className="text-white">0 GNOT</strong> on{" "}
                  <code className="text-amber-300">gnoland-1</code>. Fund your wallet with native GNOT for gas &amp;
                  refundable storage deposit before depositing or placing orders.
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-[#787880]">
                Deposit native <strong className="text-[#d4d4d8]">GNOT</strong> or supported GRC20 assets from your
                Adena wallet into your non-custodial Kestrel escrow subaccount.
              </p>
            )}
          </div>
        )}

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
              onClick={() => handleVaultOp("deposit")}
              className="pro-btn-white flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {pendingOp === "deposit" ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Depositing...
                </>
              ) : (
                <>
                  <ArrowDownToLine className="h-3.5 w-3.5" /> Deposit
                </>
              )}
            </button>
            <button
              type="button"
              disabled={busy || amtScaled <= 0}
              onClick={() => handleVaultOp("withdraw")}
              className="pro-btn-outline flex items-center justify-center gap-1.5 py-2 text-xs font-semibold disabled:opacity-50"
            >
              {pendingOp === "withdraw" ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Withdrawing...
                </>
              ) : (
                <>
                  <ArrowUpFromLine className="h-3.5 w-3.5" /> Withdraw
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
