import { assetLabel, fmtScaled, type MarketInfo, type OrderbookData } from "../lib/types";

interface OrderbookPanelProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  priceDecimals: number;
  onSelectPrice: (priceScaled: number) => void;
}

export function OrderbookPanel({ market, orderbook, priceDecimals, onSelectPrice }: OrderbookPanelProps) {
  const asksAsc = orderbook.asks.slice(0, 8);
  const asksDisplay = [...asksAsc].reverse();
  const bidsDisplay = orderbook.bids.slice(0, 8);

  const maxQty = Math.max(
    ...asksDisplay.map((l) => l.qty),
    ...bidsDisplay.map((l) => l.qty),
    1
  );

  return (
    <div className="zap-card flex h-full flex-col p-3.5">
      <div className="mb-2.5 flex items-center justify-between">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f7f7f8]">L2 Orderbook</h2>
        <span className="font-mono-num rounded-full border border-white/10 bg-[#16121d] px-2 py-0.5 text-[11px] text-[#8b8988]">
          Tick {fmtScaled(market.tickSize, priceDecimals)}
        </span>
      </div>

      <div className="grid grid-cols-3 pb-1.5 text-[11px] font-medium text-[#8b8988]">
        <span>Price ({assetLabel(market.quoteAsset)})</span>
        <span className="text-right">Size ({assetLabel(market.baseAsset)})</span>
        <span className="text-right">Orders</span>
      </div>

      {/* Asks (lowest ask at bottom) */}
      <div className="space-y-0.5">
        {asksDisplay.length === 0 ? (
          <div className="py-4 text-center text-xs text-[#8b8988]">No resting asks</div>
        ) : (
          asksDisplay.map((lvl) => {
            const pct = Math.min(72, Math.round((lvl.qty / maxQty) * 72));
            return (
              <button
                key={lvl.price}
                type="button"
                onClick={() => onSelectPrice(lvl.price)}
                className="relative grid w-full grid-cols-3 items-center rounded-md px-2 py-1 text-left text-xs transition duration-200 hover:bg-[#9312ff]/15"
              >
                <span
                  className="pointer-events-none absolute inset-y-0 right-0 rounded-md bg-[#f03b2a]/16 transition-all duration-300 ease-out"
                  style={{ width: `${pct}%` }}
                />
                <span className="font-mono-num relative font-medium text-[#f03b2a]">
                  {fmtScaled(lvl.price, priceDecimals)}
                </span>
                <span className="font-mono-num relative text-right text-[#f7f7f8]">{fmtScaled(lvl.qty, 3)}</span>
                <span className="font-mono-num relative text-right text-[#8b8988]">{lvl.orders}</span>
              </button>
            );
          })
        )}
      </div>

      {/* Spread & Mid Divider */}
      <div className="my-2.5 flex items-center justify-between rounded-xl border border-[#9312ff]/25 bg-[#120b1e]/90 px-3 py-2 text-xs shadow-[inset_0_1px_0_rgba(192,107,255,0.2)]">
        <span className="font-mono-num font-semibold text-[#f7f7f8]">
          {fmtScaled(orderbook.midPrice, priceDecimals)}
        </span>
        <span className="font-mono-num text-[11px] text-[#8b8988]">
          Spread <strong className="text-[#c06bff]">{orderbook.spreadBps} bps</strong>
        </span>
      </div>

      {/* Bids (highest bid at top) */}
      <div className="space-y-0.5">
        {bidsDisplay.length === 0 ? (
          <div className="py-4 text-center text-xs text-[#8b8988]">No resting bids</div>
        ) : (
          bidsDisplay.map((lvl) => {
            const pct = Math.min(72, Math.round((lvl.qty / maxQty) * 72));
            return (
              <button
                key={lvl.price}
                type="button"
                onClick={() => onSelectPrice(lvl.price)}
                className="relative grid w-full grid-cols-3 items-center rounded-md px-2 py-1 text-left text-xs transition duration-200 hover:bg-[#9312ff]/15"
              >
                <span
                  className="pointer-events-none absolute inset-y-0 right-0 rounded-md bg-[#45b558]/16 transition-all duration-300 ease-out"
                  style={{ width: `${pct}%` }}
                />
                <span className="font-mono-num relative font-medium text-[#45b558]">
                  {fmtScaled(lvl.price, priceDecimals)}
                </span>
                <span className="font-mono-num relative text-right text-[#f7f7f8]">{fmtScaled(lvl.qty, 3)}</span>
                <span className="font-mono-num relative text-right text-[#8b8988]">{lvl.orders}</span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
