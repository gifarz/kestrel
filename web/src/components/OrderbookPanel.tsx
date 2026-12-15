import { memo, useMemo, useState } from "react";
import { PRICE_SCALE, assetLabel, fmtScaled, type BookLevel, type MarketInfo, type OrderbookData, type TradeFill } from "../lib/types";

interface OrderbookPanelProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  trades: TradeFill[];
  priceDecimals: number;
  onSelectPrice: (priceScaled: number) => void;
}

const GROUP_MULTS = [1, 5, 10, 50] as const;

function aggregateLevels(levels: BookLevel[], step: number, side: "bid" | "ask"): BookLevel[] {
  if (step <= 1) return levels;
  const map = new Map<number, BookLevel>();
  for (const lvl of levels) {
    const bucket = side === "bid" ? Math.floor(lvl.price / step) * step : Math.ceil(lvl.price / step) * step;
    const prev = map.get(bucket);
    if (prev) {
      prev.qty += lvl.qty;
      prev.orders += lvl.orders;
    } else {
      map.set(bucket, { price: bucket, qty: lvl.qty, orders: lvl.orders });
    }
  }
  const out = Array.from(map.values());
  return side === "bid" ? out.sort((a, b) => b.price - a.price) : out.sort((a, b) => a.price - b.price);
}

/**
 * Institutional middle column: Order Book / Trades tabbed panel
 * with Tick Grouping selector, Bid/Ask Liquidity Imbalance bar, and cumulative depth bars.
 */
export const OrderbookPanel = memo(function OrderbookPanel({
  market,
  orderbook,
  trades,
  priceDecimals,
  onSelectPrice,
}: OrderbookPanelProps) {
  const [tab, setTab] = useState<"book" | "trades">("book");
  const [groupMult, setGroupMult] = useState<number>(1);

  const tickStep = Math.max(1, (market.tickSize || 1_000) * groupMult);

  const { asksDisplay, bidsDisplay, maxCum, bidPct, askPct } = useMemo(() => {
    const groupedAsks = aggregateLevels(orderbook.asks, tickStep, "ask").slice(0, 10);
    let aCum = 0;
    const asksWithCum = groupedAsks.map((l) => {
      aCum += l.qty;
      return { ...l, cum: aCum };
    });

    const groupedBids = aggregateLevels(orderbook.bids, tickStep, "bid").slice(0, 10);
    let bCum = 0;
    const bidsWithCum = groupedBids.map((l) => {
      bCum += l.qty;
      return { ...l, cum: bCum };
    });

    const totalVol = aCum + bCum;
    const bPct = totalVol > 0 ? Math.round((bCum / totalVol) * 100) : 50;
    return {
      asksDisplay: [...asksWithCum].reverse(),
      bidsDisplay: bidsWithCum,
      maxCum: Math.max(aCum, bCum, 1),
      bidPct: bPct,
      askPct: 100 - bPct,
    };
  }, [orderbook.asks, orderbook.bids, tickStep]);

  const spreadAbs = orderbook.bestAsk > 0 && orderbook.bestBid > 0 ? orderbook.bestAsk - orderbook.bestBid : 0;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0b0d]">
      {/* Order Book / Trades Tab Header */}
      <div className="grid shrink-0 grid-cols-2 border-b border-white/[0.08] text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("book")}
          className={`border-b-2 py-2.5 transition ${
            tab === "book" ? "border-white text-white" : "border-transparent text-[#787880] hover:text-white"
          }`}
        >
          Order Book
        </button>
        <button
          type="button"
          onClick={() => setTab("trades")}
          className={`border-b-2 py-2.5 transition ${
            tab === "trades" ? "border-white text-white" : "border-transparent text-[#787880] hover:text-white"
          }`}
        >
          Trades
        </button>
      </div>

      {tab === "book" ? (
        <div className="flex min-h-0 flex-1 flex-col p-2.5">
          {/* Tick Grouping & Liquidity Imbalance Header */}
          <div className="mb-2 flex shrink-0 items-center justify-between gap-2">
            <div className="flex flex-1 items-center gap-1.5">
              <span className="font-mono-num text-[9.5px] text-[#22c55e]">{bidPct}%</span>
              <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-[#1a1a20]">
                <div className="h-full bg-[#22c55e] transition-all duration-300" style={{ width: `${bidPct}%` }} />
                <div className="h-full bg-[#ef4444] transition-all duration-300" style={{ width: `${askPct}%` }} />
              </div>
              <span className="font-mono-num text-[9.5px] text-[#ef4444]">{askPct}%</span>
            </div>

            <select
              aria-label="Order book tick grouping"
              value={groupMult}
              onChange={(e) => setGroupMult(Number(e.target.value))}
              className="font-mono-num rounded border border-white/[0.1] bg-[#131317] px-1.5 py-0.5 text-[10px] text-[#d4d4d8] outline-none hover:border-white/30"
            >
              {GROUP_MULTS.map((m) => (
                <option key={m} value={m}>
                  {((market.tickSize || 1_000) * m / PRICE_SCALE).toFixed(priceDecimals)}
                </option>
              ))}
            </select>
          </div>

          <div className="grid shrink-0 grid-cols-3 pb-1.5 text-[10px] font-medium text-[#71717a]">
            <span>Price ({assetLabel(market.quoteAsset)})</span>
            <span className="text-right">Size ({assetLabel(market.baseAsset)})</span>
            <span className="text-right">Total</span>
          </div>

          {/* Asks */}
          <div className="flex min-h-0 flex-1 flex-col justify-end space-y-[2px] overflow-y-auto">
            {asksDisplay.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-[#64646c]">No resting asks</div>
            ) : (
              asksDisplay.map((lvl) => {
                const pct = Math.min(82, Math.round((lvl.cum / maxCum) * 82));
                return (
                  <button
                    key={lvl.price}
                    type="button"
                    onClick={() => onSelectPrice(lvl.price)}
                    title="Click to populate limit price"
                    className="relative grid w-full grid-cols-3 items-center rounded-sm px-1.5 py-[3px] text-left text-[11px] transition hover:bg-white/[0.06]"
                  >
                    <span
                      className="pointer-events-none absolute inset-y-0 right-0 bg-[#ef4444]/16 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="font-mono-num relative text-[#ef4444]">
                      {fmtScaled(lvl.price, priceDecimals)}
                    </span>
                    <span className="font-mono-num relative text-right text-[#e4e4e7]">{fmtScaled(lvl.qty, 3)}</span>
                    <span className="font-mono-num relative text-right text-[#8e8e96]">{fmtScaled(lvl.cum, 2)}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Center Spread Strip */}
          <div className="my-2 flex shrink-0 items-center justify-between rounded border border-white/[0.08] bg-[#131317] px-2.5 py-1.5 font-mono-num text-[11px]">
            <span className="text-[#8e8e96]">Spread</span>
            <span className="font-semibold text-white">{fmtScaled(spreadAbs, priceDecimals)}</span>
            <span className="text-[#d4d4d8]">{(orderbook.spreadBps / 100).toFixed(2)}%</span>
          </div>

          {/* Bids */}
          <div className="min-h-0 flex-1 space-y-[2px] overflow-y-auto">
            {bidsDisplay.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-[#64646c]">No resting bids</div>
            ) : (
              bidsDisplay.map((lvl) => {
                const pct = Math.min(82, Math.round((lvl.cum / maxCum) * 82));
                return (
                  <button
                    key={lvl.price}
                    type="button"
                    onClick={() => onSelectPrice(lvl.price)}
                    title="Click to populate limit price"
                    className="relative grid w-full grid-cols-3 items-center rounded-sm px-1.5 py-[3px] text-left text-[11px] transition hover:bg-white/[0.06]"
                  >
                    <span
                      className="pointer-events-none absolute inset-y-0 right-0 bg-[#22c55e]/16 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="font-mono-num relative text-[#22c55e]">
                      {fmtScaled(lvl.price, priceDecimals)}
                    </span>
                    <span className="font-mono-num relative text-right text-[#e4e4e7]">{fmtScaled(lvl.qty, 3)}</span>
                    <span className="font-mono-num relative text-right text-[#8e8e96]">{fmtScaled(lvl.cum, 2)}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Live Trades Tape */
        <div className="flex min-h-0 flex-1 flex-col p-2.5">
          <div className="grid shrink-0 grid-cols-3 pb-1.5 text-[10px] font-medium text-[#71717a]">
            <span>Price ({assetLabel(market.quoteAsset)})</span>
            <span className="text-right">Size</span>
            <span className="text-right">Block</span>
          </div>
          <div className="min-h-0 flex-1 space-y-[2px] overflow-y-auto">
            {trades.length === 0 ? (
              <div className="py-8 text-center text-[11px] text-[#64646c]">No fills yet</div>
            ) : (
              trades.map((tr) => (
                <div
                  key={tr.tradeId}
                  className="grid grid-cols-3 items-center rounded-sm px-1.5 py-[3px] font-mono-num text-[11px] hover:bg-white/[0.04]"
                >
                  <span className={tr.takerSide === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                    {fmtScaled(tr.price, priceDecimals)}
                  </span>
                  <span className="text-right text-[#e4e4e7]">{fmtScaled(tr.baseQty, 3)}</span>
                  <span className="text-right text-[#71717a]">#{tr.height}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
});
