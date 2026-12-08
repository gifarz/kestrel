import { assetLabel, fmtScaled, type MarketInfo, type OrderbookData } from "../lib/types";

interface OrderbookPanelProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  priceDecimals: number;
  onSelectPrice: (priceScaled: number) => void;
}

export function OrderbookPanel({ market, orderbook, priceDecimals, onSelectPrice }: OrderbookPanelProps) {
  const asksAsc = orderbook.asks.slice(0, 8);
  let askCum = 0;
  const asksWithCum = asksAsc.map((l) => {
    askCum += l.qty;
    return { ...l, cum: askCum };
  });
  const asksDisplay = [...asksWithCum].reverse();

  let bidCum = 0;
  const bidsDisplay = orderbook.bids.slice(0, 8).map((l) => {
    bidCum += l.qty;
    return { ...l, cum: bidCum };
  });

  const maxCum = Math.max(askCum, bidCum, 1);

  return (
    <div className="pro-card flex h-full flex-col p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f5f7f6]">Order Book</h2>
        <span className="font-mono-num rounded-md border border-white/[0.08] bg-[#141716] px-2 py-0.5 text-[10px] text-[#848b88]">
          Tick {fmtScaled(market.tickSize, priceDecimals)}
        </span>
      </div>

      <div className="grid grid-cols-3 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-[#5d6360]">
        <span>Price ({assetLabel(market.quoteAsset)})</span>
        <span className="text-right">Size ({assetLabel(market.baseAsset)})</span>
        <span className="text-right">Total</span>
      </div>

      {/* Asks */}
      <div className="space-y-0.5">
        {asksDisplay.length === 0 ? (
          <div className="py-4 text-center text-xs text-[#5d6360]">No resting asks</div>
        ) : (
          asksDisplay.map((lvl) => {
            const pct = Math.min(72, Math.round((lvl.cum / maxCum) * 72));
            return (
              <button
                key={lvl.price}
                type="button"
                onClick={() => onSelectPrice(lvl.price)}
                className="relative grid w-full grid-cols-3 items-center rounded px-1.5 py-1 text-left text-xs transition hover:bg-white/[0.06]"
              >
                <span
                  className="pointer-events-none absolute inset-y-0 right-0 rounded bg-[#ef4444]/14 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
                <span className="font-mono-num relative font-medium text-[#ef4444]">
                  {fmtScaled(lvl.price, priceDecimals)}
                </span>
                <span className="font-mono-num relative text-right text-[#f5f7f6]">{fmtScaled(lvl.qty, 3)}</span>
                <span className="font-mono-num relative text-right text-[#848b88]">{fmtScaled(lvl.cum, 2)}</span>
              </button>
            );
          })
        )}
      </div>

      {/* Mid & Spread Bar */}
      <div className="my-2 flex items-center justify-between rounded-lg border border-white/[0.08] bg-[#141716] px-2.5 py-1.5 text-xs">
        <span className="font-mono-num font-semibold text-[#f5f7f6]">
          {fmtScaled(orderbook.midPrice, priceDecimals)}
        </span>
        <span className="font-mono-num text-[11px] text-[#848b88]">
          Spread <strong className="text-[#9fef00]">{orderbook.spreadBps} bps</strong>
        </span>
      </div>

      {/* Bids */}
      <div className="space-y-0.5">
        {bidsDisplay.length === 0 ? (
          <div className="py-4 text-center text-xs text-[#5d6360]">No resting bids</div>
        ) : (
          bidsDisplay.map((lvl) => {
            const pct = Math.min(72, Math.round((lvl.cum / maxCum) * 72));
            return (
              <button
                key={lvl.price}
                type="button"
                onClick={() => onSelectPrice(lvl.price)}
                className="relative grid w-full grid-cols-3 items-center rounded px-1.5 py-1 text-left text-xs transition hover:bg-white/[0.06]"
              >
                <span
                  className="pointer-events-none absolute inset-y-0 right-0 rounded bg-[#22c55e]/14 transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
                <span className="font-mono-num relative font-medium text-[#22c55e]">
                  {fmtScaled(lvl.price, priceDecimals)}
                </span>
                <span className="font-mono-num relative text-right text-[#f5f7f6]">{fmtScaled(lvl.qty, 3)}</span>
                <span className="font-mono-num relative text-right text-[#848b88]">{fmtScaled(lvl.cum, 2)}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
