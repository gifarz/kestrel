import { memo, useMemo, useState } from "react";
import { fmtScaled, PRICE_SCALE, type OrderbookData } from "../lib/types";

interface DepthChartProps {
  orderbook: OrderbookData;
  priceDecimals: number;
}

interface DepthPoint {
  side: "bid" | "ask";
  price: number;
  levelQty: number;
  cum: number;
  cumQuote: number;
  xPct: number; // 0..100
  yPct: number; // 0..100 (from top)
}

export const DepthChart = memo(function DepthChart({ orderbook, priceDecimals }: DepthChartProps) {
  const [hovered, setHovered] = useState<DepthPoint | null>(null);

  const { bidPoints, askPoints, bidCum, askCum, maxCum, midPx, bidStepPath, bidAreaPath, askStepPath, askAreaPath } =
    useMemo(() => {
      let bCum = 0;
      let bQuote = 0;
      const rawBids = orderbook.bids.slice(0, 14).map((l) => {
        bCum += l.qty;
        bQuote += Math.round((l.price * l.qty) / PRICE_SCALE);
        return { price: l.price, levelQty: l.qty, cum: bCum, cumQuote: bQuote };
      });

      let aCum = 0;
      let aQuote = 0;
      const rawAsks = orderbook.asks.slice(0, 14).map((l) => {
        aCum += l.qty;
        aQuote += Math.round((l.price * l.qty) / PRICE_SCALE);
        return { price: l.price, levelQty: l.qty, cum: aCum, cumQuote: aQuote };
      });

      const mCum = Math.max(bCum, aCum, 1);
      const mPx =
        orderbook.midPrice ||
        (rawBids[0] && rawAsks[0]
          ? Math.round((rawBids[0].price + rawAsks[0].price) / 2)
          : rawBids[0]?.price || rawAsks[0]?.price || 1);

      // Map bids on left half (2%..48.5%) and asks on right half (51.5%..98%)
      const bPts: DepthPoint[] = rawBids.map((b, i) => {
        const frac = rawBids.length > 1 ? i / (rawBids.length - 1) : 0;
        const xPct = 48.5 - frac * 46.5;
        const yPct = 100 - (b.cum / mCum) * 88; // top headroom 12%
        return { side: "bid", ...b, xPct, yPct };
      });

      const aPts: DepthPoint[] = rawAsks.map((a, i) => {
        const frac = rawAsks.length > 1 ? i / (rawAsks.length - 1) : 0;
        const xPct = 51.5 + frac * 46.5;
        const yPct = 100 - (a.cum / mCum) * 88;
        return { side: "ask", ...a, xPct, yPct };
      });

      // Build crisp stepped SVG paths in 0..1000 x 0..400 coordinate space
      const toX = (pct: number) => (pct * 10).toFixed(1);
      const toY = (pct: number) => (pct * 4).toFixed(1);

      let bStep = "";
      let bArea = "";
      if (bPts.length > 0) {
        const segs: string[] = [`M ${toX(bPts[0].xPct)} ${toY(bPts[0].yPct)}`];
        for (let i = 1; i < bPts.length; i++) {
          // Horizontal to next price, then vertical up to new cumulative depth
          segs.push(`L ${toX(bPts[i].xPct)} ${toY(bPts[i - 1].yPct)}`);
          segs.push(`L ${toX(bPts[i].xPct)} ${toY(bPts[i].yPct)}`);
        }
        // Extend left edge slightly for visual polish if single level
        if (bPts.length === 1) {
          segs.push(`L ${toX(2)} ${toY(bPts[0].yPct)}`);
        }
        bStep = segs.join(" ");
        const lastX = bPts.length === 1 ? toX(2) : toX(bPts[bPts.length - 1].xPct);
        bArea = `${bStep} L ${lastX} 400 L ${toX(bPts[0].xPct)} 400 Z`;
      }

      let aStep = "";
      let aArea = "";
      if (aPts.length > 0) {
        const segs: string[] = [`M ${toX(aPts[0].xPct)} ${toY(aPts[0].yPct)}`];
        for (let i = 1; i < aPts.length; i++) {
          segs.push(`L ${toX(aPts[i].xPct)} ${toY(aPts[i - 1].yPct)}`);
          segs.push(`L ${toX(aPts[i].xPct)} ${toY(aPts[i].yPct)}`);
        }
        if (aPts.length === 1) {
          segs.push(`L ${toX(98)} ${toY(aPts[0].yPct)}`);
        }
        aStep = segs.join(" ");
        const lastX = aPts.length === 1 ? toX(98) : toX(aPts[aPts.length - 1].xPct);
        aArea = `${aStep} L ${lastX} 400 L ${toX(aPts[0].xPct)} 400 Z`;
      }

      return {
        bidPoints: bPts,
        askPoints: aPts,
        bidCum: bCum,
        askCum: aCum,
        maxCum: mCum,
        midPx: mPx,
        bidStepPath: bStep,
        bidAreaPath: bArea,
        askStepPath: aStep,
        askAreaPath: aArea,
      };
    }, [orderbook]);

  const allPoints = useMemo(() => [...bidPoints, ...askPoints], [bidPoints, askPoints]);
  const totalDepth = bidCum + askCum;
  const bidShare = totalDepth > 0 ? Math.round((bidCum / totalDepth) * 100) : 50;
  const askShare = 100 - bidShare;

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (allPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = ((e.clientX - rect.left) / rect.width) * 100;
    if (xPct < 0 || xPct > 100) {
      setHovered(null);
      return;
    }
    let best = allPoints[0];
    let bestDist = Math.abs(xPct - best.xPct);
    for (const pt of allPoints) {
      const d = Math.abs(xPct - pt.xPct);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    setHovered(best);
  };

  const distPct = hovered ? (((hovered.price - midPx) / midPx) * 100).toFixed(2) : null;

  // Pick crisp X-axis price ticks (leftmost bid, inner bid, mid, inner ask, rightmost ask)
  const leftBid = bidPoints[bidPoints.length - 1];
  const innerBid = bidPoints[0];
  const innerAsk = askPoints[0];
  const rightAsk = askPoints[askPoints.length - 1];

  return (
    <div className="relative flex h-full w-full flex-col bg-[#0b0b0d]">
      {/* Top Stats & Imbalance Header */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2 text-[11px]">
        <div className="flex items-center gap-3">
          <div className="font-mono-num flex items-center gap-1.5 text-[10.5px]">
            <span className="h-2 w-2 rounded-full bg-[#22c55e]" />
            <span className="text-[#8e8e96]">Bids</span>
            <span className="font-semibold text-[#22c55e]">{fmtScaled(bidCum, 2)}</span>
          </div>
          <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-white/[0.06] sm:flex">
            <div className="h-full bg-[#22c55e] transition-all duration-300" style={{ width: `${bidShare}%` }} />
            <div className="h-full bg-[#ef4444] transition-all duration-300" style={{ width: `${askShare}%` }} />
          </div>
          <div className="font-mono-num flex items-center gap-1.5 text-[10.5px]">
            <span className="h-2 w-2 rounded-full bg-[#ef4444]" />
            <span className="text-[#8e8e96]">Asks</span>
            <span className="font-semibold text-[#ef4444]">{fmtScaled(askCum, 2)}</span>
          </div>
        </div>

        <div className="font-mono-num flex items-center gap-2 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-0.5 text-[10.5px]">
          <span className="text-[#787880]">Mid</span>
          <span className="font-semibold text-white">{fmtScaled(midPx, priceDecimals)}</span>
          <span className="text-white/20">|</span>
          <span className="text-[#787880]">Spread</span>
          <span className="text-[#d4d4d8]">{orderbook.spreadBps} bps</span>
        </div>
      </div>

      {/* Main Plot Area (HTML axes + Pure Non-Text SVG Stepped Curves) */}
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        <div
          className="relative min-h-0 flex-1 cursor-crosshair select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHovered(null)}
        >
          {/* Subtle Horizontal Grid Lines */}
          {[12, 34, 56, 78, 100].map((topPct) => (
            <div
              key={topPct}
              className="pointer-events-none absolute right-0 left-0 border-t border-white/[0.045]"
              style={{ top: `${topPct}%` }}
            />
          ))}

          {/* Center Mid-Price Dashed Divider */}
          <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 border-l border-dashed border-white/[0.15]" />

          {/* Pure Stepped Depth SVG (no text inside -> zero aspect distortion) */}
          <svg
            viewBox="0 0 1000 400"
            preserveAspectRatio="none"
            className="h-full w-full"
            role="img"
            aria-label="Orderbook cumulative depth chart"
          >
            <defs>
              <linearGradient id="kestrelBidFillV2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22c55e" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="kestrelAskFillV2" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ef4444" stopOpacity="0.34" />
                <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
              </linearGradient>
            </defs>

            {bidAreaPath && <path d={bidAreaPath} fill="url(#kestrelBidFillV2)" />}
            {bidStepPath && (
              <path
                d={bidStepPath}
                fill="none"
                stroke="#22c55e"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}

            {askAreaPath && <path d={askAreaPath} fill="url(#kestrelAskFillV2)" />}
            {askStepPath && (
              <path
                d={askStepPath}
                fill="none"
                stroke="#ef4444"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            )}
          </svg>

          {/* Empty-side subtle callout if either book side has 0 resting orders */}
          {bidPoints.length === 0 && (
            <div className="pointer-events-none absolute top-1/2 left-1/4 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/[0.06] bg-[#0e0e11]/90 px-3 py-1.5 text-[11px] text-[#787880]">
              No resting bids
            </div>
          )}
          {askPoints.length === 0 && (
            <div className="pointer-events-none absolute top-1/2 left-3/4 -translate-x-1/2 -translate-y-1/2 rounded-lg border border-white/[0.06] bg-[#0e0e11]/90 px-3 py-1.5 text-[11px] text-[#787880]">
              No resting asks
            </div>
          )}

          {/* Crisp HTML Crosshair & Floating Tooltip Card */}
          {hovered && (
            <>
              <div
                className="pointer-events-none absolute top-0 bottom-0 border-l border-dashed border-white/30"
                style={{ left: `${hovered.xPct}%` }}
              />
              <div
                className="pointer-events-none absolute right-0 left-0 border-t border-dashed border-white/20"
                style={{ top: `${hovered.yPct}%` }}
              />
              <div
                className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md"
                style={{
                  left: `${hovered.xPct}%`,
                  top: `${hovered.yPct}%`,
                  backgroundColor: hovered.side === "bid" ? "#22c55e" : "#ef4444",
                }}
              />
              <div
                className="pointer-events-none absolute top-3 z-10 w-44 rounded-lg border border-white/15 bg-[#0e0e11]/95 p-2.5 text-[10.5px] shadow-xl"
                style={{
                  left: hovered.xPct > 55 ? "12px" : undefined,
                  right: hovered.xPct <= 55 ? "12px" : undefined,
                }}
              >
                <div className="mb-1.5 flex items-center justify-between border-b border-white/[0.08] pb-1">
                  <span
                    className={`font-semibold uppercase ${
                      hovered.side === "bid" ? "text-[#22c55e]" : "text-[#ef4444]"
                    }`}
                  >
                    {hovered.side === "bid" ? "Bid Depth" : "Ask Depth"}
                  </span>
                  <span className="font-mono-num text-[#a1a1aa]">
                    {Number(distPct) >= 0 ? `+${distPct}%` : `${distPct}%`}
                  </span>
                </div>
                <div className="font-mono-num space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#787880]">Price</span>
                    <span className="font-semibold text-white">{fmtScaled(hovered.price, priceDecimals)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#787880]">Level Size</span>
                    <span className="text-[#e4e4e7]">{fmtScaled(hovered.levelQty, 3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#787880]">Cumulative</span>
                    <span className="font-semibold text-white">{fmtScaled(hovered.cum, 3)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#787880]">Est. Value</span>
                    <span className="text-[#d4d4d8]">{fmtScaled(hovered.cumQuote, 2)}</span>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Crisp HTML Right Y-Axis (Cumulative Size) */}
        <div className="font-mono-num flex w-14 shrink-0 flex-col justify-between border-l border-white/[0.06] bg-[#09090b] px-1.5 py-2 text-right text-[10px] text-[#787880]">
          {[1, 0.75, 0.5, 0.25, 0].map((frac) => (
            <span key={frac}>{fmtScaled(Math.round(maxCum * frac), 1)}</span>
          ))}
        </div>
      </div>

      {/* Crisp HTML Bottom X-Axis (Price Ticks) */}
      <div className="font-mono-num flex shrink-0 items-center justify-between border-t border-white/[0.06] bg-[#09090b] px-3 py-1.5 pr-16 text-[10px] text-[#787880]">
        <span>{leftBid ? fmtScaled(leftBid.price, priceDecimals) : "—"}</span>
        <span className="hidden text-[#22c55e]/80 sm:inline">
          {innerBid ? fmtScaled(innerBid.price, priceDecimals) : ""}
        </span>
        <span className="font-semibold text-[#d4d4d8]">{fmtScaled(midPx, priceDecimals)}</span>
        <span className="hidden text-[#ef4444]/80 sm:inline">
          {innerAsk ? fmtScaled(innerAsk.price, priceDecimals) : ""}
        </span>
        <span>{rightAsk ? fmtScaled(rightAsk.price, priceDecimals) : "—"}</span>
      </div>
    </div>
  );
});
