import { useEffect, useState } from "react";
import { Grid3x3, Landmark, Zap } from "lucide-react";
import {
  PRICE_SCALE,
  assetLabel,
  fmtScaled,
  type MarketInfo,
  type OrderSide,
  type OrderTIF,
  type UserState,
  type VolHookRegime,
} from "../lib/types";

interface OrderTicketProps {
  market: MarketInfo;
  userState: UserState;
  volRegime: VolHookRegime;
  selectedPrice: number | null;
  priceDecimals: number;
  busy: boolean;
  onOpenVault: () => void;
  onPlaceLimit: (side: OrderSide, priceScaled: number, qtyScaled: number, tif: OrderTIF) => Promise<void>;
  onPlaceMarket: (side: OrderSide, qtyScaled: number) => Promise<void>;
  onPlaceGrid: (lowerScaled: number, upperScaled: number, levels: number, qtyScaled: number) => Promise<void>;
}

type TicketTab = "limit" | "market" | "grid";

/**
 * Hyperliquid-style right order ticket + range slider + Account Equity & Deposit box.
 */
export function OrderTicket({
  market,
  userState,
  volRegime,
  selectedPrice,
  priceDecimals,
  busy,
  onOpenVault,
  onPlaceLimit,
  onPlaceMarket,
  onPlaceGrid,
}: OrderTicketProps) {
  const [tab, setTab] = useState<TicketTab>("limit");
  const [side, setSide] = useState<OrderSide>(0);
  const [tif, setTif] = useState<OrderTIF>(0);
  const [priceInput, setPriceInput] = useState("");
  const [qtyInput, setQtyInput] = useState("5");
  const [pctSlider, setPctSlider] = useState(0);

  const [gridLower, setGridLower] = useState("");
  const [gridUpper, setGridUpper] = useState("");
  const [gridLevels, setGridLevels] = useState("6");
  const [gridQty, setGridQty] = useState("2");

  useEffect(() => {
    const ref = selectedPrice || market.midPrice || market.lastPrice;
    if (ref > 0) {
      setPriceInput((ref / PRICE_SCALE).toFixed(priceDecimals));
      setGridLower(((ref * 0.94) / PRICE_SCALE).toFixed(priceDecimals));
      setGridUpper(((ref * 1.06) / PRICE_SCALE).toFixed(priceDecimals));
    }
    if (!selectedPrice) {
      setQtyInput(market.id === "kBTC-kUSD" ? "0.02" : "5");
      setGridQty(market.id === "kBTC-kUSD" ? "0.01" : "2");
      setPctSlider(0);
    }
  }, [market.id, selectedPrice, priceDecimals]);

  const baseAvail = userState.balances[market.baseAsset]?.available ?? 0;
  const baseLocked = userState.balances[market.baseAsset]?.locked ?? 0;
  const quoteAvail = userState.balances[market.quoteAsset]?.available ?? 0;
  const quoteLocked = userState.balances[market.quoteAsset]?.locked ?? 0;

  const parsedPrice = Math.round((parseFloat(priceInput) || 0) * PRICE_SCALE);
  const alignedPrice = market.tickSize > 0 ? Math.round(parsedPrice / market.tickSize) * market.tickSize : parsedPrice;
  const parsedQty = Math.round((parseFloat(qtyInput) || 0) * PRICE_SCALE);
  const estNotional = Math.floor((alignedPrice * parsedQty) / PRICE_SCALE);

  const applyPct = (pctInt: number) => {
    setPctSlider(pctInt);
    const pct = pctInt / 100;
    const px = alignedPrice || market.midPrice || market.lastPrice;
    if (side === 0) {
      if (px <= 0 || quoteAvail <= 0) return;
      const maxBase = ((quoteAvail * 0.995) / px) * pct;
      setQtyInput(maxBase.toFixed(market.id === "kBTC-kUSD" ? 4 : 2));
    } else {
      if (baseAvail <= 0) return;
      const amt = (baseAvail / PRICE_SCALE) * pct;
      setQtyInput(amt.toFixed(market.id === "kBTC-kUSD" ? 4 : 2));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (tab === "limit") {
      await onPlaceLimit(side, alignedPrice, parsedQty, tif);
    } else if (tab === "market") {
      await onPlaceMarket(side, parsedQty);
    } else {
      const lo = Math.round(((parseFloat(gridLower) || 0) * PRICE_SCALE) / market.tickSize) * market.tickSize;
      const hi = Math.round(((parseFloat(gridUpper) || 0) * PRICE_SCALE) / market.tickSize) * market.tickSize;
      const lvls = Math.min(20, Math.max(2, parseInt(gridLevels, 10) || 6));
      const q = Math.round((parseFloat(gridQty) || 0) * PRICE_SCALE);
      await onPlaceGrid(lo, hi, lvls, q);
    }
  };

  return (
    <div className="flex h-full flex-col justify-between bg-[#0b0e0d]">
      <form onSubmit={handleSubmit} className="flex flex-col p-3">
        {/* Top Mode Tabs (Hyperliquid style underlined tabs) */}
        <div className="mb-3 grid grid-cols-3 border-b border-white/[0.08] text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab("market")}
            className={`border-b-2 pb-2 transition ${
              tab === "market" ? "border-[#9fef00] text-[#f5f7f6]" : "border-transparent text-[#848b88] hover:text-[#f5f7f6]"
            }`}
          >
            Market
          </button>
          <button
            type="button"
            onClick={() => setTab("limit")}
            className={`border-b-2 pb-2 transition ${
              tab === "limit" ? "border-[#9fef00] text-[#f5f7f6]" : "border-transparent text-[#848b88] hover:text-[#f5f7f6]"
            }`}
          >
            Limit
          </button>
          <button
            type="button"
            onClick={() => setTab("grid")}
            className={`flex items-center justify-center gap-1 border-b-2 pb-2 transition ${
              tab === "grid" ? "border-[#9fef00] text-[#9fef00]" : "border-transparent text-[#848b88] hover:text-[#9fef00]"
            }`}
          >
            <Grid3x3 className="h-3 w-3" /> Grid
          </button>
        </div>

        {tab !== "grid" ? (
          <>
            {/* Buy / Sell Split Buttons */}
            <div className="mb-3 grid grid-cols-2 overflow-hidden rounded-md border border-white/[0.08] bg-[#111514] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSide(0)}
                className={`rounded py-1.5 transition ${
                  side === 0 ? "bg-[#22c55e] text-[#050606]" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                Buy / Long
              </button>
              <button
                type="button"
                onClick={() => setSide(1)}
                className={`rounded py-1.5 transition ${
                  side === 1 ? "bg-[#ef4444] text-white" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                Sell / Short
              </button>
            </div>

            {/* Available to Trade */}
            <div className="mb-2.5 flex items-center justify-between text-[11px]">
              <span className="text-[#6d7471]">Available to Trade</span>
              <span className="font-mono-num text-[#f5f7f6]">
                {side === 0
                  ? `${fmtScaled(quoteAvail, 2)} ${assetLabel(market.quoteAsset)}`
                  : `${fmtScaled(baseAvail, 4)} ${assetLabel(market.baseAsset)}`}
              </span>
            </div>

            {/* Limit Price */}
            {tab === "limit" && (
              <div className="mb-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] text-[#6d7471]">
                  <span>Price ({assetLabel(market.quoteAsset)})</span>
                  <button
                    type="button"
                    onClick={() => market.midPrice > 0 && setPriceInput((market.midPrice / PRICE_SCALE).toFixed(priceDecimals))}
                    className="font-mono-num text-[10px] font-medium text-[#9fef00] hover:underline"
                  >
                    Mid
                  </button>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    step="any"
                    value={priceInput}
                    onChange={(e) => setPriceInput(e.target.value)}
                    className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2.5 py-2 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                    required
                  />
                  <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] text-[#6d7471]">
                    {assetLabel(market.quoteAsset)}
                  </span>
                </div>
              </div>
            )}

            {/* Size Input */}
            <div className="mb-2">
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#6d7471]">
                <span>Size</span>
                <span className="font-mono-num text-[10px] text-[#848b88]">{assetLabel(market.baseAsset)}</span>
              </div>
              <div className="relative">
                <input
                  type="number"
                  step="any"
                  value={qtyInput}
                  onChange={(e) => {
                    setQtyInput(e.target.value);
                    setPctSlider(0);
                  }}
                  className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2.5 py-2 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                  required
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] text-[#6d7471]">
                  {assetLabel(market.baseAsset)}
                </span>
              </div>
            </div>

            {/* Hyperliquid-Style Range Slider + % Ticks */}
            <div className="mb-3">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={pctSlider}
                onChange={(e) => applyPct(Number(e.target.value))}
                aria-label="Order size percentage"
                className="h-1 w-full cursor-pointer appearance-none rounded-lg bg-[#1c201e] accent-[#9fef00]"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[10px] text-[#6d7471]">
                {[0, 25, 50, 75, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => applyPct(v)}
                    className={`transition hover:text-[#9fef00] ${pctSlider === v && v > 0 ? "text-[#9fef00]" : ""}`}
                  >
                    {v}%
                  </button>
                ))}
              </div>
            </div>

            {/* TIF Selector */}
            {tab === "limit" && (
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="text-[#6d7471]">TIF</span>
                <div className="flex gap-1">
                  {(
                    [
                      [0, "GTC"],
                      [1, "IOC"],
                      [2, "FOK"],
                      [3, "ALO"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      title={val === 3 ? "Add Liquidity Only (PostOnly)" : label}
                      onClick={() => setTif(val)}
                      className={`rounded px-2 py-0.5 font-mono-num text-[10px] transition ${
                        tif === val
                          ? "bg-[#9fef00]/15 font-semibold text-[#9fef00]"
                          : "bg-[#141716] text-[#848b88] hover:text-[#f5f7f6]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Submit Button */}
            <button
              type="submit"
              disabled={busy}
              className={`w-full rounded-md py-2.5 text-xs font-semibold tracking-wide transition active:scale-[0.98] disabled:opacity-50 ${
                side === 0
                  ? "bg-[#22c55e] text-[#050606] hover:brightness-110"
                  : "bg-[#ef4444] text-white hover:brightness-110"
              }`}
            >
              {busy
                ? "Submitting..."
                : `Place ${tab === "market" ? "Market" : "Limit"} ${side === 0 ? "Buy" : "Sell"}`}
            </button>

            {/* Order Metrics Summary */}
            <div className="mt-3 space-y-1.5 border-t border-white/[0.06] pt-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[#6d7471]">Order Value</span>
                <span className="font-mono-num text-[#f5f7f6]">
                  {fmtScaled(estNotional, 2)} {assetLabel(market.quoteAsset)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6d7471]">VolGuard Fees</span>
                <span className="font-mono-num text-[#9fef00]">
                  {volRegime.takerFeeBps} / {volRegime.makerFeeBps} bps
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#6d7471]">Circuit Band</span>
                <span className="font-mono-num text-[#848b88]">±{volRegime.circuitBreakerBps / 100}%</span>
              </div>
            </div>
          </>
        ) : (
          /* Atomic 1-TX Grid */
          <>
            <div className="mb-3 rounded-md border border-[#9fef00]/25 bg-[#9fef00]/8 p-2.5 text-[11px] text-[#d5dad7]">
              <div className="flex items-center gap-1.5 font-semibold text-[#9fef00]">
                <Zap className="h-3.5 w-3.5" /> Atomic 1-TX Grid MM
              </div>
              <p className="mt-1 text-[#848b88]">
                Places symmetric PostOnly bids & asks around mid price in one Gno transaction to earn{" "}
                <strong className="text-[#22c55e]">{volRegime.makerFeeBps} bps</strong> maker rebates.
              </p>
            </div>

            <div className="mb-2 grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1 block text-[10px] text-[#6d7471]">Lower Price</span>
                <input
                  type="number"
                  step="any"
                  value={gridLower}
                  onChange={(e) => setGridLower(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                  required
                />
              </label>
              <label>
                <span className="mb-1 block text-[10px] text-[#6d7471]">Upper Price</span>
                <input
                  type="number"
                  step="any"
                  value={gridUpper}
                  onChange={(e) => setGridUpper(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                  required
                />
              </label>
            </div>

            <div className="mb-3 grid grid-cols-2 gap-2">
              <label>
                <span className="mb-1 block text-[10px] text-[#6d7471]">Levels (2–20)</span>
                <input
                  type="number"
                  min={2}
                  max={20}
                  value={gridLevels}
                  onChange={(e) => setGridLevels(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                  required
                />
              </label>
              <label>
                <span className="mb-1 block text-[10px] text-[#6d7471]">Qty / Level</span>
                <input
                  type="number"
                  step="any"
                  value={gridQty}
                  onChange={(e) => setGridQty(e.target.value)}
                  className="font-mono-num w-full rounded-md border border-white/[0.09] bg-[#070908] px-2 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                  required
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full rounded-md bg-[#9fef00] py-2.5 text-xs font-semibold text-[#050606] transition hover:bg-[#b2ff1f] disabled:opacity-50"
            >
              {busy ? "Deploying..." : `Deploy ${gridLevels}-Level Grid`}
            </button>
          </>
        )}
      </form>

      {/* Hyperliquid-Style Bottom Account Equity & Deposit Box */}
      <div className="border-t border-white/[0.08] bg-[#080a09] p-3 text-[11px]">
        <div className="mb-2 flex items-center justify-between">
          <span className="font-semibold text-[#f5f7f6]">Vault Equity</span>
          <span className="font-mono-num text-[10px] text-[#22c55e]">Solvency OK</span>
        </div>
        <div className="space-y-1 font-mono-num">
          <div className="flex justify-between text-[#848b88]">
            <span>{assetLabel(market.quoteAsset)} Free / Locked</span>
            <span className="text-[#f5f7f6]">
              {fmtScaled(quoteAvail, 2)} / {fmtScaled(quoteLocked, 2)}
            </span>
          </div>
          <div className="flex justify-between text-[#848b88]">
            <span>{assetLabel(market.baseAsset)} Free / Locked</span>
            <span className="text-[#f5f7f6]">
              {fmtScaled(baseAvail, 3)} / {fmtScaled(baseLocked, 3)}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenVault}
          className="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md border border-white/[0.1] bg-[#141716] py-1.5 text-xs font-medium text-[#f5f7f6] transition hover:border-[#9fef00]/50 hover:text-[#9fef00]"
        >
          <Landmark className="h-3.5 w-3.5 text-[#9fef00]" /> Deposit / Withdraw / Faucet
        </button>
      </div>
    </div>
  );
}
