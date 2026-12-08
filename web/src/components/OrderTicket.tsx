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
    <form onSubmit={handleSubmit} className="zap-card flex h-full flex-col p-4">
      {/* Mode Pill Tabs */}
      <div className="mb-3.5 grid grid-cols-3 gap-1 rounded-full border border-white/10 bg-[#16121d] p-1 text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("limit")}
          className={`rounded-full py-1.5 transition duration-200 ${
            tab === "limit" ? "bg-[#251a38] text-[#f7f7f8] shadow-sm" : "text-[#8b8988] hover:text-[#f7f7f8]"
          }`}
        >
          Limit
        </button>
        <button
          type="button"
          onClick={() => setTab("market")}
          className={`rounded-full py-1.5 transition duration-200 ${
            tab === "market" ? "bg-[#251a38] text-[#f7f7f8] shadow-sm" : "text-[#8b8988] hover:text-[#f7f7f8]"
          }`}
        >
          Market
        </button>
        <button
          type="button"
          onClick={() => setTab("grid")}
          className={`flex items-center justify-center gap-1 rounded-full py-1.5 transition duration-200 ${
            tab === "grid"
              ? "bg-gradient-to-r from-[#a020ff] to-[#7a1cf8] text-white shadow-[0_0_16px_rgba(147,18,255,0.5)]"
              : "text-[#c06bff] hover:text-white"
          }`}
        >
          <Grid3x3 className="h-3.5 w-3.5" /> Grid
        </button>
      </div>

      {tab !== "grid" ? (
        <>
          {/* Buy / Sell Toggle */}
          <div className="mb-3.5 grid grid-cols-2 gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setSide(0)}
              className={`rounded-full border py-2 transition duration-200 ${
                side === 0
                  ? "border-[#45b558]/70 bg-[#45b558]/20 text-[#45b558] shadow-[0_0_18px_-6px_rgba(69,181,88,0.65)]"
                  : "border-white/10 bg-[#16121d] text-[#8b8988] hover:text-[#f7f7f8]"
              }`}
            >
              Buy {assetLabel(market.baseAsset)}
            </button>
            <button
              type="button"
              onClick={() => setSide(1)}
              className={`rounded-full border py-2 transition duration-200 ${
                side === 1
                  ? "border-[#f03b2a]/70 bg-[#f03b2a]/20 text-[#f03b2a] shadow-[0_0_18px_-6px_rgba(240,59,42,0.65)]"
                  : "border-white/10 bg-[#16121d] text-[#8b8988] hover:text-[#f7f7f8]"
              }`}
            >
              Sell {assetLabel(market.baseAsset)}
            </button>
          </div>

          <div className="mb-2.5 flex justify-between text-xs text-[#8b8988]">
            <span>Vault Available</span>
            <span className="font-mono-num text-[#f7f7f8]">
              {side === 0
                ? `${fmtScaled(quoteAvail, 2)} ${assetLabel(market.quoteAsset)}`
                : `${fmtScaled(baseAvail, 4)} ${assetLabel(market.baseAsset)}`}
            </span>
          </div>

          {tab === "limit" && (
            <label className="mb-3 block">
              <span className="mb-1 block text-xs text-[#8b8988]">
                Limit Price ({assetLabel(market.quoteAsset)})
              </span>
              <input
                type="number"
                step="any"
                value={priceInput}
                onChange={(e) => setPriceInput(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-sm text-[#f7f7f8] outline-none transition focus:border-[#9312ff] focus:shadow-[0_0_0_3px_rgba(147,18,255,0.2)]"
                required
              />
            </label>
          )}

          <label className="mb-3 block">
            <span className="mb-1 block text-xs text-[#8b8988]">
              Size ({assetLabel(market.baseAsset)})
            </span>
            <input
              type="number"
              step="any"
              value={qtyInput}
              onChange={(e) => setQtyInput(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-sm text-[#f7f7f8] outline-none transition focus:border-[#9312ff] focus:shadow-[0_0_0_3px_rgba(147,18,255,0.2)]"
              required
            />
          </label>

          {tab === "limit" && (
            <div className="mb-3.5">
              <span className="mb-1.5 block text-xs text-[#8b8988]">Time in Force</span>
              <div className="grid grid-cols-4 gap-1.5 text-[11px]">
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
                    className={`rounded-full border py-1 font-medium transition duration-200 ${
                      tif === val
                        ? "border-[#9312ff]/70 bg-[#9312ff]/20 text-[#e0b8ff]"
                        : "border-white/10 bg-[#16121d] text-[#8b8988] hover:text-[#f7f7f8]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Summary */}
          <div className="mb-4 space-y-1.5 rounded-xl border border-[#9312ff]/18 bg-black/55 p-3 text-xs">
            <div className="flex justify-between text-[#8b8988]">
              <span>Estimated Value</span>
              <span className="font-mono-num text-[#f7f7f8]">
                {fmtScaled(estNotional, 2)} {assetLabel(market.quoteAsset)}
              </span>
            </div>
            <div className="flex justify-between text-[#8b8988]">
              <span>VolGuard Taker / Maker</span>
              <span className="font-mono-num text-[#45b558]">
                {volRegime.takerFeeBps} bps / {volRegime.makerFeeBps} bps
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className={`mt-auto w-full rounded-full py-2.5 text-sm font-semibold text-white transition duration-200 active:scale-[0.98] disabled:opacity-50 ${
              side === 0
                ? "bg-[#45b558] shadow-[0_0_24px_-4px_rgba(69,181,88,0.65)] hover:brightness-110"
                : "bg-[#f03b2a] shadow-[0_0_24px_-4px_rgba(240,59,42,0.65)] hover:brightness-110"
            }`}
          >
            {busy
              ? "Broadcasting..."
              : `${tab === "market" ? "Market" : "Limit"} ${side === 0 ? "Buy" : "Sell"} ${assetLabel(market.baseAsset)}`}
          </button>
        </>
      ) : (
        /* Single-TX Grid Market Maker */
        <>
          <div className="mb-3.5 rounded-xl border border-[#9312ff]/35 bg-[#9312ff]/12 p-3 text-xs text-[#e6ccff]">
            <div className="flex items-center gap-1.5 font-semibold text-[#d896ff]">
              <Zap className="h-3.5 w-3.5" /> Atomic Grid Market Making
            </div>
            <p className="mt-1 leading-relaxed text-[#c9b7db]">
              Deploys symmetric PostOnly bids below mid and asks above mid in one Gno transaction to earn{" "}
              <strong className="text-[#45b558]">{volRegime.makerFeeBps} bps</strong> maker rebates.
            </p>
          </div>

          <div className="mb-3 grid grid-cols-2 gap-2.5">
            <label>
              <span className="mb-1 block text-xs text-[#8b8988]">Lower Price</span>
              <input
                type="number"
                step="any"
                value={gridLower}
                onChange={(e) => setGridLower(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
                required
              />
            </label>
            <label>
              <span className="mb-1 block text-xs text-[#8b8988]">Upper Price</span>
              <input
                type="number"
                step="any"
                value={gridUpper}
                onChange={(e) => setGridUpper(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
                required
              />
            </label>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-2.5">
            <label>
              <span className="mb-1 block text-xs text-[#8b8988]">Levels (2 to 20)</span>
              <input
                type="number"
                min={2}
                max={20}
                value={gridLevels}
                onChange={(e) => setGridLevels(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
                required
              />
            </label>
            <label>
              <span className="mb-1 block text-xs text-[#8b8988]">
                Qty / Level ({assetLabel(market.baseAsset)})
              </span>
              <input
                type="number"
                step="any"
                value={gridQty}
                onChange={(e) => setGridQty(e.target.value)}
                className="font-mono-num w-full rounded-xl border border-white/10 bg-black/70 px-3 py-2 text-xs text-[#f7f7f8] outline-none focus:border-[#9312ff]"
                required
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="zap-btn-primary mt-auto w-full py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {busy ? "Deploying Grid..." : `Deploy ${gridLevels} Level Grid`}
          </button>
        </>
      )}
    </form>
  );
}
