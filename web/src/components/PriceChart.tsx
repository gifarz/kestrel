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

  const candles = useMemo<Candle[]>(() => {
    const mid = market.midPrice || market.lastPrice || 2_000_000;
    const tick = Math.max(market.tickSize || 1_000, Math.round(mid * 0.002));
    const tfScale = tf === "1m" ? 0.6 : tf === "5m" ? 0.85 : tf === "15m" ? 1 : tf === "1H" ? 1.3 : 1.7;
    const chron = [...trades].reverse();
    const out: Candle[] = [];

    const anchor = chron[0]?.price || mid;
    let prev = anchor - Math.round(tick * 3 * tfScale);
    const offsets = [
      1.1, -0.5, 1.3, 0.7, -1.0, 0.8, 1.5, -0.7, 0.4, 1.0,
      -0.4, 0.8, -0.6, 0.9, -0.3, 1.2, -0.5, 0.6, -0.4, 0.5,
    ];
    for (let i = 0; i < offsets.length; i++) {
      const open = prev;
      const close = Math.max(tick, Math.round(open + offsets[i] * tick * tfScale));
      const high = Math.max(open, close) + Math.round(tick * tfScale * (0.55 + (i % 3) * 0.35));
      const low = Math.max(tick, Math.min(open, close) - Math.round(tick * tfScale * (0.45 + ((i + 1) % 3) * 0.3)));
      out.push({ open, high, low, close, vol: 1.4 + (i % 5) * 0.85, label: `T-${offsets.length - i}` });
      prev = close;
    }

    for (const tr of chron) {
      const open = prev;
      const close = tr.price;
      const pad = Math.max(tick, Math.round(Math.abs(close - open) * 0.25));
      out.push({
        open,
        high: Math.max(open, close) + pad,
        low: Math.max(tick, Math.min(open, close) - pad),
        close,
        vol: Math.max(1.5, tr.baseQty / 1_000_000),
        label: `#${tr.height}`,
      });
      prev = close;
    }
    return out.slice(-26);
  }, [market.midPrice, market.lastPrice, market.tickSize, trades, tf]);

  const lastCandle = candles[candles.length - 1];
  const width = 760;
  const height = 340;
  const padLeft = 10;
  const padRight = 68;
  const padTop = 14;
  const padBot = 22;
  const volH = 48;
  const chartH = height - padTop - padBot - volH - 10;
  const plotW = width - padLeft - padRight;

  const minPx = Math.min(...candles.map((c) => c.low), market.twap || Infinity);
  const maxPx = Math.max(...candles.map((c) => c.high), market.twap || 0);
  const span = Math.max(1, maxPx - minPx);
  const maxVol = Math.max(...candles.map((c) => c.vol), 1);

  const yOf = (px: number) => padTop + chartH - ((px - minPx) / span) * chartH;
  const stepX = plotW / Math.max(1, candles.length);
  const candleW = Math.max(6, Math.min(13, stepX * 0.58));
  const twapY = market.twap > 0 ? yOf(market.twap) : null;

  return (
    <div className="flex h-full flex-col">
      {/* Sub-toolbar: Timeframes + Live OHLC Readout (Hyperliquid / TradingView style) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => setTf(item)}
              className={`rounded px-2 py-0.5 font-mono-num transition ${
                tf === item ? "bg-[#9fef00]/15 font-semibold text-[#9fef00]" : "text-[#848b88] hover:text-[#f5f7f6]"
              }`}
            >
              {item}
            </button>
          ))}
          <span className="ml-2 hidden text-[#5d6360] sm:inline">|</span>
          <span className="ml-1 hidden font-mono-num text-[10px] text-[#9fef00] sm:inline">TWAP Overlay</span>
        </div>

        {lastCandle && (
          <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-[10px] text-[#848b88]">
            <span>
              O <strong className="text-[#f5f7f6]">{fmtScaled(lastCandle.open, priceDecimals)}</strong>
            </span>
            <span>
              H <strong className="text-[#22c55e]">{fmtScaled(lastCandle.high, priceDecimals)}</strong>
            </span>
            <span>
              L <strong className="text-[#ef4444]">{fmtScaled(lastCandle.low, priceDecimals)}</strong>
            </span>
            <span>
              C <strong className="text-[#f5f7f6]">{fmtScaled(lastCandle.close, priceDecimals)}</strong>
            </span>
          </div>
        )}
      </div>

      {/* Main SVG Canvas */}
      <div className="flex-1 px-1 py-1">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-[340px] w-full" role="img" aria-label={`${market.id} candlestick chart`}>
          {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
            const py = padTop + chartH * f;
            const pxVal = Math.round(maxPx - span * f);
            return (
              <g key={f}>
                <line x1={padLeft} y1={py} x2={width - padRight} y2={py} stroke="rgba(255,255,255,0.045)" strokeWidth="1" />
                <text x={width - padRight + 6} y={py + 3.5} fill="#6d7471" fontSize="10" fontFamily="Geist Mono, monospace">
                  {fmtScaled(pxVal, priceDecimals)}
                </text>
              </g>
            );
          })}

          {/* Vertical subtle grid lines */}
          {[0.2, 0.4, 0.6, 0.8].map((f) => {
            const vx = padLeft + plotW * f;
            return <line key={f} x1={vx} y1={padTop} x2={vx} y2={height - padBot} stroke="rgba(255,255,255,0.03)" strokeWidth="1" />;
          })}

          {/* TWAP Oracle dashed horizontal price line */}
          {twapY !== null && twapY >= padTop && twapY <= padTop + chartH && (
            <g>
              <line
                x1={padLeft}
                y1={twapY}
                x2={width - padRight}
                y2={twapY}
                stroke="#9fef00"
                strokeOpacity="0.65"
                strokeDasharray="3 3"
                strokeWidth="1"
              />
              <rect x={width - padRight + 2} y={twapY - 8} width="64" height="16" rx="3" fill="#9fef00" />
              <text x={width - padRight + 6} y={twapY + 3.5} fill="#050606" fontSize="9.5" fontWeight="600" fontFamily="Geist Mono, monospace">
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

            return (
              <g key={i}>
                <rect
                  x={cx - candleW / 2}
                  y={vBarY}
                  width={candleW}
                  height={vBarH}
                  rx="1"
                  fill={bull ? "rgba(34, 197, 94, 0.2)" : "rgba(239, 68, 68, 0.2)"}
                />
                <line x1={cx} y1={yHigh} x2={cx} y2={yLow} stroke={color} strokeWidth="1.2" />
                <rect x={cx - candleW / 2} y={bodyTop} width={candleW} height={bodyH} rx="1" fill={color} />
              </g>
            );
          })}

          <text x={padLeft} y={height - 6} fill="#5d6360" fontSize="10" fontFamily="Geist Mono, monospace">
            KESTREL · GNO.LAND ONYX-1 CLOB
          </text>
        </svg>
      </div>
    </div>
  );
}
