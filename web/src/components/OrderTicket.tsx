import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, ExternalLink, Grid3x3, Landmark, Minus, Plus, Sparkles, Wallet, Zap } from "lucide-react";
import { ONYX_FAUCET_URL } from "../lib/gnoClient";
import { estimateGridRequirements } from "../lib/preflight";
import {
  PRICE_SCALE,
  assetLabel,
  fmtScaled,
  type ConnectionMode,
  type MarketInfo,
  type OrderSide,
  type OrderTIF,
  type OrderbookData,
  type UserState,
  type VolHookRegime,
} from "../lib/types";

export interface GridPreset {
  lower: string;
  upper: string;
  levels: string;
  qty: string;
  nonce: number;
}

interface OrderTicketProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  userState: UserState;
  volRegime: VolHookRegime;
  selectedPrice: number | null;
  gridPreset?: GridPreset | null;
  priceDecimals: number;
  busy: boolean;
  mode: ConnectionMode;
  chainId?: string;
  adenaConnected: boolean;
  nativeUgnot?: number | null;
  onConnectAdena: () => void;
  onSwitchToSim: () => void;
  onOpenVault: () => void;
  onPlaceLimit: (side: OrderSide, priceScaled: number, qtyScaled: number, tif: OrderTIF) => Promise<void>;
  onPlaceMarket: (side: OrderSide, qtyScaled: number) => Promise<void>;
  onPlaceGrid: (lowerScaled: number, upperScaled: number, levels: number, qtyScaled: number) => Promise<void>;
}

type TicketTab = "limit" | "market" | "grid";

function sanitizeDecimal(raw: string): string {
  const normalized = raw.replace(",", ".").replace(/[^0-9.]/g, "");
  const parts = normalized.split(".");
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : normalized;
}

/**
 * Institutional spot CLOB execution ticket:
 * - Spot-accurate Buy/Sell controls & locale-safe decimal inputs with tick steppers
 * - Honest Connect Adena vs 1-click Instant Sandbox onboarding
 * - Live Grid capital requirement calculator
 */
export function OrderTicket({
  market,
  orderbook,
  userState,
  volRegime,
  selectedPrice,
  gridPreset,
  priceDecimals,
  busy,
  mode,
  chainId = "onyx-1",
  adenaConnected,
  nativeUgnot = null,
  onConnectAdena,
  onSwitchToSim,
  onOpenVault,
  onPlaceLimit,
  onPlaceMarket,
  onPlaceGrid,
}: OrderTicketProps) {
  const [tab, setTab] = useState<TicketTab>("limit");
  const [side, setSide] = useState<OrderSide>(0);
  const [tif, setTif] = useState<OrderTIF>(0);
  const [priceInput, setPriceInput] = useState("");
  const [qtyInput, setQtyInput] = useState("5");

  const [gridLower, setGridLower] = useState("");
  const [gridUpper, setGridUpper] = useState("");
  const [gridLevels, setGridLevels] = useState("6");
  const [gridQty, setGridQty] = useState("2");

  const baseSym = assetLabel(market.baseAsset);
  const quoteSym = assetLabel(market.quoteAsset);

  useEffect(() => {
    const ref = selectedPrice || market.midPrice || market.lastPrice;
    if (ref > 0) {
      setPriceInput((ref / PRICE_SCALE).toFixed(priceDecimals));
      setGridLower(((ref * 0.95) / PRICE_SCALE).toFixed(priceDecimals));
      setGridUpper(((ref * 1.05) / PRICE_SCALE).toFixed(priceDecimals));
    }
    if (!selectedPrice) {
      setQtyInput(market.id === "kBTC-kUSD" ? "0.02" : "5");
      setGridQty(market.id === "kBTC-kUSD" ? "0.01" : "2");
    }
  }, [market.id, market.midPrice, market.lastPrice, selectedPrice, priceDecimals]);

  // Apply AI Copilot 1-click grid preset when triggered
  useEffect(() => {
    if (!gridPreset) return;
    setTab("grid");
    setGridLower(gridPreset.lower);
    setGridUpper(gridPreset.upper);
    setGridLevels(gridPreset.levels);
    setGridQty(gridPreset.qty);
  }, [gridPreset]);

  const baseAvail = userState.balances[market.baseAsset]?.available ?? 0;
  const baseLocked = userState.balances[market.baseAsset]?.locked ?? 0;
  const quoteAvail = userState.balances[market.quoteAsset]?.available ?? 0;
  const quoteLocked = userState.balances[market.quoteAsset]?.locked ?? 0;

  const parsedPrice = Math.round((parseFloat(priceInput) || 0) * PRICE_SCALE);
  const alignedPrice = market.tickSize > 0 ? Math.round(parsedPrice / market.tickSize) * market.tickSize : parsedPrice;
  const parsedQty = Math.round((parseFloat(qtyInput) || 0) * PRICE_SCALE);
  const effectivePx = tab === "market" ? (side === 0 ? market.bestAsk || market.midPrice : market.bestBid || market.midPrice) : alignedPrice;
  const estNotional = Math.floor((effectivePx * parsedQty) / PRICE_SCALE);
  const refPxForPct =
    tab === "limit"
      ? parsedPrice || alignedPrice || market.midPrice || market.lastPrice
      : effectivePx || market.midPrice || market.lastPrice;
  const maxOrderBaseScaled =
    side === 1
      ? baseAvail
      : refPxForPct > 0 && quoteAvail > 0
        ? Math.floor((quoteAvail * 0.995 * PRICE_SCALE) / refPxForPct)
        : 0;
  const computedPctFloat =
    maxOrderBaseScaled > 0 && parsedQty > 0
      ? Math.min(100, Math.max(0, (parsedQty / maxOrderBaseScaled) * 100))
      : 0;
  const computedPct = Math.round(computedPctFloat);
  const pctLabel =
    computedPctFloat > 0 && computedPctFloat < 1
      ? `${computedPctFloat.toFixed(1)}%`
      : `${computedPct}%`;

  // Real L2 Book Walk: compute exact Avg Fill Price, Price Impact %, and Maker vs Taker role
  const executionPreview = useMemo(() => {
    const isBuy = side === 0;
    const levels = isBuy ? orderbook.asks : orderbook.bids;
    const topPx = isBuy ? orderbook.bestAsk : orderbook.bestBid;
    const isCrossing =
      tab === "market" ||
      (tab === "limit" &&
        tif !== 3 &&
        topPx > 0 &&
        (isBuy ? alignedPrice >= topPx : alignedPrice <= topPx));

    if (!isCrossing || parsedQty <= 0 || levels.length === 0) {
      return {
        role: "MAKER" as const,
        avgFillPx: alignedPrice || market.midPrice,
        impactPct: 0,
        feeBps: volRegime.makerFeeBps,
      };
    }

    let rem = parsedQty;
    let totalQuote = 0;
    let filled = 0;
    for (const lvl of levels) {
      if (tab === "limit" && (isBuy ? lvl.price > alignedPrice : lvl.price < alignedPrice)) break;
      const take = Math.min(rem, lvl.qty);
      totalQuote += (take * lvl.price) / PRICE_SCALE;
      filled += take;
      rem -= take;
      if (rem <= 0) break;
    }

    const avgFillPx = filled > 0 ? Math.round((totalQuote * PRICE_SCALE) / filled) : topPx || market.midPrice;
    const refPx = market.midPrice || topPx || 1;
    const impactPct = refPx > 0 ? (Math.abs(avgFillPx - refPx) / refPx) * 100 : 0;
    return {
      role: "TAKER" as const,
      avgFillPx,
      impactPct,
      feeBps: volRegime.takerFeeBps,
    };
  }, [side, orderbook.asks, orderbook.bids, orderbook.bestAsk, orderbook.bestBid, tab, tif, alignedPrice, parsedQty, market.midPrice, volRegime.makerFeeBps, volRegime.takerFeeBps]);

  const stepPrice = (dir: -1 | 1) => {
    const tick = Math.max(market.tickSize || 1_000, 1);
    const base = alignedPrice || market.midPrice || market.lastPrice;
    const next = Math.max(tick, base + dir * tick);
    setPriceInput((next / PRICE_SCALE).toFixed(priceDecimals));
  };

  const applyPct = (pctInt: number) => {
    const pct = pctInt / 100;
    const px = effectivePx || market.midPrice || market.lastPrice;
    if (side === 0) {
      if (px <= 0 || quoteAvail <= 0) return;
      const maxBase = ((quoteAvail * 0.995) / px) * pct;
      setQtyInput(maxBase.toFixed(market.id === "kBTC-kUSD" ? 4 : 2));
    } else {
      if (baseAvail <= 0) return;
      const amt = (baseAvail / PRICE_SCALE) * pct;
      setQtyInput(amt.toFixed(market.id === "kBTC-kUSD" ? 4 : 2));
    }
  };

  // Grid capital estimation (mirrors dex.PlaceGridOrders tick & side logic)
  const parsedGridLo = Math.round((parseFloat(gridLower) || 0) * PRICE_SCALE);
  const parsedGridHi = Math.round((parseFloat(gridUpper) || 0) * PRICE_SCALE);
  const parsedGridLvls = Math.min(20, Math.max(2, parseInt(gridLevels, 10) || 6));
  const parsedGridQty = Math.round((parseFloat(gridQty) || 0) * PRICE_SCALE);
  const gridEst = useMemo(
    () =>
      estimateGridRequirements(
        parsedGridLo,
        parsedGridHi,
        parsedGridLvls,
        parsedGridQty,
        market.midPrice || market.lastPrice,
        market.tickSize
      ),
    [parsedGridLo, parsedGridHi, parsedGridLvls, parsedGridQty, market.midPrice, market.lastPrice, market.tickSize]
  );
  const bidLevels = gridEst.bidLevels;
  const askLevels = gridEst.askLevels;
  const reqGridQuote = gridEst.reqQuote;
  const reqGridBase = gridEst.reqBase;
  const gridHasQuote = quoteAvail >= reqGridQuote;
  const gridHasBase = baseAvail >= reqGridBase;
  const gridStorageShort =
    mode === "live" && adenaConnected && nativeUgnot !== null && nativeUgnot < gridEst.estStorageUgnot + 1_000_000;

  const needsWalletToSign = mode === "live" && !adenaConnected;
  const isMainnet = mode === "live" && chainId === "gnoland-1";

  // Spot order pre-flight validation
  const spotEmptyBook =
    tab === "market" && (side === 0 ? orderbook.asks.length === 0 : orderbook.bids.length === 0);
  const spotQuoteShort = !needsWalletToSign && parsedQty > 0 && side === 0 && quoteAvail < estNotional;
  const spotBaseShort = !needsWalletToSign && parsedQty > 0 && side === 1 && baseAvail < parsedQty;
  const spotPreflightIssue =
    spotEmptyBook
      ? `No resting ${side === 0 ? "asks" : "bids"} on this book to fill a Market order. Switch to Limit or Grid.`
      : spotQuoteShort
        ? `Insufficient Vault ${quoteSym}: need ${fmtScaled(estNotional, 2)}, have ${fmtScaled(quoteAvail, 2)} free (short ${fmtScaled(estNotional - quoteAvail, 2)}).`
        : spotBaseShort
          ? `Insufficient Vault ${baseSym}: need ${fmtScaled(parsedQty, 4)}, have ${fmtScaled(baseAvail, 4)} free (short ${fmtScaled(parsedQty - baseAvail, 4)}).`
          : null;

  // Grid pre-flight validation
  const gridIssues: string[] = [];
  if (!needsWalletToSign && parsedGridQty > 0) {
    if (!gridHasQuote) {
      gridIssues.push(
        `Short ${fmtScaled(reqGridQuote - quoteAvail, 2)} ${quoteSym} in Escrow Vault (need ~${fmtScaled(reqGridQuote, 2)}, free ${fmtScaled(quoteAvail, 2)}).`
      );
    }
    if (!gridHasBase) {
      gridIssues.push(
        `Short ${fmtScaled(reqGridBase - baseAvail, 4)} ${baseSym} in Escrow Vault (need ${fmtScaled(reqGridBase, 4)}, free ${fmtScaled(baseAvail, 4)}${
          baseLocked > 0 ? ` — ${fmtScaled(baseLocked, 4)} locked in open orders` : ""
        }).`
      );
    }
    if (gridStorageShort && nativeUgnot !== null) {
      gridIssues.push(
        `Adena wallet needs ~${fmtScaled(gridEst.estStorageUgnot + 1_000_000, 2)} GNOT native for refundable storage + gas (have ${fmtScaled(nativeUgnot, 2)} GNOT).`
      );
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (needsWalletToSign) {
      onConnectAdena();
      return;
    }
    if (tab === "limit") {
      await onPlaceLimit(side, alignedPrice, parsedQty, tif);
    } else if (tab === "market") {
      await onPlaceMarket(side, parsedQty);
    } else {
      const lo = market.tickSize > 0 ? Math.round(parsedGridLo / market.tickSize) * market.tickSize : parsedGridLo;
      const hi = market.tickSize > 0 ? Math.round(parsedGridHi / market.tickSize) * market.tickSize : parsedGridHi;
      await onPlaceGrid(lo, hi, parsedGridLvls, parsedGridQty);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#0b0b0d]">
      {/* Scrollable Order Form (block flow inside overflow-y-auto prevents flex-squish on Buy/Sell) */}
      <form onSubmit={handleSubmit} className="min-h-0 flex-1 overflow-y-auto p-3">
        {/* Top Mode Tabs */}
        <div className="mb-2.5 grid grid-cols-3 border-b border-white/[0.08] text-xs font-medium">
          <button
            type="button"
            onClick={() => setTab("market")}
            className={`border-b-2 pb-2 transition ${
              tab === "market" ? "border-white text-white" : "border-transparent text-[#787880] hover:text-white"
            }`}
          >
            Market
          </button>
          <button
            type="button"
            onClick={() => setTab("limit")}
            className={`border-b-2 pb-2 transition ${
              tab === "limit" ? "border-white text-white" : "border-transparent text-[#787880] hover:text-white"
            }`}
          >
            Limit
          </button>
          <button
            type="button"
            onClick={() => setTab("grid")}
            className={`flex items-center justify-center gap-1 border-b-2 pb-2 transition ${
              tab === "grid" ? "border-white text-white" : "border-transparent text-[#787880] hover:text-white"
            }`}
          >
            <Grid3x3 className="h-3 w-3" /> Grid
          </button>
        </div>

        {tab !== "grid" ? (
          <>
            {/* Spot-Accurate Buy / Sell Toggle */}
            <div className="mb-2.5 grid grid-cols-2 rounded-md border border-white/[0.08] bg-[#131317] p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setSide(0)}
                className={`rounded py-1.5 transition ${
                  side === 0 ? "bg-[#22c55e] text-[#08080a]" : "text-[#8e8e96] hover:text-white"
                }`}
              >
                Buy {baseSym}
              </button>
              <button
                type="button"
                onClick={() => setSide(1)}
                className={`rounded py-1.5 transition ${
                  side === 1 ? "bg-[#ef4444] text-white" : "text-[#8e8e96] hover:text-white"
                }`}
              >
                Sell {baseSym}
              </button>
            </div>

            {/* Available to Trade */}
            <div className="mb-2 flex items-center justify-between text-[11px]">
              <span className="text-[#787880]">Available</span>
              <span className="font-mono-num text-[#fafafa]">
                {side === 0 ? `${fmtScaled(quoteAvail, 2)} ${quoteSym}` : `${fmtScaled(baseAvail, 4)} ${baseSym}`}
              </span>
            </div>

            {/* Limit Price with Bid / Mid / Ask pills & +/- tick steppers */}
            {tab === "limit" && (
              <div className="mb-2.5">
                <div className="mb-1 flex items-center justify-between text-[11px] text-[#787880]">
                  <span>Price ({quoteSym})</span>
                  <div className="flex items-center gap-1.5 font-mono-num text-[10px]">
                    <button
                      type="button"
                      onClick={() => market.bestBid > 0 && setPriceInput((market.bestBid / PRICE_SCALE).toFixed(priceDecimals))}
                      className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[#22c55e] transition hover:bg-white/[0.1]"
                    >
                      Bid
                    </button>
                    <button
                      type="button"
                      onClick={() => market.midPrice > 0 && setPriceInput((market.midPrice / PRICE_SCALE).toFixed(priceDecimals))}
                      className="rounded bg-white/[0.08] px-1.5 py-0.5 font-medium text-white transition hover:bg-white/[0.15]"
                    >
                      Mid
                    </button>
                    <button
                      type="button"
                      onClick={() => market.bestAsk > 0 && setPriceInput((market.bestAsk / PRICE_SCALE).toFixed(priceDecimals))}
                      className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[#ef4444] transition hover:bg-white/[0.1]"
                    >
                      Ask
                    </button>
                  </div>
                </div>
                <div className="flex items-center overflow-hidden rounded-md border border-white/[0.1] bg-[#08080a] focus-within:border-white/50">
                  <button
                    type="button"
                    aria-label="Decrease price by 1 tick"
                    onClick={() => stepPrice(-1)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center border-r border-white/[0.08] text-[#8e8e96] transition hover:bg-white/[0.05] hover:text-white"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={priceInput}
                    onChange={(e) => setPriceInput(sanitizeDecimal(e.target.value))}
                    className="font-mono-num h-8 w-full bg-transparent px-2.5 text-center text-xs text-white outline-none"
                    required
                  />
                  <button
                    type="button"
                    aria-label="Increase price by 1 tick"
                    onClick={() => stepPrice(1)}
                    className="flex h-8 w-8 shrink-0 items-center justify-center border-l border-white/[0.08] text-[#8e8e96] transition hover:bg-white/[0.05] hover:text-white"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}

            {/* Size Input */}
            <div className="mb-2">
              <div className="mb-1 flex items-center justify-between text-[11px] text-[#787880]">
                <span>Size</span>
                <span className="font-mono-num text-[10px] text-[#a1a1aa]">
                  {parsedQty > 0
                    ? `${pctLabel} · ≈ ${fmtScaled(estNotional, 2)} ${quoteSym}`
                    : baseSym}
                </span>
              </div>
              <div className="relative">
                <input
                  type="text"
                  inputMode="decimal"
                  value={qtyInput}
                  onChange={(e) => setQtyInput(sanitizeDecimal(e.target.value))}
                  className="font-mono-num h-8 w-full rounded-md border border-white/[0.1] bg-[#08080a] px-2.5 pr-12 text-xs text-white outline-none focus:border-white/50"
                  required
                />
                <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-[10px] text-[#71717a]">
                  {baseSym}
                </span>
              </div>
            </div>

            {/* Size Slider + Quick Marks */}
            <div className="mb-2.5">
              <input
                type="range"
                min={0}
                max={100}
                step={0.1}
                value={computedPctFloat}
                onChange={(e) => applyPct(parseFloat(e.target.value))}
                aria-label="Order size percentage"
                style={{
                  background: `linear-gradient(to right, #ffffff 0%, #ffffff ${computedPctFloat}%, #222228 ${computedPctFloat}%, #222228 100%)`,
                }}
                className="h-1 w-full cursor-pointer appearance-none rounded-lg accent-white"
              />
              <div className="mt-1 flex justify-between font-mono-num text-[10px] text-[#71717a]">
                {[0, 25, 50, 75, 100].map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => applyPct(v)}
                    className={`transition hover:text-white ${computedPct === v && v > 0 ? "font-semibold text-white" : ""}`}
                  >
                    {v}%
                  </button>
                ))}
              </div>
            </div>

            {/* TIF Selector */}
            {tab === "limit" && (
              <div className="mb-3 flex items-center justify-between text-[11px]">
                <span className="text-[#787880]">Time in Force</span>
                <div className="flex gap-1">
                  {(
                    [
                      [0, "GTC"],
                      [1, "IOC"],
                      [2, "FOK"],
                      [3, "ALO"],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => setTif(val)}
                      className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition ${
                        tif === val
                          ? "bg-white text-[#08080a] font-semibold"
                          : "bg-white/[0.05] text-[#8e8e96] hover:text-white"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Primary CTA: Honest Onboarding when in Live Mode without Adena */}
            {spotPreflightIssue && (
              <div className="mb-2.5 flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-2 text-[10.5px] leading-snug text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div className="flex-1">
                  <p>{spotPreflightIssue}</p>
                  {(spotQuoteShort || spotBaseShort) && (
                    <button
                      type="button"
                      onClick={onOpenVault}
                      className="mt-1 inline-flex items-center gap-1 font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                    >
                      {isMainnet ? "Open Deposit / Vault ↗" : "Open Deposit / Faucet ↗"}
                    </button>
                  )}
                </div>
              </div>
            )}

            {needsWalletToSign ? (
              <div className="space-y-2">
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-white py-2 text-xs font-semibold text-[#08080a] transition hover:bg-[#e4e4e7]"
                >
                  <Wallet className="h-3.5 w-3.5" /> Connect Adena to Trade Live
                </button>
                <button
                  type="button"
                  onClick={onSwitchToSim}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-white/[0.14] bg-white/[0.04] py-1.5 text-[11px] font-medium text-[#d4d4d8] transition hover:border-white/35 hover:bg-white/[0.08] hover:text-white"
                >
                  <Sparkles className="h-3 w-3 text-white" /> Switch to Instant Sandbox (No Wallet)
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={busy || parsedQty <= 0 || Boolean(spotPreflightIssue)}
                className={`flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition disabled:opacity-50 ${
                  side === 0
                    ? "bg-[#22c55e] text-[#08080a] hover:bg-[#34d36e]"
                    : "bg-[#ef4444] text-white hover:bg-[#f45858]"
                }`}
              >
                {tab === "market" && <Zap className="h-3.5 w-3.5" />}
                {busy
                  ? "Executing..."
                  : tab === "market"
                    ? `Market ${side === 0 ? "Buy" : "Sell"} ${baseSym}`
                    : `Place Limit ${side === 0 ? "Buy" : "Sell"}`}
              </button>
            )}

            {/* Order Telemetry Summary + Real L2 Slippage & Maker/Taker Classification */}
            <div className="mt-3 space-y-1.5 border-t border-white/[0.07] pt-2.5 text-[11px]">
              <div className="flex justify-between">
                <span className="text-[#787880]">Order Value</span>
                <span className="font-mono-num text-[#fafafa]">
                  {fmtScaled(estNotional, 2)} {quoteSym}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#787880]">Est. Fill / Impact</span>
                <span className="font-mono-num text-[#d4d4d8]">
                  {fmtScaled(executionPreview.avgFillPx, priceDecimals)}{" "}
                  <span
                    className={
                      executionPreview.impactPct > 1
                        ? "text-[#ef4444]"
                        : executionPreview.impactPct > 0.25
                          ? "text-[#f59e0b]"
                          : "text-[#71717a]"
                    }
                  >
                    ({executionPreview.impactPct.toFixed(2)}%)
                  </span>
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#787880]">Execution Role</span>
                <span
                  className={`font-mono-num font-medium ${
                    executionPreview.role === "MAKER" ? "text-[#22c55e]" : "text-white"
                  }`}
                >
                  {executionPreview.role === "MAKER"
                    ? `Maker (${executionPreview.feeBps} bps)`
                    : `Taker (${executionPreview.feeBps} bps)`}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#787880]">Circuit Band</span>
                <span className="font-mono-num text-[#a1a1aa]">±{volRegime.circuitBreakerBps / 100}%</span>
              </div>
            </div>
          </>
        ) : (
          /* Single-TX Atomic Grid Tab with Capital Calculator */
          <>
            <div className="mb-2.5 rounded-md border border-white/[0.12] bg-white/[0.04] p-2.5 text-[11px] text-[#d4d4d8]">
              <div className="flex items-center gap-1.5 font-semibold text-white">
                <Grid3x3 className="h-3.5 w-3.5" /> 1-TX Atomic Grid Market Maker
              </div>
              <p className="mt-1 text-[10px] leading-relaxed text-[#9898a0]">
                Deploys symmetric Post-Only bids &amp; asks across your price range in one atomic Gno transaction.
              </p>
            </div>

            <div className="mb-2 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-[#787880]">Lower ({quoteSym})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={gridLower}
                  onChange={(e) => setGridLower(sanitizeDecimal(e.target.value))}
                  className="font-mono-num h-8 w-full rounded-md border border-white/[0.1] bg-[#08080a] px-2 text-xs text-white outline-none focus:border-white/50"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-[#787880]">Upper ({quoteSym})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={gridUpper}
                  onChange={(e) => setGridUpper(sanitizeDecimal(e.target.value))}
                  className="font-mono-num h-8 w-full rounded-md border border-white/[0.1] bg-[#08080a] px-2 text-xs text-white outline-none focus:border-white/50"
                  required
                />
              </div>
            </div>

            <div className="mb-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="mb-1 block text-[10px] text-[#787880]">Levels (2–20)</label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={gridLevels}
                  onChange={(e) => setGridLevels(e.target.value.replace(/[^0-9]/g, ""))}
                  className="font-mono-num h-8 w-full rounded-md border border-white/[0.1] bg-[#08080a] px-2 text-xs text-white outline-none focus:border-white/50"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[10px] text-[#787880]">Qty / Level ({baseSym})</label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={gridQty}
                  onChange={(e) => setGridQty(sanitizeDecimal(e.target.value))}
                  className="font-mono-num h-8 w-full rounded-md border border-white/[0.1] bg-[#08080a] px-2 text-xs text-white outline-none focus:border-white/50"
                  required
                />
              </div>
            </div>

            {/* Required Capital Preview */}
            <div className="mb-2.5 space-y-1 rounded-md border border-white/[0.08] bg-[#08080a] p-2.5 text-[10.5px]">
              <div className="flex justify-between">
                <span className="text-[#787880]">Bid Capital ({bidLevels} lvls)</span>
                <span className={`font-mono-num ${gridHasQuote ? "text-[#fafafa]" : "text-[#ef4444]"}`}>
                  ~{fmtScaled(reqGridQuote, 2)} {quoteSym}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#787880]">Ask Inventory ({askLevels} lvls)</span>
                <span className={`font-mono-num ${gridHasBase ? "text-[#fafafa]" : "text-[#ef4444]"}`}>
                  {fmtScaled(reqGridBase, 3)} {baseSym}
                </span>
              </div>
              {mode === "live" && gridEst.totalOrders > 0 && (
                <div className="flex justify-between border-t border-white/[0.06] pt-1">
                  <span className="text-[#787880]">Est. Refundable Storage</span>
                  <span className={`font-mono-num ${gridStorageShort ? "text-amber-300" : "text-[#d4d4d8]"}`}>
                    ~{fmtScaled(gridEst.estStorageUgnot, 2)} GNOT
                  </span>
                </div>
              )}
            </div>

            {gridIssues.length > 0 && (
              <div className="mb-2.5 flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 p-2.5 text-[10.5px] leading-snug text-amber-200">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
                <div className="flex-1 space-y-1">
                  {gridIssues.map((issue, idx) => (
                    <p key={idx}>{issue}</p>
                  ))}
                  <div className="flex flex-wrap items-center gap-3 pt-0.5">
                    {(!gridHasQuote || !gridHasBase) && (
                      <button
                        type="button"
                        onClick={onOpenVault}
                        className="font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                      >
                        Deposit / Vault ↗
                      </button>
                    )}
                    {gridStorageShort && chainId !== "gnoland-1" && (
                      <a
                        href={ONYX_FAUCET_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                      >
                        Get GNOT <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {needsWalletToSign ? (
              <div className="space-y-2">
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-1.5 rounded-md bg-white py-2 text-xs font-semibold text-[#08080a] transition hover:bg-[#e4e4e7]"
                >
                  <Wallet className="h-3.5 w-3.5" /> Connect Adena to Deploy Grid
                </button>
                <button
                  type="button"
                  onClick={onSwitchToSim}
                  className="flex w-full items-center justify-center gap-1.5 rounded-md border border-white/[0.14] bg-white/[0.04] py-1.5 text-[11px] font-medium text-[#d4d4d8] transition hover:border-white/35 hover:text-white"
                >
                  <Sparkles className="h-3 w-3 text-white" /> Test Grid in Instant Sandbox
                </button>
              </div>
            ) : (
              <button
                type="submit"
                disabled={busy || parsedGridQty <= 0 || gridIssues.length > 0}
                className="w-full rounded-md bg-white py-2 text-xs font-semibold text-[#08080a] transition hover:bg-[#e4e4e7] disabled:opacity-50"
              >
                {busy ? "Deploying Grid..." : `Deploy ${parsedGridLvls}-Level Grid`}
              </button>
            )}
          </>
        )}
      </form>

      {/* Anchored Bottom Vault Equity Box (Compact so full ticket fits comfortably on 768px+ laptops) */}
      <div className="shrink-0 border-t border-white/[0.08] bg-[#0e0e11] px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[#fafafa]">Vault Equity</span>
          <span className="font-mono-num text-[10px] text-[#22c55e]">● Zero-Dust</span>
        </div>

        <div className="mb-2 space-y-0.5 text-[11px]">
          <div className="flex justify-between">
            <span className="text-[#787880]">{quoteSym} Free / Locked</span>
            <span className="font-mono-num text-[#fafafa]">
              {fmtScaled(quoteAvail, 2)} <span className="text-[#71717a]">/ {fmtScaled(quoteLocked, 2)}</span>
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#787880]">{baseSym} Free / Locked</span>
            <span className="font-mono-num text-[#fafafa]">
              {fmtScaled(baseAvail, 4)} <span className="text-[#71717a]">/ {fmtScaled(baseLocked, 4)}</span>
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenVault}
          className="flex w-full items-center justify-center gap-1.5 rounded-md border border-white/[0.12] bg-[#16161a] py-1.5 text-[11px] font-semibold text-white transition hover:border-white/35 hover:bg-[#1e1e24]"
        >
          <Landmark className="h-3.5 w-3.5" />{" "}
          {isMainnet ? "Deposit / Withdraw" : "Deposit / Withdraw / Faucet"}
        </button>
      </div>
    </div>
  );
}
