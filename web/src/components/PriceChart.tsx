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
  label: string;
}

const TIMEFRAMES = ["1m", "5m", "15m", "1H", "4H"] as const;

export function PriceChart({ market, trades, priceDecimals }: PriceChartProps) {
  const [tf, setTf] = useState<(typeof TIMEFRAMES)[number]>("15m");
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [cursorY, setCursorY] = useState<number | null>(null);

  const candles = useMemo<Candle[]>(() => {
    const mid = market.midPrice || market.lastPrice || 2_000_000;
    const tick = Math.max(market.tickSize || 1_000, Math.round(mid * 0.0018));
    const tfScale = tf === "1m" ? 0.55 : tf === "5m" ? 0.8 : tf === "15m" ? 1 : tf === "1H" ? 1.25 : 1.55;
    const chron = [...trades].reverse();
    const out: Candle[] = [];

    // Seed smooth historical candles anchored cleanly toward the latest chain fill
    const seedCount = Math.max(18, 26 - chron.length);
    let prev = Math.round(mid * (1 - 0.0075 * tfScale));
    for (let i = 0; i < seedCount; i++) {
      const wave = Math.sin(i * 0.62 + (market.id === "kBTC-kUSD" ? 1.4 : 0.3));
      const drift = Math.round(((mid - prev) * 0.16 + wave * tick * 1.15 * tfScale));
      const open = prev;
      const close = Math.max(tick, open + drift);
      const wickHi = Math.round(tick * (0.45 + ((i * 7) % 5) * 0.22) * tfScale);
      const wickLo = Math.round(tick * (0.4 + ((i * 11) % 5) * 0.2) * tfScale);
      out.push({
        open,
        close,
        high: Math.max(open, close) + wickHi,
        low: Math.max(tick, Math.min(open, close) - wickLo),
        vol: 4_000_000 + ((i * 1_900_000) % 10_000_000),
        label: `-${seedCount - i}`,
      });
      prev = close;
    }

    // Append real on-chain trade fills smoothly without artificial outlier spikes
    for (const tr of chron) {
      const open = prev;
      const close = tr.price;
      const spread = Math.max(Math.round(Math.abs(close - open) * 0.35), tick);
      out.push({
        open,
        close,
        high: Math.max(open, close) + spread,
        low: Math.max(tick, Math.min(open, close) - spread),
        vol: Math.max(tr.baseQty, 2_000_000),
        label: `#${tr.height}`,
      });
      prev = close;
    }
    return out.slice(-28);
  }, [market.id, market.midPrice, market.lastPrice, market.tickSize, trades, tf]);

  const activeCandle = hoverIdx !== null && candles[hoverIdx] ? candles[hoverIdx] : candles[candles.length - 1];
  const activeBull = activeCandle ? activeCandle.close >= activeCandle.open : true;

  const width = 760;
  const height = 340;
  const padLeft = 10;
  const padRight = 76;
  const padTop = 16;
  const padBot = 24;
  const volH = 44;
  const chartH = height - padTop - padBot - volH - 10;
  const plotW = width - padLeft - padRight;

  const rawMin = Math.min(...candles.map((c) => c.low), market.twap || Infinity);
  const rawMax = Math.max(...candles.map((c) => c.high), market.twap || 0);
  const rawSpan = Math.max(1, rawMax - rawMin);
  const minPx = Math.max(1, Math.round(rawMin - rawSpan * 0.06));
  const maxPx = Math.round(rawMax + rawSpan * 0.06);
  const span = Math.max(1, maxPx - minPx);
  const maxVol = Math.max(...candles.map((c) => c.vol), 1);

  const yOf = (px: number) => padTop + chartH - ((px - minPx) / span) * chartH;
  const pxOf = (y: number) => Math.round(maxPx - ((y - padTop) / chartH) * span);
  const stepX = plotW / Math.max(1, candles.length);
  const candleW = Math.max(6, Math.min(13, stepX * 0.58));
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

  return (
    <div className="flex h-full flex-col bg-[#0b0b0d]">
      {/* Sub-toolbar: Timeframes + Live / Hovered OHLCV Readout */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTf(item)}
              className={`rounded px-2 py-0.5 font-mono-num transition ${
                tf === item ? "bg-white/[0.14] font-semibold text-white" : "text-[#787880] hover:text-white"
              }`}
            >
              {item}
            </button>
          ))}
          <span className="ml-2 hidden text-white/15 sm:inline">|</span>
          <span className="ml-1 hidden font-mono-num text-[10px] text-[#a1a1aa] sm:inline">TWAP</span>
        </div>

        {activeCandle && (
          <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-[10px] text-[#787880]">
            {hoverIdx !== null && (
              <span className="rounded bg-white/[0.08] px-1.5 py-0.5 text-[9.5px] text-white">
                {activeCandle.label}
              </span>
            )}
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
          aria-label={`${market.id} candlestick chart`}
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

          {/* Vertical subtle grid lines */}
          {[0.2, 0.4, 0.6, 0.8].map((f) => {
            const vx = padLeft + plotW * f;
            return (
              <line
                key={f}
                x1={vx}
                y1={padTop}
                x2={vx}
                y2={height - padBot}
                stroke="rgba(255,255,255,0.03)"
                strokeWidth="1"
              />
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
              <g key={i}>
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
              <rect x={width - padRight + 3} y={cursorY - 8.5} width="69" height="17" rx="3" fill="#27272a" stroke="rgba(255,255,255,0.35)" strokeWidth="0.75" />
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

          <text x={padLeft + 2} y={height - 6} fill="#52525b" fontSize="9.5" fontFamily="Geist Mono, monospace">
            KESTREL · GNO.LAND ONYX-1 CLOB
          </text>
        </svg>
      </div>
    </div>
  );
}
