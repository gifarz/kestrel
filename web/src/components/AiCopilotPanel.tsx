import { useMemo, useState } from "react";
import { AlertTriangle, Bot, Code2, ExternalLink, Grid3x3, Sparkles, Wallet, Zap } from "lucide-react";
import { ONYX_FAUCET_URL } from "../lib/gnoClient";
import { estimateGridRequirements } from "../lib/preflight";
import {
  PRICE_SCALE,
  assetLabel,
  fmtScaled,
  type ConnectionMode,
  type MarketInfo,
  type OrderbookData,
  type UserState,
  type VolHookRegime,
} from "../lib/types";
import type { GridPreset } from "./OrderTicket";

interface AiCopilotPanelProps {
  market: MarketInfo;
  orderbook: OrderbookData;
  userState: UserState;
  volRegime: VolHookRegime;
  priceDecimals: number;
  busy: boolean;
  mode: ConnectionMode;
  chainId?: string;
  adenaConnected: boolean;
  nativeUgnot: number | null;
  onConnectAdena: () => void;
  onOpenVault: () => void;
  onLoadGridPreset: (preset: GridPreset) => void;
  onDeployGridDirect: (lowerScaled: number, upperScaled: number, levels: number, qtyScaled: number) => Promise<void>;
}

/**
 * In-terminal AI Market-Maker Copilot mirroring Kestrel's MCP Server
 * (`kestrel_suggest_grid_quotes` + L2 imbalance & inventory skew model).
 */
export function AiCopilotPanel({
  market,
  orderbook,
  userState,
  volRegime,
  priceDecimals,
  busy,
  mode,
  chainId = "onyx-1",
  adenaConnected,
  nativeUgnot,
  onConnectAdena,
  onOpenVault,
  onLoadGridPreset,
  onDeployGridDirect,
}: AiCopilotPanelProps) {
  const [showJson, setShowJson] = useState(false);

  const strategy = useMemo(() => {
    const bidDepth = orderbook.bids.reduce((sum, l) => sum + l.qty, 0);
    const askDepth = orderbook.asks.reduce((sum, l) => sum + l.qty, 0);
    const totalDepth = Math.max(1, bidDepth + askDepth);
    const imbalancePct = Math.round(((bidDepth - askDepth) / totalDepth) * 100); // -100..+100

    const mid = orderbook.midPrice || market.lastPrice || 2_000_000;
    const baseBal = userState.balances[market.baseAsset]?.available ?? 0;
    const quoteBal = userState.balances[market.quoteAsset]?.available ?? 0;
    const baseUsd = (baseBal * mid) / PRICE_SCALE;
    const totalUsd = Math.max(1, baseUsd + quoteBal);
    const baseRatioPct = Math.round((baseUsd / totalUsd) * 100);
    const inventorySkewPct = baseRatioPct - 50; // positive = heavy base, skew quotes lower

    // Dynamic half-spread adapts to VolGuard regime & EWMA volatility
    const baseHalfSpreadPct =
      volRegime.regime === "VOLATILE" ? 0.075 : volRegime.regime === "ACTIVE" ? 0.048 : 0.032;
    // Skew center slightly opposite inventory & aligned with L2 imbalance
    const skewShift = (imbalancePct * 0.00015) - (inventorySkewPct * 0.00025);
    const adjMid = mid * (1 + skewShift);
    const tick = Math.max(market.tickSize || 1_000, 1);
    const lowerScaled = Math.max(tick, Math.round((adjMid * (1 - baseHalfSpreadPct)) / tick) * tick);
    const upperScaled = Math.max(lowerScaled + tick * 4, Math.round((adjMid * (1 + baseHalfSpreadPct)) / tick) * tick);
    const levels = volRegime.regime === "VOLATILE" ? 10 : volRegime.regime === "ACTIVE" ? 8 : 6;
    const qtyScaled = market.id === "kBTC-kUSD" ? 10_000 : 3_000_000; // 0.01 kBTC or 3 GNOT

    const rebateBps = volRegime.makerFeeBps < 0 ? -volRegime.makerFeeBps : 0;
    const biasLabel =
      imbalancePct > 12 ? "Bid-Heavy Book" : imbalancePct < -12 ? "Ask-Heavy Book" : "Balanced Book";

    const mcpPayload = {
      tool: "kestrel_suggest_grid_quotes",
      market_id: market.id,
      signals: {
        l2_imbalance_pct: imbalancePct,
        inventory_skew_pct: inventorySkewPct,
        volguard_regime: volRegime.regime,
        ewma_vol_bps: volRegime.ewmaVolBps,
      },
      recommendation: {
        lower_price: Number((lowerScaled / PRICE_SCALE).toFixed(priceDecimals)),
        upper_price: Number((upperScaled / PRICE_SCALE).toFixed(priceDecimals)),
        levels,
        qty_per_level: Number((qtyScaled / PRICE_SCALE).toFixed(market.id === "kBTC-kUSD" ? 4 : 2)),
        expected_maker_rebate_bps: rebateBps,
      },
    };

    return {
      imbalancePct,
      inventorySkewPct,
      biasLabel,
      lowerScaled,
      upperScaled,
      levels,
      qtyScaled,
      rebateBps,
      mcpPayload,
    };
  }, [market.id, market.baseAsset, market.quoteAsset, market.lastPrice, market.tickSize, orderbook, userState.balances, volRegime, priceDecimals]);

  const baseSym = assetLabel(market.baseAsset);
  const quoteSym = assetLabel(market.quoteAsset);

  const gridReq = useMemo(
    () =>
      estimateGridRequirements(
        strategy.lowerScaled,
        strategy.upperScaled,
        strategy.levels,
        strategy.qtyScaled,
        orderbook.midPrice || market.lastPrice,
        market.tickSize
      ),
    [strategy.lowerScaled, strategy.upperScaled, strategy.levels, strategy.qtyScaled, orderbook.midPrice, market.lastPrice, market.tickSize]
  );

  const baseBal = userState.balances[market.baseAsset] || { available: 0, locked: 0 };
  const quoteBal = userState.balances[market.quoteAsset] || { available: 0, locked: 0 };
  const needsWallet = mode === "live" && !adenaConnected;
  const vaultBaseShort = !needsWallet && baseBal.available < gridReq.reqBase;
  const vaultQuoteShort = !needsWallet && quoteBal.available < gridReq.reqQuote;
  const nativeStorageShort =
    mode === "live" && adenaConnected && nativeUgnot !== null && nativeUgnot < gridReq.estStorageUgnot + 1_000_000;

  const preflightIssues: string[] = [];
  if (vaultBaseShort) {
    preflightIssues.push(
      `Vault ${baseSym}: need ${fmtScaled(gridReq.reqBase, 4)}, have ${fmtScaled(baseBal.available, 4)} free — short ${fmtScaled(gridReq.reqBase - baseBal.available, 4)} ${baseSym}${
        baseBal.locked > 0 ? ` (${fmtScaled(baseBal.locked, 4)} locked in Open Orders)` : ""
      }`
    );
  }
  if (vaultQuoteShort) {
    preflightIssues.push(
      `Vault ${quoteSym}: need ~${fmtScaled(gridReq.reqQuote, 2)}, have ${fmtScaled(quoteBal.available, 2)} free — short ${fmtScaled(gridReq.reqQuote - quoteBal.available, 2)} ${quoteSym}`
    );
  }
  if (nativeStorageShort && nativeUgnot !== null) {
    preflightIssues.push(
      `Adena native gas/storage: need ~${fmtScaled(gridReq.estStorageUgnot + 1_000_000, 2)} GNOT refundable deposit, wallet has ${fmtScaled(nativeUgnot, 2)} GNOT`
    );
  }

  return (
    <div className="space-y-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/[0.1] text-white">
            <Bot className="h-3.5 w-3.5" />
          </span>
          <div>
            <div className="flex items-center gap-2 font-semibold text-white">
              <span>AI Market-Maker Copilot</span>
              <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono-num text-[9.5px] text-[#d4d4d8]">
                MCP · kestrel_suggest_grid_quotes
              </span>
            </div>
            <div className="text-[10.5px] text-[#8e8e96]">
              Live inventory-skewed 1-TX Grid quote computed from {mode === "sim" ? "Sandbox" : chainId} L2 depth &amp; VolGuard EWMA
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowJson((v) => !v)}
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#131317] px-2.5 py-1 text-[10.5px] font-medium text-[#d4d4d8] transition hover:border-white/30 hover:text-white"
          >
            <Code2 className="h-3 w-3" /> {showJson ? "Hide MCP JSON" : "MCP JSON"}
          </button>
          <button
            type="button"
            onClick={() =>
              onLoadGridPreset({
                lower: (strategy.lowerScaled / PRICE_SCALE).toFixed(priceDecimals),
                upper: (strategy.upperScaled / PRICE_SCALE).toFixed(priceDecimals),
                levels: String(strategy.levels),
                qty: (strategy.qtyScaled / PRICE_SCALE).toFixed(market.id === "kBTC-kUSD" ? 4 : 2),
                nonce: Date.now(),
              })
            }
            className="inline-flex items-center gap-1 rounded-md border border-white/[0.14] bg-white/[0.06] px-2.5 py-1 text-[10.5px] font-semibold text-white transition hover:border-white/35 hover:bg-white/[0.12]"
          >
            <Grid3x3 className="h-3 w-3" /> Load into Grid
          </button>
          {needsWallet ? (
            <button
              type="button"
              onClick={onConnectAdena}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#08080a] transition hover:bg-[#e4e4e7]"
            >
              <Wallet className="h-3 w-3" /> Connect Adena to Deploy
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || preflightIssues.length > 0}
              onClick={() =>
                onDeployGridDirect(strategy.lowerScaled, strategy.upperScaled, strategy.levels, strategy.qtyScaled)
              }
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#08080a] transition hover:bg-[#e4e4e7] disabled:opacity-50"
            >
              <Zap className="h-3 w-3" /> Deploy AI Grid
            </button>
          )}
        </div>
      </div>

      {/* Signal & Strategy Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-2.5">
          <div className="text-[10px] text-[#71717a]">L2 Imbalance</div>
          <div
            className={`font-mono-num mt-0.5 font-semibold ${
              strategy.imbalancePct > 0 ? "text-[#22c55e]" : strategy.imbalancePct < 0 ? "text-[#ef4444]" : "text-white"
            }`}
          >
            {strategy.imbalancePct > 0 ? `+${strategy.imbalancePct}%` : `${strategy.imbalancePct}%`} · {strategy.biasLabel}
          </div>
        </div>
        <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-2.5">
          <div className="text-[10px] text-[#71717a]">Recommended Range</div>
          <div className="font-mono-num mt-0.5 font-semibold text-white">
            {fmtScaled(strategy.lowerScaled, priceDecimals)} – {fmtScaled(strategy.upperScaled, priceDecimals)}
          </div>
        </div>
        <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-2.5">
          <div className="text-[10px] text-[#71717a]">Grid Structure</div>
          <div className="font-mono-num mt-0.5 font-semibold text-white">
            {strategy.levels} lvls × {fmtScaled(strategy.qtyScaled, market.id === "kBTC-kUSD" ? 3 : 1)} {baseSym}
          </div>
        </div>
        <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-2.5">
          <div className="text-[10px] text-[#71717a]">VolGuard Maker Rebate</div>
          <div className="font-mono-num mt-0.5 flex items-center gap-1 font-semibold text-[#22c55e]">
            <Sparkles className="h-3 w-3" /> {strategy.rebateBps > 0 ? `+${strategy.rebateBps} bps/fill` : "0 bps (Active)"}
          </div>
        </div>
      </div>

      {preflightIssues.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <div className="flex-1 space-y-1">
            <div className="font-semibold text-amber-100">Missing requirements for this {strategy.levels}-level AI Grid:</div>
            {preflightIssues.map((msg, i) => (
              <div key={i} className="text-[10.5px] leading-snug">
                • {msg}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[10.5px]">
              {(vaultBaseShort || vaultQuoteShort) && (
                <button
                  type="button"
                  onClick={onOpenVault}
                  className="font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                >
                  Open Deposit / Vault ↗
                </button>
              )}
              {nativeStorageShort && chainId !== "gnoland-1" && (
                <a
                  href={ONYX_FAUCET_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-white underline decoration-amber-400/60 underline-offset-2 hover:text-amber-300"
                >
                  Get free onyx-1 GNOT <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <span className="text-amber-200/80">
                or click <b>Load into Grid</b> to lower Qty/Level or cancel open orders
              </span>
            </div>
          </div>
        </div>
      )}

      {showJson && (
        <pre className="font-mono-num overflow-x-auto rounded-md border border-white/[0.08] bg-[#060608] p-3 text-[10.5px] leading-relaxed text-[#d4d4d8]">
          {JSON.stringify(strategy.mcpPayload, null, 2)}
        </pre>
      )}
    </div>
  );
}
