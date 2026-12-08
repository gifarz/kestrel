import { fmtScaled, type OrderbookData } from "../lib/types";

interface DepthChartProps {
  orderbook: OrderbookData;
  priceDecimals: number;
}

export function DepthChart({ orderbook, priceDecimals }: DepthChartProps) {
  const { bids, asks, midPrice, spreadBps } = orderbook;
  const width = 760;
  const height = 372;
  const padX = 28;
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
      const barH = Math.max(2, Math.round((levels[i] / maxCum) * (plotH - 12)));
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
    <div className="w-full p-2">
      <svg viewBox={`0 0 ${width} ${height}`} className="h-[372px] w-full" role="img" aria-label="Orderbook depth chart">
        <defs>
          <linearGradient id="hlBidFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#22c55e" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#22c55e" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="hlAskFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#ef4444" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 0.25, 0.5, 0.75, 1].map((f) => {
          const gy = padTop + Math.round(plotH * f);
          return <line key={f} x1={padX} y1={gy} x2={width - padX} y2={gy} stroke="rgba(255,255,255,0.05)" strokeWidth="1" />;
        })}
        <line x1={centerX} y1={padTop} x2={centerX} y2={baseY} stroke="rgba(159,239,0,0.4)" strokeDasharray="3 3" strokeWidth="1" />

        {bidPts.poly && (
          <>
            <polygon points={bidPts.poly} fill="url(#hlBidFill)" />
            <polyline points={bidPts.stroke} fill="none" stroke="#22c55e" strokeWidth="2" />
          </>
        )}
        {askPts.poly && (
          <>
            <polygon points={askPts.poly} fill="url(#hlAskFill)" />
            <polyline points={askPts.stroke} fill="none" stroke="#ef4444" strokeWidth="2" />
          </>
        )}

        <text x={centerX} y={16} textAnchor="middle" fill="#9fef00" fontSize="11" fontFamily="Geist Mono, monospace">
          MID {fmtScaled(midPrice, priceDecimals)} · SPREAD {spreadBps} bps
        </text>
        {bids[0] && (
          <text x={padX} y={height - 8} fill="#22c55e" fontSize="11" fontFamily="Geist Mono, monospace">
            BEST BID {fmtScaled(bids[0].price, priceDecimals)}
          </text>
        )}
        {asks[0] && (
          <text x={width - padX} y={height - 8} textAnchor="end" fill="#ef4444" fontSize="11" fontFamily="Geist Mono, monospace">
            BEST ASK {fmtScaled(asks[0].price, priceDecimals)}
          </text>
        )}
      </svg>
    </div>
  );
}
