import { useEffect, useState } from "react";
import { Grid3x3, Zap } from "lucide-react";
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
  onPlaceLimit: (side: OrderSide, priceScaled: number, qtyScaled: number, tif: OrderTIF) => Promise<void>;
  onPlaceMarket: (side: OrderSide, qtyScaled: number) => Promise<void>;
  onPlaceGrid: (lowerScaled: number, upperScaled: number, levels: number, qtyScaled: number) => Promise<void>;
}

type TicketTab = "limit" | "market" | "grid";

export function OrderTicket({
  market,
  userState,
  volRegime,
  selectedPrice,
  priceDecimals,
  busy,
  onPlaceLimit,
  onPlaceMarket,
  onPlaceGrid,
}: OrderTicketProps) {
  const [tab, setTab] = useState<TicketTab>("limit");
  const [side, setSide] = useState<OrderSide>(0);
  const [tif, setTif] = useState<OrderTIF>(0);
  const [priceInput, setPriceInput] = useState("");
  const [qtyInput, setQtyInput] = useState("5");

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
    }
  }, [market.id, selectedPrice, priceDecimals]);

  const baseAvail = userState.balances[market.baseAsset]?.available ?? 0;
  const quoteAvail = userState.balances[market.quoteAsset]?.available ?? 0;

  const parsedPrice = Math.round((parseFloat(priceInput) || 0) * PRICE_SCALE);
  const alignedPrice = market.tickSize > 0 ? Math.round(parsedPrice / market.tickSize) * market.tickSize : parsedPrice;
  const parsedQty = Math.round((parseFloat(qtyInput) || 0) * PRICE_SCALE);
  const estNotional = Math.floor((alignedPrice * parsedQty) / PRICE_SCALE);

  const applyPct = (pct: number) => {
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
    <form onSubmit={handleSubmit} className="pro-card flex h-full flex-col p-3.5">
      {/* Mode Selector */}
      <div className="mb-3 grid grid-cols-3 gap-1 rounded-full border border-white/[0.08] bg-[#141716] p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("limit")}
          className={`rounded-full py-1.5 transition ${
            tab === "limit" ? "bg-[#222725] text-[#f5f7f6]" : "text-[#848b88] hover:text-[#f5f7f6]"
          }`}
        >
          Limit
        </button>
        <button
          type="button"
          onClick={() => setTab("market")}
          className={`rounded-full py-1.5 transition ${
            tab === "market" ? "bg-[#222725] text-[#f5f7f6]" : "text-[#848b88] hover:text-[#f5f7f6]"
          }`}
        >
          Market
        </button>
        <button
          type="button"
          onClick={() => setTab("grid")}
          className={`flex items-center justify-center gap-1 rounded-full py-1.5 transition ${
            tab === "grid" ? "bg-[#9fef00] font-semibold text-[#090b0a]" : "text-[#9fef00] hover:bg-[#9fef00]/10"
          }`}
        >
          <Grid3x3 className="h-3.5 w-3.5" /> 1 TX Grid
        </button>
      </div>

      {tab !== "grid" ? (
        <>
          {/* Buy / Sell Toggle */}
          <div className="mb-3 grid grid-cols-2 gap-1.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSide(0)}
              className={`rounded-lg border py-2 transition ${
                side === 0
                  ? "border-[#22c55e]/60 bg-[#22c55e]/18 text-[#22c55e]"
                  : "border-white/[0.08] bg-[#141716] text-[#848b88] hover:text-[#f5f7f6]"
              }`}
            >
              Buy {assetLabel(market.baseAsset)}
            </button>
            <button
              type="button"
              onClick={() => setSide(1)}
              className={`rounded-lg border py-2 transition ${
                side === 1
                  ? "border-[#ef4444]/60 bg-[#ef4444]/18 text-[#ef4444]"
                  : "border-white/[0.08] bg-[#141716] text-[#848b88] hover:text-[#f5f7f6]"
              }`}
            >
              Sell {assetLabel(market.baseAsset)}
            </button>
          </div>

          <div className="mb-2 flex justify-between text-[11px] text-[#848b88]">
            <span>Available</span>
            <span className="font-mono-num text-[#f5f7f6]">
              {side === 0
                ? `${fmtScaled(quoteAvail, 2)} ${assetLabel(market.quoteAsset)}`
                : `${fmtScaled(baseAvail, 4)} ${assetLabel(market.baseAsset)}`}
            </span>
          </div>

          {tab === "limit" && (
            <div className="mb-2.5">
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#848b88]">
                <span>Price ({assetLabel(market.quoteAsset)})</span>
                <div className="flex gap-1 font-mono-num text-[10px]">
                  <button
                    type="button"
                    onClick={() => market.bestBid > 0 && setPriceInput((market.bestBid / PRICE_SCALE).toFixed(priceDecimals))}
                    className="rounded bg-[#141716] px-1.5 py-0.5 text-[#22c55e] hover:bg-[#1e2421]"
                  >
                    Bid
                  </button>
                  <button
                    type="button"
                    onClick={() => market.midPrice > 0 && setPriceInput((market.midPrice / PRICE_SCALE).toFixed(priceDecimals))}
                    className="rounded bg-[#141716] px-1.5 py-0.5 text-[#9fef00] hover:bg-[#1e2421]"
                  >
                    Mid
                  </button>
                  <button
                    type="button"
                    onClick={() => market.bestAsk > 0 && setPriceInput((market.bestAsk / PRICE_SCALE).toFixed(priceDecimals))}
                    className="rounded bg-[#141716] px-1.5 py-0.5 text-[#ef4444] hover:bg-[#1e2421]"
                  >
                    Ask
                  </button>
                </div>
              </div>
              <input
                type="number"
                step="any"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-3 py-2 text-sm text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                required
              />
            </div>
          )}

          <div className="mb-2.5">
            <span className="mb-1 block text-[11px] text-[#848b88]">Size ({assetLabel(market.baseAsset)})</span>
            <input
              type="number"
              step="any"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-3 py-2 text-sm text-[#f5f7f6] outline-none focus:border-[#9fef00]"
              required
            />
            {/* Quick % Sizing Chips */}
            <div className="mt-1.5 grid grid-cols-4 gap-1 font-mono-num text-[10px]">
              {[0.25, 0.5, 0.75, 1].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => applyPct(p)}
                  className="rounded border border-white/[0.07] bg-[#141716] py-1 text-[#848b88] transition hover:border-[#9fef00]/50 hover:text-[#9fef00]"
                >
                  {p * 100}%
                </button>
              ))}
            </div>
          </div>

          {tab === "limit" && (
            <div className="mb-3">
              <span className="mb-1 block text-[11px] text-[#848b88]">Time in Force</span>
              <div className="grid grid-cols-4 gap-1 text-[10px]">
                {(
                  [
                    [0, "GTC"],
                    [1, "IOC"],
                    [2, "FOK"],
                    [3, "PostOnly"],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTif(val)}
                    className={`rounded-md border py-1 font-medium transition ${
                      tif === val
                        ? "border-[#9fef00]/60 bg-[#9fef00]/15 text-[#9fef00]"
                        : "border-white/[0.08] bg-[#141716] text-[#848b88] hover:text-[#f5f7f6]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Order Summary */}
          <div className="mb-3 space-y-1 rounded-lg border border-white/[0.07] bg-[#080a09] p-2.5 text-[11px]">
            <div className="flex justify-between text-[#848b88]">
              <span>Est. Order Value</span>
              <span className="font-mono-num text-[#f5f7f6]">
                {fmtScaled(estNotional, 2)} {assetLabel(market.quoteAsset)}
              </span>
            </div>
            <div className="flex justify-between text-[#848b88]">
              <span>VolGuard Taker / Maker</span>
              <span className="font-mono-num text-[#9fef00]">
                {volRegime.takerFeeBps} bps / {volRegime.makerFeeBps} bps
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`mt-auto w-full rounded-full py-2.5 text-xs font-semibold tracking-wider uppercase transition active:scale-[0.98] disabled:opacity-50 ${
              side === 0
                ? "bg-[#22c55e] text-[#050606] hover:brightness-110"
                : "bg-[#ef4444] text-white hover:brightness-110"
            }`}
          >
            {busy
              ? "Broadcasting..."
              : `${tab === "market" ? "Market" : "Limit"} ${side === 0 ? "Buy" : "Sell"} ${assetLabel(market.baseAsset)}`}
          </button>
        </>
      ) : (
        /* Atomic 1-TX Grid */
        <>
          <div className="mb-3 rounded-lg border border-[#9fef00]/30 bg-[#9fef00]/10 p-2.5 text-[11px] text-[#d5dad7]">
            <div className="flex items-center gap-1.5 font-semibold text-[#9fef00]">
              <Zap className="h-3.5 w-3.5" /> Atomic Grid Market Making
            </div>
            <p className="mt-1 text-[#848b88]">
              Deploys symmetric PostOnly bids below mid and asks above mid in one Gno transaction to earn{" "}
              <strong className="text-[#9fef00]">{volRegime.makerFeeBps} bps</strong> maker rebates.
            </p>
          </div>

          <div className="mb-2.5 grid grid-cols-2 gap-2">
            <label>
              <span className="mb-1 block text-[11px] text-[#848b88]">Lower Price</span>
              <input
                type="number"
                step="any"
                value={gridLower}
                onChange={(e) => setGridLower(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-2.5 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                required
              />
            </label>
            <label>
              <span className="mb-1 block text-[11px] text-[#848b88]">Upper Price</span>
              <input
                type="number"
                step="any"
                value={gridUpper}
                onChange={(e) => setGridUpper(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-2.5 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                required
              />
            </label>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-2">
            <label>
              <span className="mb-1 block text-[11px] text-[#848b88]">Levels (2–20)</span>
              <input
                type="number"
                min={2}
                max={20}
                value={gridLevels}
                onChange={(e) => setGridLevels(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-2.5 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                required
              />
            </label>
            <label>
              <span className="mb-1 block text-[11px] text-[#848b88]">Qty / Level</span>
              <input
                type="number"
                step="any"
                value={gridQty}
                onChange={(e) => setGridQty(e.target.value)}
                className="font-mono-num w-full rounded-lg border border-white/10 bg-[#080a09] px-2.5 py-1.5 text-xs text-[#f5f7f6] outline-none focus:border-[#9fef00]"
                required
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="pro-btn-lime mt-auto w-full py-2.5 text-xs tracking-wider uppercase disabled:opacity-50"
          >
            {busy ? "Deploying Grid..." : `Deploy ${gridLevels} Level Grid`}
          </button>
        </>
      )}
    </form>
  );
}
