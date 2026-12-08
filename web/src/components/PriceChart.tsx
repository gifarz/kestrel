import { useMemo, useState } from "react";
import { fmtScaled, type MarketInfo, type TradeFill } from "../lib/types";

interface PriceChartProps {
  market: MarketInfo;
  trades: TradeFill[];
  priceDecimals: number;
}

interface Candle {
  open: number;
  high: number;
  low: number;
  close: number;
  vol: number;
  timeLabel: string;
}

const TIMEFRAMES = ["1m", "5m", "15m", "1H", "4H"] as const;
type Timeframe = (typeof TIMEFRAMES)[number];

interface TfSpec {
  stepMinutes: number;
  bars: number;
  volPct: number; // per-bar volatility as fraction of price
  driftPct: number; // net start-to-end trend offset
  seedOffset: number;
  volMult: number;
  blocksPerBar: number;
}

const TF_SPECS: Record<Timeframe, TfSpec> = {
  "1m": { stepMinutes: 1, bars: 34, volPct: 0.0014, driftPct: -0.0022, seedOffset: 1.1, volMult: 1, blocksPerBar: 1 },
  "5m": { stepMinutes: 5, bars: 30, volPct: 0.0032, driftPct: 0.0065, seedOffset: 3.7, volMult: 3.8, blocksPerBar: 3 },
  "15m": { stepMinutes: 15, bars: 28, volPct: 0.0058, driftPct: -0.011, seedOffset: 7.3, volMult: 9.5, blocksPerBar: 8 },
  "1H": { stepMinutes: 60, bars: 26, volPct: 0.0115, driftPct: 0.024, seedOffset: 13.9, volMult: 32, blocksPerBar: 25 },
  "4H": { stepMinutes: 240, bars: 24, volPct: 0.022, driftPct: -0.042, seedOffset: 23.4, volMult: 110, blocksPerBar: 90 },
};

function formatTimeLabel(date: Date, tf: Timeframe): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  if (tf === "4H") {
    const mon = date.toLocaleString("en-US", { month: "short" });
    return `${mon} ${pad(date.getDate())} ${pad(date.getHours())}:00`;
  }
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Deterministic PRNG so each (market, timeframe) produces a distinct,
 * stable, realistic OHLCV series rather than a single rescaled sine wave.
 */
function seededNoise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

export function PriceChart({ market, trades, priceDecimals }: PriceChartProps) {
  const [tf, setTf] = useState<Timeframe>("15m");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [cursorY, setCursorY] = useState<number | null>(null);

  const candles = useMemo<Candle[]>(() => {
    const spec = TF_SPECS[tf];
    const anchorPx = market.lastPrice || market.midPrice || 2_000_000;
    const tick = Math.max(market.tickSize || 1_000, 1);
    const mktHash = market.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    // Bucket real on-chain fills by timeframe block window
    const chron = [...trades].reverse();
    const bucketedLive: Array<{ open: number; high: number; low: number; close: number; vol: number }> = [];
    if (chron.length > 0) {
      let curBucket = Math.floor(chron[0].height / spec.blocksPerBar);
      let bOpen = chron[0].price;
      let bHigh = chron[0].price;
      let bLow = chron[0].price;
      let bClose = chron[0].price;
      let bVol = chron[0].baseQty;

      for (let i = 1; i < chron.length; i++) {
        const tr = chron[i];
        const b = Math.floor(tr.height / spec.blocksPerBar);
        if (b !== curBucket) {
          bucketedLive.push({ open: bOpen, high: bHigh, low: bLow, close: bClose, vol: bVol });
          curBucket = b;
          bOpen = bClose;
          bHigh = Math.max(bOpen, tr.price);
          bLow = Math.min(bOpen, tr.price);
          bClose = tr.price;
          bVol = tr.baseQty;
        } else {
          bHigh = Math.max(bHigh, tr.price);
          bLow = Math.min(bLow, tr.price);
          bClose = tr.price;
          bVol += tr.baseQty;
        }
      }
      bucketedLive.push({ open: bOpen, high: bHigh, low: bLow, close: bClose, vol: bVol });
    }

    const liveSlice = bucketedLive.slice(-Math.min(6, Math.max(1, Math.floor(spec.bars / 4))));
    const histCount = Math.max(12, spec.bars - liveSlice.length);
    const targetEnd = liveSlice.length > 0 ? liveSlice[0].open : anchorPx;
    const startPx = Math.max(tick, Math.round(targetEnd * (1 - spec.driftPct)));

    // Build distinct historical walk that converges cleanly into the live on-chain anchor
    const closes: number[] = [startPx];
    let cur = startPx;
    for (let i = 1; i <= histCount; i++) {
      const progress = i / histCount;
      const n1 = seededNoise(mktHash * 13 + spec.seedOffset * 31 + i * 1.7) - 0.5;
      const n2 = seededNoise(mktHash * 29 + spec.seedOffset * 17 + i * 3.1) - 0.5;
      const swing = Math.sin(i * (0.35 + (spec.seedOffset % 0.45)) + spec.seedOffset) * 0.45;
      const shock = (n1 * 1.3 + n2 * 0.7 + swing) * anchorPx * spec.volPct;
      // Smooth mean-reversion pull toward targetEnd as we approach the live edge
      const pull = (targetEnd - cur) * (0.08 + progress * progress * 0.35);
      cur = Math.max(tick, Math.round(cur + shock + pull));
      closes.push(cur);
    }
    closes[closes.length - 1] = targetEnd;

    const now = Date.now();
    const totalBars = histCount + liveSlice.length;
    const out: Candle[] = [];

    for (let i = 0; i < histCount; i++) {
      const open = closes[i];
      const close = closes[i + 1];
      const bodySpan = Math.abs(close - open);
      const wickBase = Math.max(tick, Math.round(anchorPx * spec.volPct * 0.42));
      const hiExt = Math.round(wickBase * (0.35 + seededNoise(spec.seedOffset * 97 + i * 5.3) * 1.15));
      const loExt = Math.round(wickBase * (0.35 + seededNoise(spec.seedOffset * 61 + i * 7.9) * 1.15));
      const barTime = new Date(now - (totalBars - 1 - i) * spec.stepMinutes * 60_000);
      const baseVol = (2_500_000 + seededNoise(spec.seedOffset * 41 + i * 11.3) * 9_500_000) * spec.volMult;
      const volBoost = 1 + Math.min(1.8, bodySpan / Math.max(1, anchorPx * spec.volPct));

      out.push({
        open,
        close,
        high: Math.max(open, close) + hiExt,
        low: Math.max(tick, Math.min(open, close) - loExt),
        vol: Math.round(baseVol * volBoost),
        timeLabel: formatTimeLabel(barTime, tf),
      });
    }

    for (let j = 0; j < liveSlice.length; j++) {
      const lv = liveSlice[j];
      const pad = Math.max(tick, Math.round(anchorPx * spec.volPct * 0.18));
      const barTime = new Date(now - (liveSlice.length - 1 - j) * spec.stepMinutes * 60_000);
      out.push({
        open: lv.open,
        close: lv.close,
        high: Math.max(lv.high, lv.open, lv.close) + pad,
        low: Math.max(tick, Math.min(lv.low, lv.open, lv.close) - pad),
        vol: Math.max(lv.vol, Math.round(2_000_000 * spec.volMult)),
        timeLabel: formatTimeLabel(barTime, tf),
      });
    }

    return out;
  }, [market.id, market.midPrice, market.lastPrice, market.tickSize, trades, tf]);

  const activeCandle = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];
  const activeBull = activeCandle ? activeCandle.close >= activeCandle.open : true;

  const firstOpen = candles[0]?.open || 1;
  const latestClose = candles[candles.length - 1]?.close || firstOpen;
  const periodChangePct = ((latestClose - firstOpen) / firstOpen) * 100;

  const width = 760;
  const height = 340;
  const padLeft = 10;
  const padRight = 76;
  const padTop = 14;
  const padBot = 24;
  const volH = 42;
  const chartH = height - padTop - padBot - volH - 10;
  const plotW = width - padLeft - padRight;

  const rawMin = Math.min(...candles.map((c) => c.low), market.twap || Infinity);
  const rawMax = Math.max(...candles.map((c) => c.high), market.twap || 0);
  const rawSpan = Math.max(1, rawMax - rawMin);
  const minPx = Math.max(1, Math.round(rawMin - rawSpan * 0.07));
  const maxPx = Math.round(rawMax + rawSpan * 0.07);
  const span = Math.max(1, maxPx - minPx);
  const maxVol = Math.max(...candles.map((c) => c.vol), 1);

  const yOf = (px: number) => padTop + chartH - ((px - minPx) / span) * chartH;
  const pxOf = (y: number) => Math.round(maxPx - ((y - padTop) / chartH) * span);
  const stepX = plotW / Math.max(1, candles.length);
  const candleW = Math.max(5, Math.min(13, stepX * 0.6));
  const twapY = market.twap > 0 ? yOf(market.twap) : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const svgX = ((e.clientX - rect.left) / rect.width) * width;
    const svgY = ((e.clientY - rect.top) / rect.height) * height;
    if (svgX < padLeft || svgX > width - padRight || svgY < padTop || svgY > padTop + chartH) {
      setHoverIdx(null);
      setCursorY(null);
      return;
    }
    const idx = Math.max(0, Math.min(candles.length - 1, Math.floor((svgX - padLeft) / stepX)));
    setHoverIdx(idx);
    setCursorY(svgY);
  };

  const hoveredCx = hoverIdx !== null ? padLeft + hoverIdx * stepX + stepX / 2 : null;
  const cursorPx = cursorY !== null ? pxOf(cursorY) : null;

  // Pick 5 evenly spaced X-axis time ticks
  const xTickIndices = [0, 0.25, 0.5, 0.75, 1]
    .map((f) => Math.min(candles.length - 1, Math.round(f * (candles.length - 1))))
    .filter((v, i, arr) => i === 0 || v !== arr[i - 1]);

  return (
    <div className="flex h-full flex-col bg-[#0b0b0d]">
      {/* Sub-toolbar: Timeframes + Period % Change + Live / Hovered OHLC Readout */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setTf(item);
                setHoverIdx(null);
                setCursorY(null);
              }}
              className={`rounded px-2 py-0.5 font-mono-num transition ${
                tf === item ? "bg-white text-[#08080a] font-semibold" : "text-[#787880] hover:text-white"
              }`}
            >
              {item}
            </button>
          ))}
          <span className="ml-1.5 hidden text-white/15 sm:inline">|</span>
          <span
            className={`ml-1 hidden font-mono-num text-[10px] font-medium sm:inline ${
              periodChangePct >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"
            }`}
          >
            {tf} {periodChangePct >= 0 ? "+" : ""}
            {periodChangePct.toFixed(2)}%
          </span>
        </div>

        {activeCandle && (
          <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-[10px] text-[#787880]">
            <span className="rounded bg-white/[0.07] px-1.5 py-0.5 text-[9.5px] text-[#d4d4d8]">
              {activeCandle.timeLabel}
            </span>
            <span>
              O <strong className="text-[#fafafa]">{fmtScaled(activeCandle.open, priceDecimals)}</strong>
            </span>
            <span>
              H <strong className="text-[#22c55e]">{fmtScaled(activeCandle.high, priceDecimals)}</strong>
            </span>
            <span>
              L <strong className="text-[#ef4444]">{fmtScaled(activeCandle.low, priceDecimals)}</strong>
            </span>
            <span>
              C{" "}
              <strong className={activeBull ? "text-[#22c55e]" : "text-[#ef4444]"}>
                {fmtScaled(activeCandle.close, priceDecimals)}
              </strong>
            </span>
          </div>
        )}
      </div>

      {/* Main Interactive SVG Canvas */}
      <div className="relative min-h-0 flex-1 px-1 py-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => {
            setHoverIdx(null);
            setCursorY(null);
          }}
          className="h-full w-full cursor-crosshair select-none"
          role="img"
          aria-label={`${market.id} ${tf} candlestick chart`}
        >
          {/* Horizontal Price Grid + Non-Colliding Y-Axis Ticks */}
          {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
            const py = padTop + chartH * f;
            const pxVal = Math.round(maxPx - span * f);
            const collidesTwap = twapY !== null && Math.abs(py - twapY) < 15;
            const collidesCursor = cursorY !== null && Math.abs(py - cursorY) < 15;
            return (
              <g key={f}>
                <line
                  x1={padLeft}
                  y1={py}
                  x2={width - padRight}
                  y2={py}
                  stroke="rgba(255,255,255,0.045)"
                  strokeWidth="1"
                />
                {!collidesTwap && !collidesCursor && (
                  <text
                    x={width - padRight + 8}
                    y={py + 3.5}
                    fill="#71717a"
                    fontSize="10"
                    fontFamily="Geist Mono, monospace"
                  >
                    {fmtScaled(pxVal, priceDecimals)}
                  </text>
                )}
              </g>
            );
          })}

          {/* Vertical subtle grid lines + Real X-Axis Time Labels */}
          {xTickIndices.map((idx) => {
            const vx = padLeft + idx * stepX + stepX / 2;
            const anchor = idx === 0 ? "start" : idx === candles.length - 1 ? "end" : "middle";
            return (
              <g key={idx}>
                <line
                  x1={vx}
                  y1={padTop}
                  x2={vx}
                  y2={height - padBot}
                  stroke="rgba(255,255,255,0.03)"
                  strokeWidth="1"
                />
                <text
                  x={vx}
                  y={height - 6}
                  textAnchor={anchor}
                  fill="#64646c"
                  fontSize="9.5"
                  fontFamily="Geist Mono, monospace"
                >
                  {candles[idx]?.timeLabel}
                </text>
              </g>
            );
          })}

          {/* Right Y-axis hairline divider */}
          <line
            x1={width - padRight}
            y1={padTop}
            x2={width - padRight}
            y2={height - padBot}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />

          {/* TWAP Oracle dashed horizontal price line */}
          {twapY !== null && twapY >= padTop && twapY <= padTop + chartH && (
            <g>
              <line
                x1={padLeft}
                y1={twapY}
                x2={width - padRight}
                y2={twapY}
                stroke="#ffffff"
                strokeOpacity="0.45"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <rect x={width - padRight + 3} y={twapY - 8.5} width="69" height="17" rx="3" fill="#ffffff" />
              <text
                x={width - padRight + 8}
                y={twapY + 3.5}
                fill="#09090b"
                fontSize="9.5"
                fontWeight="600"
                fontFamily="Geist Mono, monospace"
              >
                {fmtScaled(market.twap, priceDecimals)}
              </text>
            </g>
          )}

          {/* Candlesticks + Volume Histogram */}
          {candles.map((c, i) => {
            const cx = padLeft + i * stepX + stepX / 2;
            const bull = c.close >= c.open;
            const color = bull ? "#22c55e" : "#ef4444";
            const yHigh = yOf(c.high);
            const yLow = yOf(c.low);
            const yOpen = yOf(c.open);
            const yClose = yOf(c.close);
            const bodyTop = Math.min(yOpen, yClose);
            const bodyH = Math.max(2, Math.abs(yClose - yOpen));
            const vBarH = Math.max(2, (c.vol / maxVol) * volH);
            const vBarY = height - padBot - vBarH;
            const isHovered = hoverIdx === i;

            return (
              <g key={`${tf}-${i}`}>
                {isHovered && (
                  <rect
                    x={cx - stepX / 2}
                    y={padTop}
                    width={stepX}
                    height={height - padTop - padBot}
                    fill="rgba(255,255,255,0.035)"
                  />
                )}
                <rect
                  x={cx - candleW / 2}
                  y={vBarY}
                  width={candleW}
                  height={vBarH}
                  rx="1"
                  fill={bull ? "rgba(34, 197, 94, 0.22)" : "rgba(239, 68, 68, 0.22)"}
                />
                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth={isHovered ? "1.6" : "1.2"} />
                <rect
                  x={cx - candleW / 2}
                  y={bodyTop}
                  width={candleW}
                  height={bodyH}
                  rx="1"
                  fill={color}
                  fillOpacity={isHovered ? 1 : 0.92}
                />
              </g>
            );
          })}

          {/* Interactive Crosshair Hairlines + Live Cursor Price Tag */}
          {hoveredCx !== null && cursorY !== null && cursorPx !== null && (
            <g className="pointer-events-none">
              <line
                x1={hoveredCx}
                y1={padTop}
                x2={hoveredCx}
                y2={height - padBot}
                stroke="rgba(255,255,255,0.28)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <line
                x1={padLeft}
                y1={cursorY}
                x2={width - padRight}
                y2={cursorY}
                stroke="rgba(255,255,255,0.28)"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <rect
                x={width - padRight + 3}
                y={cursorY - 8.5}
                width="69"
                height="17"
                rx="3"
                fill="#27272a"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="0.75"
              />
              <text
                x={width - padRight + 8}
                y={cursorY + 3.5}
                fill="#fafafa"
                fontSize="9.5"
                fontWeight="600"
                fontFamily="Geist Mono, monospace"
              >
                {fmtScaled(cursorPx, priceDecimals)}
              </text>
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}
