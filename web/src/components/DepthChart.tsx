import { useState } from "react";
import { fmtScaled, type OrderbookData } from "../lib/types";

interface DepthChartProps {
  orderbook: OrderbookData;
  priceDecimals: number;
}

interface DepthPoint {
  side: "bid" | "ask";
  price: number;
  cum: number;
  x: number;
  y: number;
}

export function DepthChart({ orderbook, priceDecimals }: DepthChartProps) {
  const [hovered, setHovered] = useState<DepthPoint | null>(null);

  const width = 760;
  const height = 340;
  const padLeft = 14;
  const padRight = 64;
  const padTop = 26;
  const padBot = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBot;

  let bidCum = 0;
  const bids = orderbook.bids.slice(0, 12).map((l) => {
    bidCum += l.qty;
    return { price: l.price, cum: bidCum };
  });

  let askCum = 0;
  const asks = orderbook.asks.slice(0, 12).map((l) => {
    askCum += l.qty;
    return { price: l.price, cum: askCum };
  });

  const maxCum = Math.max(bidCum, askCum, 1);
  const centerX = padLeft + plotW / 2;
  const halfW = plotW / 2 - 6;

  const bidPoints: DepthPoint[] = bids.map((b, i) => {
    const frac = bids.length > 1 ? i / (bids.length - 1) : 0;
    return {
      side: "bid",
      price: b.price,
      cum: b.cum,
      x: centerX - 6 - frac * halfW,
      y: padTop + plotH - (b.cum / maxCum) * plotH,
    };
  });

  const askPoints: DepthPoint[] = asks.map((a, i) => {
    const frac = asks.length > 1 ? i / (asks.length - 1) : 0;
    return {
      side: "ask",
      price: a.price,
      cum: a.cum,
      x: centerX + 6 + frac * halfW,
      y: padTop + plotH - (a.cum / maxCum) * plotH,
    };
  });

  const allPoints = [...bidPoints, ...askPoints];

  const bidLine = bidPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const bidArea =
    bidPoints.length > 0
      ? `${bidPoints[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${bidLine} ${bidPoints[
          bidPoints.length - 1
        ].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : "";

  const askLine = askPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const askArea =
    askPoints.length > 0
      ? `${askPoints[0].x.toFixed(1)},${(padTop + plotH).toFixed(1)} ${askLine} ${askPoints[
          askPoints.length - 1
        ].x.toFixed(1)},${(padTop + plotH).toFixed(1)}`
      : "";

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (allPoints.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    if (svgX < padLeft || svgX > width - padRight) {
      setHovered(null);
      return;
    }
    let best = allPoints[0];
    let bestDist = Math.abs(svgX - best.x);
    for (const pt of allPoints) {
      const d = Math.abs(svgX - pt.x);
      if (d < bestDist) {
        bestDist = d;
        best = pt;
      }
    }
    setHovered(best);
  };

  const midPx = orderbook.midPrice || 1;
  const distPct = hovered ? (((hovered.price - midPx) / midPx) * 100).toFixed(2) : null;

  return (
    <div className="relative flex h-full w-full flex-col bg-[#0b0b0d]">
      {/* Compact Hover Readout Bar */}
      <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
        <div className="font-mono-num flex items-center gap-3 text-[10px]">
          <span className="text-[#22c55e]">● Bids {fmtScaled(bidCum, 2)}</span>
          <span className="text-[#ef4444]">● Asks {fmtScaled(askCum, 2)}</span>
        </div>
        {hovered ? (
          <div className="font-mono-num flex items-center gap-3 text-[10px]">
            <span className={hovered.side === "bid" ? "font-semibold text-[#22c55e]" : "font-semibold text-[#ef4444]"}>
              {hovered.side === "bid" ? "BID" : "ASK"} {fmtScaled(hovered.price, priceDecimals)}
            </span>
            <span className="text-[#fafafa]">Cum {fmtScaled(hovered.cum, 3)}</span>
            <span className="text-[#71717a]">{Number(distPct) >= 0 ? `+${distPct}%` : `${distPct}%`} vs Mid</span>
          </div>
        ) : (
          <span className="font-mono-num text-[10px] text-[#71717a]">Hover curve to inspect cumulative depth</span>
        )}
      </div>

      <div className="min-h-0 flex-1 px-1 py-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHovered(null)}
          className="h-full w-full cursor-crosshair select-none"
          role="img"
          aria-label="Orderbook cumulative depth chart"
        >
          <defs>
            <linearGradient id="kestrelBidFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22c55e" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
            </linearGradient>
            <linearGradient id="kestrelAskFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ef4444" stopOpacity="0.34" />
              <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal depth grid + Right Y-Axis Cumulative Size Labels */}
          {[0, 0.25, 0.5, 0.75, 1].map((f) => {
            const y = padTop + plotH * f;
            const sizeVal = Math.round(maxCum * (1 - f));
            return (
              <g key={f}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth="1"
                />
                <text
                  x={width - padRight + 8}
                  y={y + 3.5}
                  fill="#71717a"
                  fontSize="9.5"
                  fontFamily="Geist Mono, monospace"
                >
                  {fmtScaled(sizeVal, 1)}
                </text>
              </g>
            );
          })}

          {/* Center Mid-Price Axis */}
          <line
            x1={centerX}
            y1={padTop}
            x2={centerX}
            y2={padTop + plotH}
            stroke="rgba(255,255,255,0.16)"
            strokeDasharray="3 3"
          />
          <text
            x={centerX}
            y={15}
            textAnchor="middle"
            fill="#fafafa"
            fontSize="10"
            fontWeight="600"
            fontFamily="Geist Mono, monospace"
          >
            Mid {fmtScaled(orderbook.midPrice, priceDecimals)} · Spread {orderbook.spreadBps} bps
          </text>

          {/* Bid & Ask Area Curves */}
          {bidArea && <polygon points={bidArea} fill="url(#kestrelBidFill)" />}
          {bidLine && (
            <polyline
              points={bidLine}
              fill="none"
              stroke="#22c55e"
              strokeWidth="2"
              strokeLinejoin="round"
              className="animate-pro-stroke"
            />
          )}

          {askArea && <polygon points={askArea} fill="url(#kestrelAskFill)" />}
          {askLine && (
            <polyline
              points={askLine}
              fill="none"
              stroke="#ef4444"
              strokeWidth="2"
              strokeLinejoin="round"
              className="animate-pro-stroke"
            />
          )}

          {/* Interactive Hover Crosshair Dot */}
          {hovered && (
            <g className="pointer-events-none">
              <line
                x1={hovered.x}
                y1={padTop}
                x2={hovered.x}
                y2={padTop + plotH}
                stroke="rgba(255,255,255,0.3)"
                strokeDasharray="3 3"
              />
              <line
                x1={padLeft}
                y1={hovered.y}
                x2={width - padRight}
                y2={hovered.y}
                stroke="rgba(255,255,255,0.22)"
                strokeDasharray="3 3"
              />
              <circle
                cx={hovered.x}
                cy={hovered.y}
                r="4.5"
                fill={hovered.side === "bid" ? "#22c55e" : "#ef4444"}
                stroke="#ffffff"
                strokeWidth="1.5"
              />
            </g>
          )}

          {/* Bottom X-Axis Price Ticks */}
          {bidPoints.length > 0 && (
            <text
              x={bidPoints[bidPoints.length - 1].x}
              y={height - 10}
              textAnchor="start"
              fill="#71717a"
              fontSize="9.5"
              fontFamily="Geist Mono, monospace"
            >
              {fmtScaled(bidPoints[bidPoints.length - 1].price, priceDecimals)}
            </text>
          )}
          <text
            x={centerX}
            y={height - 10}
            textAnchor="middle"
            fill="#a1a1aa"
            fontSize="9.5"
            fontFamily="Geist Mono, monospace"
          >
            {fmtScaled(orderbook.midPrice, priceDecimals)}
          </text>
          {askPoints.length > 0 && (
            <text
              x={askPoints[askPoints.length - 1].x}
              y={height - 10}
              textAnchor="end"
              fill="#71717a"
              fontSize="9.5"
              fontFamily="Geist Mono, monospace"
            >
              {fmtScaled(askPoints[askPoints.length - 1].price, priceDecimals)}
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}
