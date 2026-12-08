import { useState } from "react";
import { assetLabel, fmtScaled, type MarketInfo, type OrderbookData, type TradeFill } from "../lib/types";

interface OrderbookPanelProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  trades: TradeFill[];
  priceDecimals: number;
  onSelectPrice: (priceScaled: number) => void;
}

/**
 * Hyperliquid-style middle column: Order Book / Trades tabbed panel
 * with right-aligned cumulative depth bars and tight institutional row density.
 */
export function OrderbookPanel({ market, orderbook, trades, priceDecimals, onSelectPrice }: OrderbookPanelProps) {
  const [tab, setTab] = useState<"book" | "trades">("book");

  const asksAsc = orderbook.asks.slice(0, 10);
  let askCum = 0;
  const asksWithCum = asksAsc.map((l) => {
    askCum += l.qty;
    return { ...l, cum: askCum };
  });
  const asksDisplay = [...asksWithCum].reverse();

  let bidCum = 0;
  const bidsDisplay = orderbook.bids.slice(0, 10).map((l) => {
    bidCum += l.qty;
    return { ...l, cum: bidCum };
  });

  const maxCum = Math.max(askCum, bidCum, 1);
  const spreadAbs = orderbook.bestAsk > 0 && orderbook.bestBid > 0 ? orderbook.bestAsk - orderbook.bestBid : 0;

  return (
    <div className="flex h-full flex-col bg-[#0b0b0b]">
      {/* Hyperliquid Order Book / Trades Tab Header */}
      <div className="grid grid-cols-2 border-b border-white/[0.08] text-xs font-medium">
        <button
          type="button"
          onClick={() => setTab("book")}
          className={`border-b-2 py-2.5 transition ${
            tab === "book" ? "border-[#ffffff] text-[#f5f7f6]" : "border-transparent text-[#848b88] hover:text-[#f5f7f6]"
          }`}
        >
          Order Book
        </button>
        <button
          type="button"
          onClick={() => setTab("trades")}
          className={`border-b-2 py-2.5 transition ${
            tab === "trades" ? "border-[#ffffff] text-[#f5f7f6]" : "border-transparent text-[#848b88] hover:text-[#f5f7f6]"
          }`}
        >
          Trades
        </button>
      </div>

      {tab === "book" ? (
        <div className="flex flex-1 flex-col p-2.5">
          <div className="grid grid-cols-3 pb-1.5 text-[10px] font-medium text-[#6d7471]">
            <span>Price ({assetLabel(market.quoteAsset)})</span>
            <span className="text-right">Size ({assetLabel(market.baseAsset)})</span>
            <span className="text-right">Total</span>
          </div>

          {/* Asks */}
          <div className="space-y-[2px]">
            {asksDisplay.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-[#5d6360]">No resting asks</div>
            ) : (
              asksDisplay.map((lvl) => {
                const pct = Math.min(78, Math.round((lvl.cum / maxCum) * 78));
                return (
                  <button
                    key={lvl.price}
                    type="button"
                    onClick={() => onSelectPrice(lvl.price)}
                    className="relative grid w-full grid-cols-3 items-center px-1 py-[3px] text-left text-[11px] transition hover:bg-white/[0.05]"
                  >
                    <span
                      className="pointer-events-none absolute inset-y-0 right-0 bg-[#ef4444]/16 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="font-mono-num relative text-[#ef4444]">
                      {fmtScaled(lvl.price, priceDecimals)}
                    </span>
                    <span className="font-mono-num relative text-right text-[#e5e9e7]">{fmtScaled(lvl.qty, 3)}</span>
                    <span className="font-mono-num relative text-right text-[#848b88]">{fmtScaled(lvl.cum, 2)}</span>
                  </button>
                );
              })
            )}
          </div>

          {/* Hyperliquid Center Spread Bar */}
          <div className="my-2 flex items-center justify-between border-y border-white/[0.07] bg-[#111514] px-2 py-1.5 font-mono-num text-[11px]">
            <span className="text-[#848b88]">Spread</span>
            <span className="font-semibold text-[#f5f7f6]">{fmtScaled(spreadAbs, priceDecimals)}</span>
            <span className="text-[#ffffff]">{(orderbook.spreadBps / 100).toFixed(2)}%</span>
          </div>

          {/* Bids */}
          <div className="space-y-[2px]">
            {bidsDisplay.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-[#5d6360]">No resting bids</div>
            ) : (
              bidsDisplay.map((lvl) => {
                const pct = Math.min(78, Math.round((lvl.cum / maxCum) * 78));
                return (
                  <button
                    key={lvl.price}
                    type="button"
                    onClick={() => onSelectPrice(lvl.price)}
                    className="relative grid w-full grid-cols-3 items-center px-1 py-[3px] text-left text-[11px] transition hover:bg-white/[0.05]"
                  >
                    <span
                      className="pointer-events-none absolute inset-y-0 right-0 bg-[#22c55e]/16 transition-all duration-200"
                      style={{ width: `${pct}%` }}
                    />
                    <span className="font-mono-num relative text-[#22c55e]">
                      {fmtScaled(lvl.price, priceDecimals)}
                    </span>
                    <span className="font-mono-num relative text-right text-[#e5e9e7]">{fmtScaled(lvl.qty, 3)}</span>
                    <span className="font-mono-num relative text-right text-[#848b88]">{fmtScaled(lvl.cum, 2)}</span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* Live Trades Tape */
        <div className="flex flex-1 flex-col p-2.5">
          <div className="grid grid-cols-3 pb-1.5 text-[10px] font-medium text-[#6d7471]">
            <span>Price ({assetLabel(market.quoteAsset)})</span>
            <span className="text-right">Size</span>
            <span className="text-right">Block</span>
          </div>
          <div className="flex-1 space-y-[2px] overflow-y-auto">
            {trades.length === 0 ? (
              <div className="py-8 text-center text-[11px] text-[#5d6360]">No fills yet</div>
            ) : (
              trades.map((tr) => (
                <div
                  key={tr.tradeId}
                  className="grid grid-cols-3 items-center px-1 py-[3px] font-mono-num text-[11px] hover:bg-white/[0.04]"
                >
                  <span className={tr.takerSide === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                    {fmtScaled(tr.price, priceDecimals)}
                  </span>
                  <span className="text-right text-[#e5e9e7]">{fmtScaled(tr.baseQty, 3)}</span>
                  <span className="text-right text-[#6d7471]">#{tr.height}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
