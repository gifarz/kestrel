import { fmtScaled, type OrderbookData } from "../lib/types";

interface DepthChartProps {
  orderbook: OrderbookData;
  priceDecimals: number;
}

export function DepthChart({ orderbook, priceDecimals }: DepthChartProps) {
  const { bids, asks, midPrice, spreadBps } = orderbook;
  const width = 640;
  const height = 224;
  const padX = 36;
  const padTop = 26;
  const padBot = 28;
  const plotW = width - padX * 2;
  const plotH = height - padTop - padBot;
  const centerX = padX + plotW / 2;
  const baseY = padTop + plotH;

  const bidCum: number[] = [];
  let running = 0;
  for (const lvl of bids) {
    running += lvl.qty;
    bidCum.push(running);
  }
  const askCum: number[] = [];
  let askRun = 0;
  for (const lvl of asks) {
    askRun += lvl.qty;
    askCum.push(askRun);
  }
  const maxCum = Math.max(running, askRun, 1);
  const halfW = plotW / 2 - 6;

  const buildSidePoints = (levels: number[], isBid: boolean) => {
    if (levels.length === 0) return { poly: "", stroke: "" };
    const stepX = Math.max(8, Math.floor(halfW / levels.length));
    const pts: string[] = [];
    const startX = isBid ? centerX - 4 : centerX + 4;
    pts.push(`${startX},${baseY}`);
    for (let i = 0; i < levels.length; i++) {
      const x0 = isBid ? startX - i * stepX : startX + i * stepX;
      const x1 = isBid ? Math.max(padX, x0 - stepX) : Math.min(width - padX, x0 + stepX);
      const barH = Math.max(2, Math.round((levels[i] / maxCum) * (plotH - 8)));
      const y = baseY - barH;
      pts.push(`${x0},${y}`, `${x1},${y}`);
    }
    const endX = isBid
      ? Math.max(padX, startX - levels.length * stepX)
      : Math.min(width - padX, startX + levels.length * stepX);
    pts.push(`${endX},${baseY}`);
    return { poly: pts.join(" "), stroke: pts.slice(1, -1).join(" ") };
  };

  const bidPts = buildSidePoints(bidCum, true);
  const askPts = buildSidePoints(askCum, false);

  return (
    <div className="zap-card p-3.5">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="font-semibold tracking-wide text-[#f7f7f8]">
          Live Cumulative Depth <span className="text-[#8b8988]">/ {orderbook.marketId}</span>
        </span>
        <span className="font-mono-num text-[#8b8988]">
          MID <strong className="text-[#f7f7f8]">{fmtScaled(midPrice, priceDecimals)}</strong> · SPREAD{" "}
          <strong className="text-[#c06bff]">{spreadBps} bps</strong>
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full">
        <defs>
          <linearGradient id="zapBidFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#45b558" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#45b558" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="zapAskFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9312ff" stopOpacity="0.38" />
            <stop offset="55%" stopColor="#f03b2a" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#f03b2a" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 1, 2, 3].map((i) => {
          const gy = padTop + Math.round((plotH * i) / 3);
          return (
            <line
              key={i}
              x1={padX}
              y1={gy}
              x2={width - padX}
              y2={gy}
              stroke="rgba(147, 18, 255, 0.14)"
              strokeWidth="1"
            />
          );
        })}
        <line
          x1={centerX}
          y1={padTop}
          x2={centerX}
          y2={baseY}
          stroke="rgba(192, 107, 255, 0.35)"
          strokeDasharray="3 3"
          strokeWidth="1"
        />

        {bidPts.poly && (
          <>
            <polygon points={bidPts.poly} fill="url(#zapBidFill)" />
            <polyline points={bidPts.stroke} fill="none" stroke="#45b558" strokeWidth="2" />
          </>
        )}
        {askPts.poly && (
          <>
            <polygon points={askPts.poly} fill="url(#zapAskFill)" />
            <polyline points={askPts.stroke} fill="none" stroke="#f03b2a" strokeWidth="2" />
          </>
        )}

        {bids[0] && (
          <text x={padX} y={height - 8} fill="#45b558" fontSize="11" fontFamily="Geist Mono, monospace">
            BEST BID {fmtScaled(bids[0].price, priceDecimals)}
          </text>
        )}
        {asks[0] && (
          <text
            x={width - padX}
            y={height - 8}
            textAnchor="end"
            fill="#f03b2a"
            fontSize="11"
            fontFamily="Geist Mono, monospace"
          >
            BEST ASK {fmtScaled(asks[0].price, priceDecimals)}
          </text>
        )}
      </svg>
    </div>
  );
}
