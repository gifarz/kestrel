import { useCallback, useEffect, useMemo, useState } from "react";
import { Radio, Wallet, Landmark, Trash2, RefreshCw, ExternalLink, Zap, ArrowLeft } from "lucide-react";
import { CosmicBackdrop } from "./CosmicBackdrop";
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
    <div className="relative min-h-screen bg-black text-[#f7f7f8]">
      <CosmicBackdrop />

      {/* Terminal Floating Navbar */}
      <header className="animate-zap-nav relative z-20 px-4 pt-4 pb-2">
        <div className="mx-auto flex max-w-[1380px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={onBackHome}
              className="zap-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#c9b7db] hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Overview
            </button>
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-[#a020ff] to-[#7a1cf8] shadow-[0_0_20px_rgba(147,18,255,0.75)]">
                <Zap className="h-4 w-4 text-white" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-[#f7f7f8]">Kestrel Terminal</span>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-full border border-white/10 bg-[#120d1c]/80 p-1 backdrop-blur-md">
            {markets.map((m) => (
              <button
                key={m.id}
                onClick={() => {
                  setActiveMarketId(m.id);
                  setSelectedPrice(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition duration-200 ${
                  m.id === activeMarketId
                    ? "bg-[#231936] text-[#f7f7f8] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    : "text-[#8b8988] hover:text-[#f7f7f8]"
                }`}
              >
                {m.id}
              </button>
            ))}
            <a
              href={`https://onyx.testnets.gno.land/r/${namespace}/dex:${activeMarket.id}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-medium text-[#8b8988] transition hover:text-[#d896ff]"
            >
              gnoweb SVG <ExternalLink className="h-3 w-3" />
            </a>
          </nav>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-full border border-white/10 bg-[#120d1c]/80 p-0.5 text-xs backdrop-blur-md">
              <button
                onClick={() => {
                  setMode("sim");
                  setWalletAddr(sim.traderAddress);
                }}
                className={`rounded-full px-3 py-1 font-medium transition duration-200 ${
                  mode === "sim" ? "bg-[#231936] text-[#d896ff]" : "text-[#8b8988] hover:text-[#f7f7f8]"
                }`}
              >
                Sim
              </button>
              <button
                onClick={() => {
                  setMode("live");
                  if (!adenaConnected) setWalletAddr(LIVE_DEFAULT_VIEW_ADDR);
                }}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition duration-200 ${
                  mode === "live" ? "bg-[#9312ff]/25 text-[#e6ccff]" : "text-[#8b8988] hover:text-[#f7f7f8]"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#45b558] shadow-[0_0_8px_#45b558]" />
                <Radio className="h-3 w-3" /> onyx-1
              </button>
            </div>

            <button
              onClick={() => setVaultOpen(true)}
              className="zap-btn-secondary flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium"
            >
              <Landmark className="h-3.5 w-3.5 text-[#a020ff]" /> Vault
            </button>

            <button
              onClick={handleConnectAdena}
              className="zap-btn-primary flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold"
            >
              <Wallet className="h-3.5 w-3.5" />
              {adenaConnected ? `${walletAddr.slice(0, 8)}...${walletAddr.slice(-4)}` : "Connect Adena"}
            </button>

            <button
              onClick={refresh}
              title="Refresh chain state"
              className="zap-btn-secondary p-2 text-[#8b8988] hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {toast && (
        <div
          className={`animate-zap-toast fixed top-20 right-5 z-50 rounded-full border px-4 py-2 text-xs font-medium shadow-2xl backdrop-blur-md ${
            toast.kind === "ok"
              ? "border-[#45b558]/50 bg-[#0b170e]/95 text-[#8ce89b]"
              : "border-[#f03b2a]/50 bg-[#1a0908]/95 text-[#ff8b80]"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* Live RPC Inspector */}
      {mode === "live" && (
        <div className="relative z-10 mx-auto mt-2 flex max-w-[1380px] flex-wrap items-center justify-center gap-2 px-4">
          <input
            value={namespace}
            onChange={(e) => setNamespace(e.target.value)}
            aria-label="Realm namespace"
            className="font-mono-num w-64 rounded-full border border-white/10 bg-[#120d1c]/85 px-3.5 py-1 text-[11px] text-[#c9b7db] outline-none focus:border-[#9312ff]"
          />
          <input
            value={rpcUrl}
            onChange={(e) => setRpcUrl(e.target.value)}
            aria-label="Onyx RPC URL"
            className="font-mono-num w-64 rounded-full border border-white/10 bg-[#120d1c]/85 px-3.5 py-1 text-[11px] text-[#8b8988] outline-none focus:border-[#9312ff]"
          />
        </div>
      )}

      <main className="relative z-10 mx-auto max-w-[1380px] px-4 pt-4 pb-10">
        <div className="zap-shell animate-zap-rise space-y-3.5 p-4 sm:p-5">
          {/* Ticker Strip */}
          <div className="relative z-10 grid grid-cols-2 gap-3 rounded-xl border border-[#9312ff]/20 bg-black/45 px-4 py-3 text-xs sm:grid-cols-6">
            <div>
              <div className="text-[11px] text-[#8b8988]">Last Price</div>
              <div className="font-mono-num text-base font-bold text-[#f7f7f8]">
                {fmtScaled(activeMarket.lastPrice, priceDecimals)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8b8988]">TWAP Oracle</div>
              <div className="font-mono-num text-sm font-semibold text-[#c06bff]">
                {fmtScaled(activeMarket.twap, priceDecimals)}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8b8988]">Best Bid / Ask</div>
              <div className="font-mono-num text-sm font-medium">
                <span className="text-[#45b558]">{fmtScaled(activeMarket.bestBid, priceDecimals)}</span>{" "}
                <span className="text-[#8b8988]">/</span>{" "}
                <span className="text-[#f03b2a]">{fmtScaled(activeMarket.bestAsk, priceDecimals)}</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#8b8988]">Spread</div>
              <div className="font-mono-num text-sm font-semibold text-[#d896ff]">{activeMarket.spreadBps} bps</div>
            </div>
            <div>
              <div className="text-[11px] text-[#8b8988]">Volume ({assetLabel(activeMarket.baseAsset)})</div>
              <div className="font-mono-num text-sm text-[#f7f7f8]">{fmtScaled(activeMarket.volumeBase, 2)}</div>
            </div>
            <div className="flex items-center justify-end">
              <button
                onClick={() => setVaultOpen(true)}
                className="zap-btn-secondary px-3 py-1.5 text-[11px] font-medium text-[#d896ff]"
              >
                Faucet & Vault
              </button>
            </div>
          </div>

          <div className="relative z-10">
            <VolHookBanner regime={volRegime} />
          </div>

          <div className="relative z-10 grid grid-cols-1 gap-3.5 lg:grid-cols-12">
            <div className="space-y-3.5 lg:col-span-5">
              <DepthChart orderbook={orderbook} priceDecimals={priceDecimals} />

              <div className="zap-card p-3.5">
                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-[#f7f7f8]">
                  Recent On Chain Fills
                </h2>
                <div className="grid grid-cols-4 pb-1.5 text-[11px] text-[#8b8988]">
                  <span>Price</span>
                  <span className="text-right">Size</span>
                  <span className="text-right">Side</span>
                  <span className="text-right">Block</span>
                </div>
                <div className="max-h-48 space-y-0.5 overflow-y-auto text-xs">
                  {trades.length === 0 ? (
                    <div className="py-4 text-center text-xs text-[#8b8988]">No fills recorded yet</div>
                  ) : (
                    trades.map((tr) => (
                      <div
                        key={tr.tradeId}
                        className="grid grid-cols-4 rounded-md px-1.5 py-1 transition hover:bg-[#9312ff]/12"
                      >
                        <span
                          className={`font-mono-num font-medium ${
                            tr.takerSide === 0 ? "text-[#45b558]" : "text-[#f03b2a]"
                          }`}
                        >
                          {fmtScaled(tr.price, priceDecimals)}
                        </span>
                        <span className="font-mono-num text-right text-[#f7f7f8]">{fmtScaled(tr.baseQty, 3)}</span>
                        <span className="text-right text-[11px] text-[#8b8988]">
                          {tr.takerSide === 0 ? "BUY" : "SELL"}
                        </span>
                        <span className="font-mono-num text-right text-[#8b8988]">#{tr.height}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-3">
              <OrderbookPanel
                market={activeMarket}
                orderbook={orderbook}
                priceDecimals={priceDecimals}
                onSelectPrice={(p) => setSelectedPrice(p)}
              />
            </div>

            <div className="lg:col-span-4">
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

          <div className="zap-card relative z-10 p-4">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[#f7f7f8]">
                Resting Orders ({userState.openOrders.length})
              </h2>
              <span className="font-mono-num rounded-full border border-white/10 bg-[#16121d] px-3 py-0.5 text-[11px] text-[#8b8988]">
                {userState.address}
              </span>
            </div>

            {userState.openOrders.length === 0 ? (
              <div className="py-5 text-center text-xs text-[#8b8988]">
                No open orders. Place a Limit Order or deploy an Atomic Grid above.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[11px] text-[#8b8988]">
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
                  <tbody className="divide-y divide-white/5">
                    {userState.openOrders.map((o) => (
                      <tr key={`${o.marketId}-${o.id}`} className="transition hover:bg-[#9312ff]/10">
                        <td className="font-mono-num py-2 text-[#8b8988]">#{o.id}</td>
                        <td className="font-semibold text-[#f7f7f8]">{o.marketId}</td>
                        <td className={o.side === 0 ? "font-semibold text-[#45b558]" : "font-semibold text-[#f03b2a]"}>
                          {o.side === 0 ? "BID" : "ASK"}
                        </td>
                        <td className="font-mono-num text-[#f7f7f8]">
                          {fmtScaled(o.price, o.marketId === "kBTC-kUSD" ? 2 : 4)}
                        </td>
                        <td className="font-mono-num text-[#c9b7db]">
                          {fmtScaled(o.remaining, 3)} / {fmtScaled(o.origQty, 3)}
                        </td>
                        <td className="font-mono-num text-[#8b8988]">#{o.height}</td>
                        <td className="text-right">
                          <button
                            onClick={() => handleCancel(o.marketId, o.id)}
                            disabled={busy}
                            className="inline-flex items-center gap-1 rounded-full border border-[#f03b2a]/40 bg-[#f03b2a]/12 px-2.5 py-1 text-[11px] font-medium text-[#ff7c70] transition hover:bg-[#f03b2a]/25"
                          >
                            <Trash2 className="h-3 w-3" /> Cancel
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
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
