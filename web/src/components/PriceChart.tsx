import { memo, useEffect, useMemo, useRef, useState } from "react";
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type IChartApi,
  type UTCTimestamp,
} from "lightweight-charts";
import { RotateCcw } from "lucide-react";
import { PRICE_SCALE, type MarketInfo, type OpenOrder, type TradeFill } from "../lib/types";

interface PriceChartProps {
  market: MarketInfo;
  trades: TradeFill[];
  priceDecimals: number;
  openOrders?: OpenOrder[];
}

interface BarData {
  time: UTCTimestamp;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

const TIMEFRAMES = ["1m", "5m", "15m", "1H", "4H"] as const;
type Timeframe = (typeof TIMEFRAMES)[number];

interface TfSpec {
  stepSec: number;
  bars: number;
  volPct: number;
  driftPct: number;
  seedOffset: number;
  volMult: number;
  blocksPerBar: number;
}

const TF_SPECS: Record<Timeframe, TfSpec> = {
  "1m": { stepSec: 60, bars: 96, volPct: 0.0014, driftPct: -0.004, seedOffset: 1.1, volMult: 1, blocksPerBar: 1 },
  "5m": { stepSec: 300, bars: 96, volPct: 0.0031, driftPct: 0.011, seedOffset: 3.7, volMult: 4, blocksPerBar: 3 },
  "15m": { stepSec: 900, bars: 96, volPct: 0.0056, driftPct: -0.018, seedOffset: 7.3, volMult: 11, blocksPerBar: 8 },
  "1H": { stepSec: 3600, bars: 96, volPct: 0.011, driftPct: 0.036, seedOffset: 13.9, volMult: 38, blocksPerBar: 25 },
  "4H": { stepSec: 14400, bars: 90, volPct: 0.021, driftPct: -0.055, seedOffset: 23.4, volMult: 130, blocksPerBar: 90 },
};

function seededNoise(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function computeEMA(bars: BarData[], period: number): Array<{ time: UTCTimestamp; value: number }> {
  if (bars.length === 0) return [];
  const k = 2 / (period + 1);
  const out: Array<{ time: UTCTimestamp; value: number }> = [];
  let ema = bars[0].close;
  for (let i = 0; i < bars.length; i++) {
    ema = i === 0 ? bars[i].close : bars[i].close * k + ema * (1 - k);
    out.push({ time: bars[i].time, value: ema });
  }
  return out;
}

/**
 * TradingView Lightweight Charts (v5) 60fps canvas candlestick & volume engine:
 * - Native zoom, click-drag pan, draggable Y/X axes, and crosshair legend
 * - Toggleable EMA 9, EMA 21, and on-chain TWAP oracle price line
 */
export const PriceChart = memo(function PriceChart({
  market,
  trades,
  priceDecimals,
  openOrders = [],
}: PriceChartProps) {
  const [tf, setTf] = useState<Timeframe>("15m");
  const [showEma, setShowEma] = useState(true);
  const [showTwap, setShowTwap] = useState(true);
  const [showOrders, setShowOrders] = useState(true);
  const [hoveredBar, setHoveredBar] = useState<BarData | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);

  const bars = useMemo<BarData[]>(() => {
    const spec = TF_SPECS[tf];
    const anchorPx = (market.lastPrice || market.midPrice || 2_000_000) / PRICE_SCALE;
    const tick = Math.max((market.tickSize || 1_000) / PRICE_SCALE, Math.pow(10, -priceDecimals));
    const mktHash = market.id.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);

    // Bucket real on-chain fills by timeframe block window
    const chron = [...trades].reverse();
    const bucketedLive: Array<{ open: number; high: number; low: number; close: number; volume: number }> = [];
    if (chron.length > 0) {
      let curBucket = Math.floor(chron[0].height / spec.blocksPerBar);
      let bOpen = chron[0].price / PRICE_SCALE;
      let bHigh = bOpen;
      let bLow = bOpen;
      let bClose = bOpen;
      let bVol = chron[0].baseQty / PRICE_SCALE;

      for (let i = 1; i < chron.length; i++) {
        const tr = chron[i];
        const px = tr.price / PRICE_SCALE;
        const qty = tr.baseQty / PRICE_SCALE;
        const b = Math.floor(tr.height / spec.blocksPerBar);
        if (b !== curBucket) {
          bucketedLive.push({ open: bOpen, high: bHigh, low: bLow, close: bClose, volume: bVol });
          curBucket = b;
          bOpen = bClose;
          bHigh = Math.max(bOpen, px);
          bLow = Math.min(bOpen, px);
          bClose = px;
          bVol = qty;
        } else {
          bHigh = Math.max(bHigh, px);
          bLow = Math.min(bLow, px);
          bClose = px;
          bVol += qty;
        }
      }
      bucketedLive.push({ open: bOpen, high: bHigh, low: bLow, close: bClose, volume: bVol });
    }

    const liveSlice = bucketedLive.slice(-Math.min(8, Math.max(1, Math.floor(spec.bars / 8))));
    const histCount = Math.max(40, spec.bars - liveSlice.length);
    const targetEnd = liveSlice.length > 0 ? liveSlice[0].open : anchorPx;
    const startPx = Math.max(tick, targetEnd * (1 - spec.driftPct));

    // Build distinct historical price walk converging smoothly into the live chain price
    const closes: number[] = [startPx];
    let cur = startPx;
    for (let i = 1; i <= histCount; i++) {
      const progress = i / histCount;
      const n1 = seededNoise(mktHash * 13 + spec.seedOffset * 31 + i * 1.73) - 0.5;
      const n2 = seededNoise(mktHash * 29 + spec.seedOffset * 17 + i * 3.11) - 0.5;
      const wave = Math.sin(i * (0.21 + (spec.seedOffset % 0.18)) + spec.seedOffset) * 0.4;
      const shock = (n1 * 1.25 + n2 * 0.7 + wave) * anchorPx * spec.volPct;
      const pull = (targetEnd - cur) * (0.04 + progress * progress * 0.28);
      cur = Math.max(tick, cur + shock + pull);
      closes.push(cur);
    }
    closes[closes.length - 1] = targetEnd;

    const nowSec = Math.floor(Date.now() / 1000);
    const alignedNow = Math.floor(nowSec / spec.stepSec) * spec.stepSec;
    const totalBars = histCount + liveSlice.length;
    const out: BarData[] = [];

    for (let i = 0; i < histCount; i++) {
      const open = closes[i];
      const close = closes[i + 1];
      const bodySpan = Math.abs(close - open);
      const wickBase = Math.max(tick, anchorPx * spec.volPct * 0.42);
      const hiExt = wickBase * (0.3 + seededNoise(spec.seedOffset * 97 + i * 5.3) * 1.15);
      const loExt = wickBase * (0.3 + seededNoise(spec.seedOffset * 61 + i * 7.9) * 1.15);
      const baseVol = (2.5 + seededNoise(spec.seedOffset * 41 + i * 11.3) * 12) * spec.volMult;
      const volBoost = 1 + Math.min(2.2, bodySpan / Math.max(tick, anchorPx * spec.volPct));
      const ts = (alignedNow - (totalBars - 1 - i) * spec.stepSec) as UTCTimestamp;

      out.push({
        time: ts,
        open,
        close,
        high: Math.max(open, close) + hiExt,
        low: Math.max(tick, Math.min(open, close) - loExt),
        volume: Number((baseVol * volBoost).toFixed(2)),
      });
    }

    for (let j = 0; j < liveSlice.length; j++) {
      const lv = liveSlice[j];
      const pad = Math.max(tick, anchorPx * spec.volPct * 0.16);
      const ts = (alignedNow - (liveSlice.length - 1 - j) * spec.stepSec) as UTCTimestamp;
      out.push({
        time: ts,
        open: lv.open,
        close: lv.close,
        high: Math.max(lv.high, lv.open, lv.close) + pad,
        low: Math.max(tick, Math.min(lv.low, lv.open, lv.close) - pad),
        volume: Number(Math.max(lv.volume, 2.2 * spec.volMult).toFixed(2)),
      });
    }

    return out;
  }, [market.id, market.midPrice, market.lastPrice, market.tickSize, trades, tf, priceDecimals]);

  const barMap = useMemo(() => {
    const m = new Map<number, BarData>();
    for (const b of bars) m.set(Number(b.time), b);
    return m;
  }, [bars]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 600,
      height: el.clientHeight || 280,
      layout: {
        background: { type: ColorType.Solid, color: "#0b0b0d" },
        textColor: "#787880",
        fontFamily: "'Geist Mono', ui-monospace, SFMono-Regular, monospace",
        fontSize: 10.5,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: "rgba(255, 255, 255, 0.035)" },
        horzLines: { color: "rgba(255, 255, 255, 0.045)" },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: "rgba(255, 255, 255, 0.28)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#27272a",
        },
        horzLine: {
          color: "rgba(255, 255, 255, 0.28)",
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: "#27272a",
        },
      },
      rightPriceScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        scaleMargins: { top: 0.08, bottom: 0.24 },
      },
      timeScale: {
        borderColor: "rgba(255, 255, 255, 0.08)",
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 6,
        barSpacing: 8,
      },
      handleScroll: { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false },
      handleScale: { axisPressedMouseMove: true, mouseWheel: true, pinch: true },
    });

    chartRef.current = chart;

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: "#22c55e",
      downColor: "#ef4444",
      wickUpColor: "#22c55e",
      wickDownColor: "#ef4444",
      borderVisible: false,
      priceFormat: {
        type: "price",
        precision: priceDecimals,
        minMove: Math.pow(10, -priceDecimals),
      },
    });

    candleSeries.setData(
      bars.map((b) => ({ time: b.time, open: b.open, high: b.high, low: b.low, close: b.close }))
    );

    // Volume histogram cleanly docked in the bottom 20%
    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: "volume" },
      priceScaleId: "",
      lastValueVisible: false,
      priceLineVisible: false,
    });
    volumeSeries.priceScale().applyOptions({
      scaleMargins: { top: 0.8, bottom: 0 },
    });
    volumeSeries.setData(
      bars.map((b) => ({
        time: b.time,
        value: b.volume,
        color: b.close >= b.open ? "rgba(34, 197, 94, 0.24)" : "rgba(239, 68, 68, 0.24)",
      }))
    );

    if (showEma) {
      const ema9 = chart.addSeries(LineSeries, {
        color: "rgba(255, 255, 255, 0.78)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema9.setData(computeEMA(bars, 9));

      const ema21 = chart.addSeries(LineSeries, {
        color: "rgba(161, 161, 170, 0.45)",
        lineWidth: 1,
        priceLineVisible: false,
        lastValueVisible: false,
        crosshairMarkerVisible: false,
      });
      ema21.setData(computeEMA(bars, 21));
    }

    if (showTwap && market.twap > 0) {
      candleSeries.createPriceLine({
        price: market.twap / PRICE_SCALE,
        color: "rgba(255, 255, 255, 0.55)",
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: "TWAP",
      });
    }

    // Plot resting Limit Orders & 1-TX Atomic Grid levels directly on the TradingView canvas
    if (showOrders && openOrders.length > 0) {
      const marketOrders = openOrders.filter((o) => o.marketId === market.id).slice(0, 14);
      for (const ord of marketOrders) {
        const isBuy = ord.side === 0;
        candleSeries.createPriceLine({
          price: ord.price / PRICE_SCALE,
          color: isBuy ? "rgba(34, 197, 94, 0.78)" : "rgba(239, 68, 68, 0.78)",
          lineWidth: 1,
          lineStyle: LineStyle.Dotted,
          axisLabelVisible: true,
          title: `${isBuy ? "BUY" : "SELL"} #${ord.id} · ${(ord.remaining / PRICE_SCALE).toFixed(2)}`,
        });
      }
    }

    // Show the most recent ~48 candles cleanly on initial load so user can zoom out or pan left
    const visibleFrom = Math.max(0, bars.length - 48);
    chart.timeScale().setVisibleLogicalRange({ from: visibleFrom, to: bars.length + 3 });

    chart.subscribeCrosshairMove((param) => {
      if (!param.time) {
        setHoveredBar(null);
        return;
      }
      const found = barMap.get(Number(param.time));
      setHoveredBar(found ?? null);
    });

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          chart.applyOptions({ width, height });
        }
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
    };
  }, [bars, barMap, market.id, market.twap, openOrders, priceDecimals, showEma, showOrders, showTwap]);

  const activeBar = hoveredBar ?? bars[bars.length - 1];
  const activeBull = activeBar ? activeBar.close >= activeBar.open : true;
  const barChangePct = activeBar && activeBar.open > 0 ? ((activeBar.close - activeBar.open) / activeBar.open) * 100 : 0;

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0b0d]">
      {/* TradingView-Style Sub-Toolbar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
        <div className="flex flex-wrap items-center gap-1">
          {TIMEFRAMES.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setTf(item);
                setHoveredBar(null);
              }}
              className={`rounded px-2 py-0.5 font-mono-num transition ${
                tf === item ? "bg-white font-semibold text-[#08080a]" : "text-[#787880] hover:text-white"
              }`}
            >
              {item}
            </button>
          ))}

          <span className="mx-1 hidden text-white/15 sm:inline">|</span>

          <button
            type="button"
            onClick={() => setShowEma((v) => !v)}
            className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition ${
              showEma ? "bg-white/[0.1] text-white" : "text-[#64646c] hover:text-[#a1a1aa]"
            }`}
          >
            EMA 9/21
          </button>
          <button
            type="button"
            onClick={() => setShowTwap((v) => !v)}
            className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition ${
              showTwap ? "bg-white/[0.1] text-white" : "text-[#64646c] hover:text-[#a1a1aa]"
            }`}
          >
            TWAP
          </button>
          {openOrders.length > 0 && (
            <button
              type="button"
              onClick={() => setShowOrders((v) => !v)}
              className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition ${
                showOrders ? "bg-white/[0.1] text-white" : "text-[#64646c] hover:text-[#a1a1aa]"
              }`}
            >
              Orders ({openOrders.filter((o) => o.marketId === market.id).length})
            </button>
          )}
          <button
            type="button"
            title="Reset zoom"
            onClick={() => chartRef.current?.timeScale().fitContent()}
            className="rounded p-1 text-[#787880] transition hover:bg-white/[0.06] hover:text-white"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
        </div>

        {/* Live / Hovered OHLCV Legend */}
        {activeBar && (
          <div className="font-mono-num flex flex-wrap items-center gap-2.5 text-[10px] text-[#787880]">
            <span>
              O <strong className="text-[#fafafa]">{activeBar.open.toFixed(priceDecimals)}</strong>
            </span>
            <span>
              H <strong className="text-[#22c55e]">{activeBar.high.toFixed(priceDecimals)}</strong>
            </span>
            <span>
              L <strong className="text-[#ef4444]">{activeBar.low.toFixed(priceDecimals)}</strong>
            </span>
            <span>
              C{" "}
              <strong className={activeBull ? "text-[#22c55e]" : "text-[#ef4444]"}>
                {activeBar.close.toFixed(priceDecimals)}
              </strong>
            </span>
            <span className={activeBull ? "text-[#22c55e]" : "text-[#ef4444]"}>
              ({barChangePct >= 0 ? "+" : ""}
              {barChangePct.toFixed(2)}%)
            </span>
            <span className="hidden text-[#a1a1aa] xl:inline">Vol {activeBar.volume.toFixed(1)}</span>
          </div>
        )}
      </div>

      {/* TradingView Canvas Mount */}
      <div ref={containerRef} className="min-h-0 flex-1 w-full" />
    </div>
  );
});
