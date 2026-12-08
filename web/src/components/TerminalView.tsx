import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Radio,
  Wallet,
  Landmark,
  Trash2,
  RefreshCw,
  ExternalLink,
  TrendingUp,
  ChevronDown,
  ShieldCheck,
  CandlestickChart,
  AreaChart,
} from "lucide-react";
import { PriceChart } from "./PriceChart";
import { DepthChart } from "./DepthChart";
import { OrderbookPanel } from "./OrderbookPanel";
import { OrderTicket } from "./OrderTicket";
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
type BottomTab = "orders" | "balances" | "fills" | "hook";

/**
 * Hyperliquid-style full-bleed 1px hairline-divided CLOB trading workstation
 * powered by live Gno.land onyx-1 ABCI vm/qeval RPC + Adena Wallet.
 */
export function TerminalView({ initialMarketId = "GNOT-kUSD", onBackHome }: TerminalViewProps) {
  const sim = useMemo(() => new KestrelSimEngine(), []);
  const [mode, setMode] = useState<ConnectionMode>("live");
  const [rpcUrl] = useState(DEFAULT_LIVE_CONFIG.rpcUrl);
  const [namespace] = useState(DEFAULT_LIVE_CONFIG.namespace);

  const liveClient = useMemo(
    () => new KestrelLiveClient({ rpcUrl, namespace, chainId: "onyx-1" }),
    [rpcUrl, namespace]
  );

  const [walletAddr, setWalletAddr] = useState<string>(LIVE_DEFAULT_VIEW_ADDR);
  const [adenaConnected, setAdenaConnected] = useState(false);
  const [activeMarketId, setActiveMarketId] = useState(initialMarketId);
  const [marketMenuOpen, setMarketMenuOpen] = useState(false);
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [bottomTab, setBottomTab] = useState<BottomTab>("orders");
  const [selectedPrice, setSelectedPrice] = useState<number | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; msg: string } | null>(null);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [orderbook, setOrderbook] = useState<OrderbookData>(() => sim.getOrderbook(initialMarketId, 12));
  const [trades, setTrades] = useState<TradeFill[]>(() => sim.getTrades(initialMarketId, 24));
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
      setTrades(sim.getTrades(activeMarketId, 24));
      setUserState(sim.getUserState());
      setVolRegime(sim.getVolRegime(activeMarketId));
      return;
    }
    try {
      const [mkts, ob, tr, vol] = await Promise.all([
        liveClient.getMarkets(),
        liveClient.getOrderbook(activeMarketId, 12),
        liveClient.getTrades(activeMarketId, 24),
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
    <div className="flex min-h-screen flex-col bg-[#050606] text-[#f5f7f6]">
      {/* === 1. HYPERLIQUID-STYLE 44PX TOP NAV BAR === */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#080a09] px-3 text-xs">
        <div className="flex items-center gap-5">
          <button onClick={onBackHome} className="flex items-center gap-2 font-semibold tracking-wider uppercase">
            <span className="flex h-6 w-6 items-center justify-center rounded border border-[#9fef00]/50 bg-[#9fef00]/12">
              <TrendingUp className="h-3.5 w-3.5 text-[#9fef00]" />
            </span>
            <span>Kestrel</span>
          </button>

          <nav className="hidden items-center gap-4 text-[11px] font-medium md:flex">
            <span className="text-[#9fef00]">Trade</span>
            <button onClick={onBackHome} className="text-[#848b88] transition hover:text-[#f5f7f6]">
              Overview
            </button>
            <button onClick={() => setVaultOpen(true)} className="text-[#848b88] transition hover:text-[#f5f7f6]">
              Vault & Faucet
            </button>
            <a
              href={`https://onyx.testnets.gno.land/r/${namespace}/dex:${activeMarket.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#848b88] transition hover:text-[#f5f7f6]"
            >
              gnoweb SVG <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={`https://onyx.testnets.gno.land/r/${namespace}/volhook`}
              target="_blank"
              rel="noreferrer"
              className="text-[#848b88] transition hover:text-[#f5f7f6]"
            >
              VolGuard
            </a>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {/* Sim / onyx-1 Toggle */}
          <div className="flex items-center rounded border border-white/[0.09] bg-[#111514] p-0.5 text-[11px]">
            <button
              onClick={() => {
                setMode("sim");
                setWalletAddr(sim.traderAddress);
              }}
              className={`rounded px-2 py-0.5 font-medium transition ${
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
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                mode === "live" ? "bg-[#9fef00]/15 text-[#9fef00]" : "text-[#848b88] hover:text-[#f5f7f6]"
              }`}
            >
              <Radio className="h-3 w-3" /> onyx-1
            </button>
          </div>

          <button
            onClick={() => setVaultOpen(true)}
            className="hidden items-center gap-1 rounded border border-white/[0.1] bg-[#111514] px-2.5 py-1 text-[11px] font-medium text-[#f5f7f6] hover:border-[#9fef00]/40 sm:inline-flex"
          >
            <Landmark className="h-3 w-3 text-[#9fef00]" /> Deposit
          </button>

          <button
            onClick={handleConnectAdena}
            className="inline-flex items-center gap-1.5 rounded bg-[#9fef00] px-3 py-1 text-[11px] font-semibold text-[#050606] transition hover:bg-[#b2ff1f]"
          >
            <Wallet className="h-3 w-3" />
            {adenaConnected ? `${walletAddr.slice(0, 7)}...${walletAddr.slice(-4)}` : "Connect"}
          </button>

          <button
            onClick={refresh}
            title="Refresh chain state"
            className="rounded border border-white/[0.08] p-1 text-[#848b88] hover:text-[#f5f7f6]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* === 2. HYPERLIQUID-STYLE 48PX MARKET TICKER BAR === */}
      <div className="relative z-20 flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-white/[0.08] bg-[#0b0e0d] px-3 py-2 text-xs">
        {/* Pair Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setMarketMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded bg-[#141817] px-2.5 py-1 text-sm font-semibold text-[#f5f7f6] hover:bg-[#1c211f]"
          >
            <span>{activeMarket.id}</span>
            <span className="rounded bg-[#9fef00]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#9fef00]">SPOT</span>
            <ChevronDown className="h-3.5 w-3.5 text-[#848b88]" />
          </button>

          {marketMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-56 rounded-lg border border-white/[0.1] bg-[#0d100f] p-1.5 shadow-2xl">
              {markets.map((m) => {
                const dec = m.id === "kBTC-kUSD" ? 2 : 4;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveMarketId(m.id);
                      setSelectedPrice(null);
                      setMarketMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-2 text-left text-xs transition ${
                      m.id === activeMarketId ? "bg-[#1a201e] text-[#9fef00]" : "text-[#f5f7f6] hover:bg-white/[0.05]"
                    }`}
                  >
                    <span className="font-semibold">{m.id}</span>
                    <span className="font-mono-num">{fmtScaled(m.lastPrice || m.midPrice, dec)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Ticker Metrics */}
        <div>
          <div className="text-[10px] text-[#6d7471]">Mark</div>
          <div className="font-mono-num font-semibold text-[#f5f7f6]">{fmtScaled(activeMarket.lastPrice, priceDecimals)}</div>
        </div>
        <div>
          <div className="text-[10px] text-[#6d7471]">Oracle TWAP</div>
          <div className="font-mono-num font-medium text-[#9fef00]">{fmtScaled(activeMarket.twap, priceDecimals)}</div>
        </div>
        <div>
          <div className="text-[10px] text-[#6d7471]">Best Bid / Ask</div>
          <div className="font-mono-num">
            <span className="text-[#22c55e]">{fmtScaled(activeMarket.bestBid, priceDecimals)}</span>
            <span className="text-[#5d6360]"> / </span>
            <span className="text-[#ef4444]">{fmtScaled(activeMarket.bestAsk, priceDecimals)}</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] text-[#6d7471]">Spread</div>
          <div className="font-mono-num text-[#c6d632]">{activeMarket.spreadBps} bps</div>
        </div>
        <div>
          <div className="text-[10px] text-[#6d7471]">Volume</div>
          <div className="font-mono-num text-[#f5f7f6]">
            {fmtScaled(activeMarket.volumeBase, 2)} {assetLabel(activeMarket.baseAsset)}
          </div>
        </div>
        <div className="hidden sm:block">
          <div className="text-[10px] text-[#6d7471]">VolGuard Hook</div>
          <div className="font-mono-num flex items-center gap-1.5">
            <span className="text-[#9fef00]">{volRegime.regime}</span>
            <span className="text-[#848b88]">
              ({volRegime.takerFeeBps} / {volRegime.makerFeeBps} bps)
            </span>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toast && (
        <div
          className={`animate-pro-toast fixed top-14 right-4 z-50 rounded-md border px-3.5 py-2 text-xs font-medium shadow-2xl ${
            toast.kind === "ok"
              ? "border-[#9fef00]/50 bg-[#0d140a] text-[#9fef00]"
              : "border-[#ef4444]/50 bg-[#1a0909] text-[#fca5a5]"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* === 3. EDGE-TO-EDGE 1PX HAIRLINE-DIVIDED 3-COLUMN WORKSTATION === */}
      <main className="grid flex-1 grid-cols-1 gap-[1px] bg-white/[0.08] lg:grid-cols-12">
        {/* LEFT COLUMN (Chart + Bottom Account/Orders Panel) */}
        <div className="flex flex-col gap-[1px] bg-white/[0.08] lg:col-span-7">
          {/* Chart Container */}
          <div className="flex flex-col bg-[#0b0e0d]">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
              <div className="flex items-center gap-3 font-medium">
                <button
                  type="button"
                  onClick={() => setChartMode("candles")}
                  className={`inline-flex items-center gap-1.5 transition ${
                    chartMode === "candles" ? "text-[#9fef00]" : "text-[#848b88] hover:text-[#f5f7f6]"
                  }`}
                >
                  <CandlestickChart className="h-3.5 w-3.5" /> Price
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("depth")}
                  className={`inline-flex items-center gap-1.5 transition ${
                    chartMode === "depth" ? "text-[#9fef00]" : "text-[#848b88] hover:text-[#f5f7f6]"
                  }`}
                >
                  <AreaChart className="h-3.5 w-3.5" /> Depth
                </button>
              </div>
              <span className="font-mono-num text-[10px] text-[#5d6360]">
                {mode === "live" ? "ABCI vm/qeval · onyx-1" : "In-Browser CLOB Sim"}
              </span>
            </div>

            {chartMode === "candles" ? (
              <PriceChart market={activeMarket} trades={trades} priceDecimals={priceDecimals} />
            ) : (
              <DepthChart orderbook={orderbook} priceDecimals={priceDecimals} />
            )}
          </div>

          {/* Bottom Tabbed Account Panel */}
          <div className="flex flex-1 flex-col bg-[#0b0e0d]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3 text-[11px] font-medium">
              <div className="flex items-center gap-5">
                {(
                  [
                    ["orders", `Open Orders (${userState.openOrders.length})`],
                    ["balances", "Balances"],
                    ["fills", `Trade History (${trades.length})`],
                    ["hook", "VolGuard Hook"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBottomTab(key)}
                    className={`border-b-2 py-2.5 transition ${
                      bottomTab === key
                        ? "border-[#9fef00] text-[#f5f7f6]"
                        : "border-transparent text-[#848b88] hover:text-[#f5f7f6]"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <span className="font-mono-num hidden text-[10px] text-[#5d6360] sm:inline">{userState.address}</span>
            </div>

            <div className="flex-1 overflow-x-auto p-3">
              {bottomTab === "orders" && (
                userState.openOrders.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#6d7471]">No open orders</div>
                ) : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="text-[10px] text-[#6d7471]">
                      <tr>
                        <th className="pb-2">ID</th>
                        <th className="pb-2">Market</th>
                        <th className="pb-2">Side</th>
                        <th className="pb-2">Price</th>
                        <th className="pb-2">Size (Rem / Orig)</th>
                        <th className="pb-2">Block</th>
                        <th className="pb-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.04] font-mono-num">
                      {userState.openOrders.map((o) => (
                        <tr key={`${o.marketId}-${o.id}`} className="hover:bg-white/[0.03]">
                          <td className="py-1.5 text-[#848b88]">#{o.id}</td>
                          <td className="font-sans font-medium text-[#f5f7f6]">{o.marketId}</td>
                          <td className={o.side === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                            {o.side === 0 ? "Buy" : "Sell"}
                          </td>
                          <td className="text-[#f5f7f6]">{fmtScaled(o.price, o.marketId === "kBTC-kUSD" ? 2 : 4)}</td>
                          <td className="text-[#d5dad7]">
                            {fmtScaled(o.remaining, 3)} / {fmtScaled(o.origQty, 3)}
                          </td>
                          <td className="text-[#6d7471]">#{o.height}</td>
                          <td className="text-right">
                            <button
                              onClick={() => handleCancel(o.marketId, o.id)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-[#ef4444] hover:bg-[#ef4444]/15"
                            >
                              <Trash2 className="h-3 w-3" /> Cancel
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )
              )}

              {bottomTab === "balances" && (
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[10px] text-[#6d7471]">
                    <tr>
                      <th className="pb-2">Asset</th>
                      <th className="pb-2">Available</th>
                      <th className="pb-2">Locked in Orders</th>
                      <th className="pb-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04] font-mono-num">
                    {["ugnot", "kUSD", "kBTC"].map((a) => {
                      const bal = userState.balances[a] || { available: 0, locked: 0 };
                      return (
                        <tr key={a} className="hover:bg-white/[0.03]">
                          <td className="py-2 font-sans font-semibold text-[#f5f7f6]">{assetLabel(a)}</td>
                          <td className="text-[#22c55e]">{fmtScaled(bal.available, 3)}</td>
                          <td className="text-[#848b88]">{fmtScaled(bal.locked, 3)}</td>
                          <td className="text-right">
                            <button
                              onClick={() => setVaultOpen(true)}
                              className="font-sans text-[11px] font-medium text-[#9fef00] hover:underline"
                            >
                              Deposit / Withdraw
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}

              {bottomTab === "fills" && (
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[10px] text-[#6d7471]">
                    <tr>
                      <th className="pb-2">Trade #</th>
                      <th className="pb-2">Side</th>
                      <th className="pb-2">Price</th>
                      <th className="pb-2">Size</th>
                      <th className="pb-2">Quote Value</th>
                      <th className="pb-2 text-right">Block</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.04] font-mono-num">
                    {trades.map((tr) => (
                      <tr key={tr.tradeId} className="hover:bg-white/[0.03]">
                        <td className="py-1.5 text-[#848b88]">#{tr.tradeId}</td>
                        <td className={tr.takerSide === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                          {tr.takerSide === 0 ? "Buy" : "Sell"}
                        </td>
                        <td className="text-[#f5f7f6]">{fmtScaled(tr.price, priceDecimals)}</td>
                        <td className="text-[#d5dad7]">{fmtScaled(tr.baseQty, 3)}</td>
                        <td className="text-[#848b88]">{fmtScaled(tr.quoteQty, 2)}</td>
                        <td className="text-right text-[#6d7471]">#{tr.height}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {bottomTab === "hook" && (
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded border border-white/[0.07] bg-[#080a09] p-3">
                    <div className="text-[10px] text-[#6d7471]">Active Regime</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#9fef00]">{volRegime.regime}</div>
                  </div>
                  <div className="rounded border border-white/[0.07] bg-[#080a09] p-3">
                    <div className="text-[10px] text-[#6d7471]">EWMA Volatility</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#f5f7f6]">{volRegime.ewmaVolBps} bps</div>
                  </div>
                  <div className="rounded border border-white/[0.07] bg-[#080a09] p-3">
                    <div className="text-[10px] text-[#6d7471]">Taker / Maker Fee</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#22c55e]">
                      {volRegime.takerFeeBps} / {volRegime.makerFeeBps} bps
                    </div>
                  </div>
                  <div className="rounded border border-white/[0.07] bg-[#080a09] p-3">
                    <div className="text-[10px] text-[#6d7471]">Circuit Breaker</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#c6d632]">
                      ±{volRegime.circuitBreakerBps / 100}% ({volRegime.ordersBlocked} blocked)
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* MIDDLE COLUMN (Order Book / Trades) */}
        <div className="lg:col-span-2">
          <OrderbookPanel
            market={activeMarket}
            orderbook={orderbook}
            trades={trades}
            priceDecimals={priceDecimals}
            onSelectPrice={(p) => setSelectedPrice(p)}
          />
        </div>

        {/* RIGHT COLUMN (Order Entry Ticket + Account Equity) */}
        <div className="lg:col-span-3">
          <OrderTicket
            market={activeMarket}
            userState={userState}
            volRegime={volRegime}
            selectedPrice={selectedPrice}
            priceDecimals={priceDecimals}
            busy={busy}
            onOpenVault={() => setVaultOpen(true)}
            onPlaceLimit={handlePlaceLimit}
            onPlaceMarket={handlePlaceMarket}
            onPlaceGrid={handlePlaceGrid}
          />
        </div>
      </main>

      {/* === 4. HYPERLIQUID-STYLE 24PX BOTTOM STATUS BAR === */}
      <footer className="flex h-7 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#080a09] px-3 font-mono-num text-[10px] text-[#6d7471]">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#22c55e]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
            {mode === "live" ? "Online · onyx-1" : "Sim Mode"}
          </span>
          <span className="hidden items-center gap-1 sm:inline-flex">
            <ShieldCheck className="h-3 w-3 text-[#9fef00]" /> VolGuard {volRegime.regime}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <span className="hidden sm:inline">GnoVM v1.8.1</span>
          <a
            href={`https://onyx.testnets.gno.land/r/${namespace}/dex`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-[#9fef00]"
          >
            onyx.testnets.gno.land
          </a>
        </div>
      </footer>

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
