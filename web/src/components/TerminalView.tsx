import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Radio,
  Wallet,
  Landmark,
  Trash2,
  RefreshCw,
  ExternalLink,
  TrendingUp,
  ArrowLeft,
  CandlestickChart,
  AreaChart,
} from "lucide-react";
import { TradingBackdrop } from "./TradingBackdrop";
import { PriceChart } from "./PriceChart";
import { DepthChart } from "./DepthChart";
import { OrderbookPanel } from "./OrderbookPanel";
import { OrderTicket } from "./OrderTicket";
import { VolHookBanner } from "./VolHookBanner";
import { VaultModal } from "./VaultModal";
import { DEFAULT_LIVE_CONFIG, KestrelLiveClient, LIVE_DEFAULT_VIEW_ADDR } from "../lib/gnoClient";
import { KestrelSimEngine } from "../lib/simEngine";
import {
  assetLabel,
  fmtScaled,
  type ConnectionMode,
  type MarketInfo,
  type OrderSide,
  type OrderTIF,
  type OrderbookData,
  type TradeFill,
  type UserState,
  type VolHookRegime,
} from "../lib/types";

interface TerminalViewProps {
  initialMarketId?: string;
  onBackHome: () => void;
}

type ChartMode = "candles" | "depth";
type BottomTab = "orders" | "balances" | "fills";

export function TerminalView({ initialMarketId = "GNOT-kUSD", onBackHome }: TerminalViewProps) {
  const sim = useMemo(() => new KestrelSimEngine(), []);
  const [mode, setMode] = useState<ConnectionMode>("live");
  const [rpcUrl, setRpcUrl] = useState(DEFAULT_LIVE_CONFIG.rpcUrl);
  const [namespace, setNamespace] = useState(DEFAULT_LIVE_CONFIG.namespace);

  const liveClient = useMemo(
    () => new KestrelLiveClient({ rpcUrl, namespace, chainId: "onyx-1" }),
    [rpcUrl, namespace]
  );

  const [walletAddr, setWalletAddr] = useState<string>(LIVE_DEFAULT_VIEW_ADDR);
  const [adenaConnected, setAdenaConnected] = useState(false);
  const [activeMarketId, setActiveMarketId] = useState(initialMarketId);
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [bottomTab, setBottomTab] = useState<BottomTab>("orders");
  const [selectedPrice, setSelectedPrice] = useState<number | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [orderbook, setOrderbook] = useState<OrderbookData>(() => sim.getOrderbook(initialMarketId, 12));
  const [trades, setTrades] = useState<TradeFill[]>(() => sim.getTrades(initialMarketId, 20));
  const [userState, setUserState] = useState<UserState>(() => sim.getUserState());
  const [volRegime, setVolRegime] = useState<VolHookRegime>(() => sim.getVolRegime(initialMarketId));

  const showToast = (kind: "ok" | "err", msg: string) => {
    setToast({ kind, msg });
    setTimeout(() => setToast(null), 4500);
  };

  const refresh = useCallback(async () => {
    if (mode === "sim") {
      setMarkets(sim.getMarkets());
      setOrderbook(sim.getOrderbook(activeMarketId, 12));
      setTrades(sim.getTrades(activeMarketId, 20));
      setUserState(sim.getUserState());
      setVolRegime(sim.getVolRegime(activeMarketId));
      return;
    }
    try {
      const [mkts, ob, tr, vol] = await Promise.all([
        liveClient.getMarkets(),
        liveClient.getOrderbook(activeMarketId, 12),
        liveClient.getTrades(activeMarketId, 20),
        liveClient.getVolRegime(activeMarketId),
      ]);
      setMarkets(mkts);
      setOrderbook(ob);
      setTrades(tr);
      setVolRegime(vol);
      if (walletAddr) {
        setUserState(await liveClient.getUserState(walletAddr));
      }
    } catch (err) {
      showToast("err", `Live RPC error: ${(err as Error).message}`);
    }
  }, [mode, activeMarketId, sim, liveClient, walletAddr]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeMarket = markets.find((m) => m.id === activeMarketId) || markets[0];
  const priceDecimals = activeMarketId === "kBTC-kUSD" ? 2 : 4;

  const handleConnectAdena = async () => {
    try {
      const addr = await liveClient.connectAdena();
      setWalletAddr(addr);
      setAdenaConnected(true);
      setMode("live");
      showToast("ok", `Connected Adena: ${addr.slice(0, 10)}...${addr.slice(-4)}`);
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  };

  const runAction = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      const msg = await fn();
      showToast("ok", msg);
      await refresh();
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceLimit = (side: OrderSide, price: number, qty: number, tif: OrderTIF) =>
    runAction(async () => {
      if (mode === "sim") return sim.placeLimit(activeMarketId, side, price, qty, tif);
      await liveClient.placeLimit(walletAddr, activeMarketId, side, price, qty, tif);
      return "Limit order broadcast to onyx-1";
    });

  const handlePlaceMarket = (side: OrderSide, qty: number) =>
    runAction(async () => {
      if (mode === "sim") return sim.placeMarket(activeMarketId, side, qty);
      await liveClient.placeMarket(walletAddr, activeMarketId, side, qty);
      return "Market order broadcast to onyx-1";
    });

  const handlePlaceGrid = (lower: number, upper: number, levels: number, qty: number) =>
    runAction(async () => {
      if (mode === "sim") return sim.placeGrid(activeMarketId, lower, upper, levels, qty);
      await liveClient.placeGrid(walletAddr, activeMarketId, lower, upper, levels, qty);
      return "Atomic grid broadcast to onyx-1";
    });

  const handleCancel = (marketId: string, orderId: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.cancelOrder(marketId, orderId);
        return `Cancelled order #${orderId}`;
      }
      await liveClient.cancelOrder(walletAddr, marketId, orderId);
      return `Cancel #${orderId} broadcast to onyx-1`;
    });

  const handleFaucet = (symbol: "kUSD" | "kBTC") =>
    runAction(async () => {
      if (mode === "sim") {
        sim.faucet(symbol);
        return `Minted testnet ${symbol} into vault`;
      }
      await liveClient.faucet(walletAddr, symbol);
      return `Faucet tx broadcast for ${symbol}`;
    });

  const handleDeposit = (asset: string, amt: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.deposit(asset, amt);
        return `Deposited ${fmtScaled(amt, 3)} ${assetLabel(asset)}`;
      }
      if (asset === "ugnot") await liveClient.depositGNOT(walletAddr, amt);
      else await liveClient.depositToken(walletAddr, asset, amt);
      return "Deposit broadcast to onyx-1";
    });

  const handleWithdraw = (asset: string, amt: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.withdraw(asset, amt);
        return `Withdrew ${fmtScaled(amt, 3)} ${assetLabel(asset)}`;
      }
      if (asset === "ugnot") await liveClient.withdrawGNOT(walletAddr, amt);
      else await liveClient.withdrawToken(walletAddr, asset, amt);
      return "Withdraw broadcast to onyx-1";
    });

  return (
    <div className="relative min-h-screen bg-[#050606] text-[#f5f7f6]">
      <TradingBackdrop />

      {/* Compact Institutional Top Header */}
      <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#080a09]/95 px-4 py-2.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1460px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackHome}
              className="pro-btn-outline inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#848b88] hover:text-[#f5f7f6]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Overview
            </button>
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-lg border border-[#9fef00]/40 bg-[#9fef00]/12">
                <TrendingUp className="h-3.5 w-3.5 text-[#9fef00]" />
              </div>
              <span className="text-sm font-semibold tracking-wider uppercase">Kestrel</span>
            </div>

            {/* Inline Market Pills with Live Prices */}
            <div className="flex items-center gap-1.5">
              {markets.map((m) => {
                const dec = m.id === "kBTC-kUSD" ? 2 : 4;
                return (
                  <button
                    key={m.id}
                    onClick={() => {
                      setActiveMarketId(m.id);
                      setSelectedPrice(null);
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                      m.id === activeMarketId
                        ? "border-[#9fef00]/50 bg-[#141916] text-[#f5f7f6]"
                        : "border-white/[0.07] bg-[#0d0f0e] text-[#848b88] hover:text-[#f5f7f6]"
                    }`}
                  >
                    <span>{m.id}</span>
                    <span className="font-mono-num text-[11px] text-[#9fef00]">
                      {fmtScaled(m.lastPrice || m.midPrice, dec)}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sim vs Live Switcher */}
            <div className="flex items-center rounded-full border border-white/10 bg-[#141716] p-0.5 text-xs">
              <button
                onClick={() => {
                  setMode("sim");
                  setWalletAddr(sim.traderAddress);
                }}
                className={`rounded-full px-3 py-1 font-medium transition ${
                  mode === "sim" ? "bg-[#222725] text-[#c6d632]" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                Sim
              </button>
              <button
                onClick={() => {
                  setMode("live");
                  if (!adenaConnected) setWalletAddr(LIVE_DEFAULT_VIEW_ADDR);
                }}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition ${
                  mode === "live" ? "bg-[#9fef00]/15 text-[#9fef00]" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#9fef00]" />
                <Radio className="h-3 w-3" /> onyx-1
              </button>
            </div>

            <button
              onClick={() => setVaultOpen(true)}
              className="pro-btn-outline flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium"
            >
              <Landmark className="h-3.5 w-3.5 text-[#9fef00]" /> Vault
            </button>

            <button
              onClick={handleConnectAdena}
              className="pro-btn-lime flex items-center gap-1.5 px-4 py-1.5 text-xs uppercase"
            >
              <Wallet className="h-3.5 w-3.5" />
              {adenaConnected ? `${walletAddr.slice(0, 8)}...${walletAddr.slice(-4)}` : "Connect Adena"}
            </button>

            <button
              onClick={refresh}
              title="Refresh chain state"
              className="pro-btn-outline p-1.5 text-[#848b88] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Toast */}
      {toast && (
        <div
          className={`animate-pro-toast fixed top-16 right-4 z-50 rounded-full border px-4 py-2 text-xs font-medium shadow-2xl ${
            toast.kind === "ok"
              ? "border-[#9fef00]/50 bg-[#0d140a] text-[#9fef00]"
              : "border-[#ef4444]/50 bg-[#1a0909] text-[#fca5a5]"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Main Institutional Workstation */}
      <main className="relative z-10 mx-auto max-w-[1460px] space-y-3 p-3 sm:p-4">
        {/* Market Ticker Strip */}
        <div className="pro-card grid grid-cols-2 gap-3 px-4 py-2.5 text-xs sm:grid-cols-6">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#5d6360]">Last Price</div>
            <div className="font-mono-num text-base font-semibold text-[#f5f7f6]">
              {fmtScaled(activeMarket.lastPrice, priceDecimals)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#5d6360]">TWAP Oracle</div>
            <div className="font-mono-num text-sm font-semibold text-[#9fef00]">
              {fmtScaled(activeMarket.twap, priceDecimals)}
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#5d6360]">Best Bid / Ask</div>
            <div className="font-mono-num text-sm font-medium">
              <span className="text-[#22c55e]">{fmtScaled(activeMarket.bestBid, priceDecimals)}</span>{" "}
              <span className="text-[#5d6360]">/</span>{" "}
              <span className="text-[#ef4444]">{fmtScaled(activeMarket.bestAsk, priceDecimals)}</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#5d6360]">Spread</div>
            <div className="font-mono-num text-sm font-semibold text-[#c6d632]">{activeMarket.spreadBps} bps</div>
          </div>
          <div>
            <div className="text-[10px] uppercase tracking-wider text-[#5d6360]">
              Volume ({assetLabel(activeMarket.baseAsset)})
            </div>
            <div className="font-mono-num text-sm text-[#f5f7f6]">{fmtScaled(activeMarket.volumeBase, 2)}</div>
          </div>
          <div className="flex items-center justify-end gap-2">
            <a
              href={`https://onyx.testnets.gno.land/r/${namespace}/dex:${activeMarket.id}`}
              target="_blank"
              rel="noreferrer"
              className="pro-btn-outline inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-medium text-[#d5dad7]"
            >
              gnoweb SVG <ExternalLink className="h-3 w-3 text-[#9fef00]" />
            </a>
          </div>
        </div>

        {/* VolGuard Hook Telemetry */}
        <VolHookBanner regime={volRegime} />

        {/* Core 3-Column Trading Grid */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
          {/* Left: Pro Candlestick / Depth Switcher */}
          <div className="pro-card flex flex-col p-3.5 lg:col-span-6">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-full border border-white/[0.08] bg-[#141716] p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setChartMode("candles")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition ${
                    chartMode === "candles" ? "bg-[#9fef00] text-[#090b0a]" : "text-[#848b88] hover:text-[#f5f7f6]"
                  }`}
                >
                  <CandlestickChart className="h-3.5 w-3.5" /> Price & TWAP
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("depth")}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition ${
                    chartMode === "depth" ? "bg-[#9fef00] text-[#090b0a]" : "text-[#848b88] hover:text-[#f5f7f6]"
                  }`}
                >
                  <AreaChart className="h-3.5 w-3.5" /> Depth Curve
                </button>
              </div>

              {mode === "live" && (
                <div className="flex items-center gap-1.5">
                  <input
                    value={namespace}
                    onChange={(e) => setNamespace(e.target.value)}
                    aria-label="Realm namespace"
                    className="font-mono-num w-44 rounded-md border border-white/[0.08] bg-[#080a09] px-2 py-1 text-[10px] text-[#848b88] outline-none focus:border-[#9fef00]"
                  />
                  <input
                    value={rpcUrl}
                    onChange={(e) => setRpcUrl(e.target.value)}
                    aria-label="RPC URL"
                    className="font-mono-num hidden w-44 rounded-md border border-white/[0.08] bg-[#080a09] px-2 py-1 text-[10px] text-[#848b88] outline-none focus:border-[#9fef00] xl:block"
                  />
                </div>
              )}
            </div>

            <div className="flex-1">
              {chartMode === "candles" ? (
                <PriceChart market={activeMarket} trades={trades} priceDecimals={priceDecimals} />
              ) : (
                <DepthChart orderbook={orderbook} priceDecimals={priceDecimals} />
              )}
            </div>
          </div>

          {/* Middle: L2 Orderbook */}
          <div className="lg:col-span-3">
            <OrderbookPanel
              market={activeMarket}
              orderbook={orderbook}
              priceDecimals={priceDecimals}
              onSelectPrice={(p) => setSelectedPrice(p)}
            />
          </div>

          {/* Right: Order Entry Ticket */}
          <div className="lg:col-span-3">
            <OrderTicket
              market={activeMarket}
              userState={userState}
              volRegime={volRegime}
              selectedPrice={selectedPrice}
              priceDecimals={priceDecimals}
              busy={busy}
              onPlaceLimit={handlePlaceLimit}
              onPlaceMarket={handlePlaceMarket}
              onPlaceGrid={handlePlaceGrid}
            />
          </div>
        </div>

        {/* Bottom Tabbed Workstation Panel */}
        <div className="pro-card p-3.5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-2.5">
            <div className="flex items-center gap-1.5 text-xs">
              {(
                [
                  ["orders", `Resting Orders (${userState.openOrders.length})`],
                  ["balances", "Vault Balances"],
                  ["fills", `Recent Fills (${trades.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setBottomTab(key)}
                  className={`rounded-full px-3.5 py-1.5 font-medium transition ${
                    bottomTab === key
                      ? "bg-[#9fef00]/15 text-[#9fef00]"
                      : "text-[#848b88] hover:bg-white/[0.04] hover:text-[#f5f7f6]"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="font-mono-num text-[11px] text-[#5d6360]">{userState.address}</span>
          </div>

          {bottomTab === "orders" && (
            userState.openOrders.length === 0 ? (
              <div className="py-5 text-center text-xs text-[#848b88]">
                No open orders. Place a Limit Order or deploy an Atomic Grid above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-[#5d6360]">
                    <tr>
                      <th className="py-2">ID</th>
                      <th>Market</th>
                      <th>Side</th>
                      <th>Price</th>
                      <th>Remaining / Orig</th>
                      <th>Block</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04]">
                    {userState.openOrders.map((o) => (
                      <tr key={`${o.marketId}-${o.id}`} className="transition hover:bg-white/[0.03]">
                        <td className="font-mono-num py-2 text-[#848b88]">#{o.id}</td>
                        <td className="font-semibold text-[#f5f7f6]">{o.marketId}</td>
                        <td className={o.side === 0 ? "font-semibold text-[#22c55e]" : "font-semibold text-[#ef4444]"}>
                          {o.side === 0 ? "BID" : "ASK"}
                        </td>
                        <td className="font-mono-num text-[#f5f7f6]">
                          {fmtScaled(o.price, o.marketId === "kBTC-kUSD" ? 2 : 4)}
                        </td>
                        <td className="font-mono-num text-[#d5dad7]">
                          {fmtScaled(o.remaining, 3)} / {fmtScaled(o.origQty, 3)}
                        </td>
                        <td className="font-mono-num text-[#848b88]">#{o.height}</td>
                        <td className="text-right">
                          <button
                            onClick={() => handleCancel(o.marketId, o.id)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 rounded-full border border-[#ef4444]/40 bg-[#ef4444]/10 px-2.5 py-1 text-[11px] font-medium text-[#ef4444] transition hover:bg-[#ef4444]/20"
                          >
                            <Trash2 className="h-3 w-3" /> Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          )}

          {bottomTab === "balances" && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {["ugnot", "kUSD", "kBTC"].map((a) => {
                const bal = userState.balances[a] || { available: 0, locked: 0 };
                return (
                  <div key={a} className="rounded-xl border border-white/[0.07] bg-[#080a09] p-3.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-[#f5f7f6]">{assetLabel(a)}</span>
                      <button
                        onClick={() => setVaultOpen(true)}
                        className="text-[11px] font-medium text-[#9fef00] hover:underline"
                      >
                        Manage
                      </button>
                    </div>
                    <div className="font-mono-num mt-2 text-lg font-semibold text-[#22c55e]">
                      {fmtScaled(bal.available, 3)}
                    </div>
                    <div className="font-mono-num text-[11px] text-[#848b88]">
                      Locked in orders: {fmtScaled(bal.locked, 3)}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {bottomTab === "fills" && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-white/[0.06] text-[10px] uppercase tracking-wider text-[#5d6360]">
                  <tr>
                    <th className="py-2">Trade #</th>
                    <th>Side</th>
                    <th>Price</th>
                    <th>Size</th>
                    <th>Quote Value</th>
                    <th className="text-right">Block</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04]">
                  {trades.map((tr) => (
                    <tr key={tr.tradeId} className="hover:bg-white/[0.03]">
                      <td className="font-mono-num py-2 text-[#848b88]">#{tr.tradeId}</td>
                      <td className={tr.takerSide === 0 ? "font-semibold text-[#22c55e]" : "font-semibold text-[#ef4444]"}>
                        {tr.takerSide === 0 ? "BUY" : "SELL"}
                      </td>
                      <td className="font-mono-num text-[#f5f7f6]">{fmtScaled(tr.price, priceDecimals)}</td>
                      <td className="font-mono-num text-[#d5dad7]">{fmtScaled(tr.baseQty, 3)}</td>
                      <td className="font-mono-num text-[#848b88]">{fmtScaled(tr.quoteQty, 2)}</td>
                      <td className="font-mono-num text-right text-[#848b88]">#{tr.height}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      <VaultModal
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        userState={userState}
        busy={busy}
        onFaucet={handleFaucet}
        onDeposit={handleDeposit}
        onWithdraw={handleWithdraw}
      />
    </div>
  );
}
