import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Radio,
  Wallet,
  Landmark,
  Trash2,
  RefreshCw,
  ExternalLink,
  ChevronDown,
  ShieldCheck,
  CandlestickChart,
  AreaChart,
  Sparkles,
  X,
  HelpCircle,
  Activity,
  Bot,
  Command,
  Check,
  BookOpen,
  SlidersHorizontal,
  Layers,
} from "lucide-react";
import { KestrelLogo } from "./KestrelLogo";
import { PriceChart } from "./PriceChart";
import { DepthChart } from "./DepthChart";
import { OrderbookPanel } from "./OrderbookPanel";
import { OrderTicket, type GridPreset } from "./OrderTicket";
import { VaultModal } from "./VaultModal";
import { WalletModal } from "./WalletModal";
import { TerminalGuideModal } from "./TerminalGuideModal";
import { AiCopilotPanel } from "./AiCopilotPanel";
import { CommandPalette } from "./CommandPalette";
import { OnChainProofModal } from "./OnChainProofModal";
import {
  KestrelLiveClient,
  LIVE_DEFAULT_VIEW_ADDR,
  MAINNET_CONFIG,
  ONYX_FAUCET_URL,
  TESTNET_CONFIG,
  parseUgnotBalance,
  type WalletBalances,
} from "../lib/gnoClient";
import { formatChainError } from "../lib/preflight";
import { fetchLiveSpotPrices, type SpotFeed } from "../lib/spotFeed";
import { KestrelSimEngine } from "../lib/simEngine";
import {
  assetLabel,
  fmtScaled,
  type ConnectionMode,
  type LiveNetwork,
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
type BottomTab = "orders" | "balances" | "fills" | "hook" | "copilot";
type MobilePane = "chart" | "book" | "trade" | "account";

interface ToastState {
  kind: "ok" | "err";
  msg: string;
  offerSandbox?: boolean;
}

/**
 * Full-bleed 100dvh locked CLOB trading workstation
 * powered by live Gno.land onyx-1 ABCI vm/qeval RPC + Adena Wallet + Instant Sandbox.
 */
export function TerminalView({ initialMarketId = "GNOT-kUSD", onBackHome }: TerminalViewProps) {
  const sim = useMemo(() => new KestrelSimEngine(), []);
  const [mode, setMode] = useState<ConnectionMode>("live");
  const [network, setNetwork] = useState<LiveNetwork>(() => {
    try {
      return window.localStorage.getItem("kestrel_live_network") === "testnet" ? "testnet" : "mainnet";
    } catch {
      return "mainnet";
    }
  });
  const activeConfig = network === "mainnet" ? MAINNET_CONFIG : TESTNET_CONFIG;
  const { rpcUrl, namespace, chainId, explorerBase } = activeConfig;
  const dexSubpath = activeConfig.dexPathSuffix || "dex";
  const explorerHost = explorerBase.replace(/^https?:\/\//, "");

  const liveClient = useMemo(() => new KestrelLiveClient(activeConfig), [activeConfig]);

  const savedAdena = useMemo(() => {
    try {
      const connected = window.localStorage.getItem("kestrel_adena_connected") === "1";
      const addr = window.localStorage.getItem("kestrel_adena_addr") || "";
      if (connected && addr.startsWith("g1")) {
        return { connected: true, addr };
      }
    } catch {
      // ignore storage errors
    }
    return { connected: false, addr: null as string | null };
  }, []);

  const [walletAddr, setWalletAddr] = useState<string>(savedAdena.addr || LIVE_DEFAULT_VIEW_ADDR);
  const [adenaAddr, setAdenaAddr] = useState<string | null>(savedAdena.addr);
  const [adenaConnected, setAdenaConnected] = useState<boolean>(savedAdena.connected);
  const [nativeUgnot, setNativeUgnot] = useState<number | null>(null);
  const [walletBalances, setWalletBalances] = useState<WalletBalances>({ ugnot: 0, kUSD: 0, kBTC: 0 });
  const [walletModalOpen, setWalletModalOpen] = useState(false);
  const [activeMarketId, setActiveMarketId] = useState(initialMarketId);
  const [marketMenuOpen, setMarketMenuOpen] = useState(false);
  const [chartMode, setChartMode] = useState<ChartMode>("candles");
  const [bottomTab, setBottomTab] = useState<BottomTab>("orders");
  const [mobilePane, setMobilePane] = useState<MobilePane>("chart");
  const [missionDismissed, setMissionDismissed] = useState(false);
  const [mission, setMission] = useState({ grid: false, flow: false, fill: false, proof: false });
  const [selectedPrice, setSelectedPrice] = useState<number | null>(null);
  const [gridPreset, setGridPreset] = useState<GridPreset | null>(null);
  const [vaultOpen, setVaultOpen] = useState(false);
  const [proofOpen, setProofOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [liveFlow, setLiveFlow] = useState(false);
  const [rpcHeight, setRpcHeight] = useState<number | null>(null);
  const [rpcLatencyMs, setRpcLatencyMs] = useState<number | null>(null);
  const [spotFeed, setSpotFeed] = useState<SpotFeed | null>(null);
  const [guideOpen, setGuideOpen] = useState(() => {
    try {
      return window.localStorage.getItem("kestrel_terminal_guide_seen") !== "1";
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  const dismissGuide = useCallback(() => {
    setGuideOpen(false);
    try {
      window.localStorage.setItem("kestrel_terminal_guide_seen", "1");
    } catch {
      // ignore storage errors
    }
  }, []);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const marketMenuRef = useRef<HTMLDivElement | null>(null);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [orderbook, setOrderbook] = useState<OrderbookData>(() => sim.getOrderbook(initialMarketId, 12));
  const [trades, setTrades] = useState<TradeFill[]>(() => sim.getTrades(initialMarketId, 24));
  const [userState, setUserState] = useState<UserState>(() => sim.getUserState());
  const [volRegime, setVolRegime] = useState<VolHookRegime>(() => sim.getVolRegime(initialMarketId));

  const showToast = useCallback((kind: "ok" | "err", msg: string, offerSandbox = false) => {
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    setToast({ kind, msg, offerSandbox });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }, []);

  // Close market dropdown on outside click or Escape
  useEffect(() => {
    if (!marketMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (marketMenuRef.current && !marketMenuRef.current.contains(e.target as Node)) {
        setMarketMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMarketMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [marketMenuOpen]);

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
        const [ustate, wbals] = await Promise.all([
          liveClient.getUserState(walletAddr),
          adenaConnected
            ? liveClient.getWalletBalances(walletAddr)
            : Promise.resolve<WalletBalances | null>(null),
        ]);
        setUserState(ustate);
        if (wbals) {
          let ugnot = wbals.ugnot;
          if (window.adena) {
            try {
              const acc = await window.adena.GetAccount();
              if (acc?.data?.coins) {
                ugnot = parseUgnotBalance(acc.data.coins);
              }
            } catch {
              // Adena may be locked after browser restart; keep RPC ugnot balance
            }
          }
          setNativeUgnot(ugnot);
          setWalletBalances({ ...wbals, ugnot });
        }
      }
    } catch (err) {
      const msg = (err as Error).message || "";
      if (network === "mainnet" && msg.includes("InvalidPkgPathError")) {
        showToast(
          "err",
          "gnoland-1 Mainnet contracts are in GPAS activation review (gpas.gno.land). Use onyx-1 or Sandbox while GPAS completes.",
          true
        );
      } else {
        showToast("err", `Live RPC error: ${msg}`);
      }
    }
  }, [mode, network, activeMarketId, sim, liveClient, walletAddr, adenaConnected, showToast]);

  // Silently re-sync Adena session across tab close / browser restart / unlock
  useEffect(() => {
    let cancelled = false;
    try {
      if (window.localStorage.getItem("kestrel_adena_connected") !== "1") return;
    } catch {
      return;
    }

    const tryRestore = async () => {
      const session = await liveClient.restoreAdenaSession();
      if (!cancelled && session) {
        setAdenaAddr(session.address);
        setWalletAddr((prev) => (mode === "sim" ? prev : session.address));
        setNativeUgnot(session.ugnotBalance);
        setAdenaConnected(true);
        try {
          window.localStorage.setItem("kestrel_adena_addr", session.address);
        } catch {
          // ignore
        }
        return true;
      }
      return false;
    };

    // Poll up to 6s (20 x 300ms) for cold browser start where Adena injects late
    let attempts = 0;
    let timerId: number | null = null;
    const poll = async () => {
      if (cancelled) return;
      const ok = await tryRestore();
      if (!ok && !cancelled && attempts < 20) {
        attempts += 1;
        timerId = window.setTimeout(() => {
          void poll();
        }, 300);
      }
    };
    void poll();

    // Also re-sync when user returns to tab (e.g. right after unlocking Adena)
    const onFocus = () => {
      void tryRestore();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
      window.removeEventListener("focus", onFocus);
    };
  }, [liveClient, mode]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  // Global Cmd+K / Ctrl+K Command Palette shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Live onyx-1 block height & RPC latency heartbeat (every 12s)
  useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const st = await liveClient.getRpcStatus();
        if (!active) return;
        setRpcHeight(st.height);
        setRpcLatencyMs(st.latencyMs);
      } catch {
        // ignore transient RPC status failure
      }
    };
    poll();
    const timer = window.setInterval(poll, 12_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [liveClient]);

  // Real-time GNOT & BTC global USD index polling (every 30s)
  useEffect(() => {
    let active = true;
    const pollSpot = async () => {
      const feed = await fetchLiveSpotPrices();
      if (active && feed) setSpotFeed(feed);
    };
    void pollSpot();
    const timer = window.setInterval(pollSpot, 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  // Optional Sandbox Autonomous Market Flow (fills resting limit & grid orders live)
  useEffect(() => {
    if (mode !== "sim" || !liveFlow) return;
    const timer = window.setInterval(() => {
      const evt = sim.simulateExternalFlow(activeMarketId);
      if (evt) {
        setMarkets(sim.getMarkets());
        setOrderbook(sim.getOrderbook(activeMarketId, 12));
        setTrades(sim.getTrades(activeMarketId, 24));
        setUserState(sim.getUserState());
        setVolRegime(sim.getVolRegime(activeMarketId));
        if (evt.filledUser) {
          setMission((m) => ({ ...m, fill: true }));
          showToast("ok", evt.summary);
        }
      }
    }, 3500);
    return () => window.clearInterval(timer);
  }, [mode, liveFlow, sim, activeMarketId, showToast]);

  const activeMarket = markets.find((m) => m.id === activeMarketId) || markets[0];
  const priceDecimals = activeMarketId === "kBTC-kUSD" ? 2 : activeMarketId === "GNOT-kBTC" ? 6 : 4;

  const switchToSandbox = useCallback(() => {
    setMode("sim");
    setWalletAddr(sim.traderAddress);
    setMarketMenuOpen(false);
    showToast("ok", "Sandbox Mode active — instant local execution with funded balances");
  }, [sim.traderAddress, showToast]);

  const switchToNetwork = useCallback(
    (target: LiveNetwork) => {
      setNetwork(target);
      setMode("live");
      setWalletAddr(adenaConnected && adenaAddr ? adenaAddr : LIVE_DEFAULT_VIEW_ADDR);
      setMarketMenuOpen(false);
      setToast(null);
      try {
        window.localStorage.setItem("kestrel_live_network", target);
      } catch {
        // ignore storage errors
      }
    },
    [adenaConnected, adenaAddr]
  );

  const switchToMainnet = useCallback(() => switchToNetwork("mainnet"), [switchToNetwork]);
  const switchToTestnet = useCallback(() => switchToNetwork("testnet"), [switchToNetwork]);

  // Sync active Adena account / network changes when wallet events fire
  useEffect(() => {
    if (!adenaConnected || !window.adena?.On) return;
    const syncAccount = async () => {
      try {
        const acc = await window.adena?.GetAccount();
        if (acc?.data?.address) {
          setAdenaAddr(acc.data.address);
          setWalletAddr(acc.data.address);
          setNativeUgnot(parseUgnotBalance(acc.data.coins));
          try {
            window.localStorage.setItem("kestrel_adena_addr", acc.data.address);
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore transient wallet sync failure
      }
    };
    window.adena.On("changedAccount", () => {
      void syncAccount();
    });
    window.adena.On("changedNetwork", () => {
      void syncAccount();
    });
  }, [adenaConnected]);

  const handleConnectAdena = async () => {
    setMarketMenuOpen(false);
    try {
      const { address, ugnotBalance } = await liveClient.connectAdena();
      setAdenaAddr(address);
      setWalletAddr(address);
      setNativeUgnot(ugnotBalance);
      setAdenaConnected(true);
      setMode("live");
      try {
        window.localStorage.setItem("kestrel_adena_connected", "1");
        window.localStorage.setItem("kestrel_adena_addr", address);
      } catch {
        // ignore storage errors
      }
      if (ugnotBalance <= 0) {
        showToast(
          "err",
          chainId === "gnoland-1"
            ? `Connected ${address.slice(0, 8)}...${address.slice(-4)} on gnoland-1 with 0 GNOT. Fund wallet with native GNOT for gas/deposit.`
            : `Connected ${address.slice(0, 8)}...${address.slice(-4)} on onyx-1 with 0 GNOT. Claim testnet GNOT at ${ONYX_FAUCET_URL} for gas/deposit.`,
          true
        );
      } else {
        showToast("ok", `Adena connected on ${chainId}: ${address.slice(0, 10)}...${address.slice(-6)}`);
      }
    } catch (err) {
      showToast("err", (err as Error).message, true);
    }
  };

  const handleDisconnectAdena = useCallback(() => {
    setAdenaConnected(false);
    setAdenaAddr(null);
    setNativeUgnot(null);
    setWalletBalances({ ugnot: 0, kUSD: 0, kBTC: 0 });
    setWalletAddr(LIVE_DEFAULT_VIEW_ADDR);
    try {
      window.localStorage.removeItem("kestrel_adena_connected");
      window.localStorage.removeItem("kestrel_adena_addr");
    } catch {
      // ignore storage errors
    }
    showToast("ok", "Adena wallet disconnected");
  }, [showToast]);

  const runAction = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      const msg = await fn();
      await refresh();
      showToast("ok", msg);
      if (mode === "live") {
        window.setTimeout(() => {
          void refresh();
        }, 2200);
      }
    } catch (err) {
      setVaultOpen(false);
      const msg = formatChainError((err as Error).message, chainId);
      const lower = msg.toLowerCase();
      showToast(
        "err",
        msg,
        lower.includes("adena") ||
          lower.includes("faucet.gno.land") ||
          lower.includes("0 gnot") ||
          lower.includes("invalidpubkey") ||
          lower.includes("insufficient") ||
          lower.includes("storage deposit")
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceLimit = (side: OrderSide, priceScaled: number, qtyScaled: number, tif: OrderTIF) =>
    runAction(async () => {
      if (mode === "sim") {
        return sim.placeLimit(activeMarketId, side, priceScaled, qtyScaled, tif);
      }
      if (!adenaConnected) throw new Error(`Adena wallet is required to sign live ${chainId} transactions.`);
      await liveClient.placeLimit(walletAddr, activeMarketId, side, priceScaled, qtyScaled, tif);
      return `Limit order broadcast to ${chainId}`;
    });

  const handlePlaceMarket = (side: OrderSide, qtyScaled: number) =>
    runAction(async () => {
      if (mode === "sim") {
        return sim.placeMarket(activeMarketId, side, qtyScaled);
      }
      if (!adenaConnected) throw new Error(`Adena wallet is required to sign live ${chainId} transactions.`);
      await liveClient.placeMarket(walletAddr, activeMarketId, side, qtyScaled);
      return `Market order broadcast to ${chainId}`;
    });

  const handlePlaceGrid = (lowerScaled: number, upperScaled: number, levels: number, qtyScaled: number) =>
    runAction(async () => {
      if (mode === "sim") {
        const res = sim.placeGrid(activeMarketId, lowerScaled, upperScaled, levels, qtyScaled);
        setMission((m) => ({ ...m, grid: true }));
        return res;
      }
      if (!adenaConnected) throw new Error(`Adena wallet is required to sign live ${chainId} transactions.`);
      await liveClient.placeGrid(walletAddr, activeMarketId, lowerScaled, upperScaled, levels, qtyScaled);
      return `1-TX Atomic Grid (${levels} levels) broadcast to ${chainId}`;
    });

  const handleCancel = (marketId: string, orderId: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.cancelOrder(marketId, orderId);
        return `Order #${orderId} cancelled & escrow refunded`;
      }
      if (!adenaConnected) throw new Error("Connect Adena to cancel live orders.");
      await liveClient.cancelOrder(walletAddr, marketId, orderId);
      return `Cancel #${orderId} broadcast to ${chainId}`;
    });

  const handleFaucet = (symbol: "kUSD" | "kBTC") =>
    runAction(async () => {
      if (mode === "sim") {
        sim.faucet(symbol);
        return `Minted ${symbol} in Sandbox`;
      }
      if (!adenaConnected) throw new Error(`Connect Adena to mint ${symbol} on ${chainId}.`);
      await liveClient.faucet(walletAddr, symbol);
      return `Minted & deposited ${symbol} on ${chainId}`;
    });

  const handleDeposit = (asset: string, amountScaled: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.deposit(asset, amountScaled);
        return `Deposited ${fmtScaled(amountScaled, asset === "kUSD" ? 2 : 4)} ${assetLabel(asset)}`;
      }
      if (!adenaConnected) throw new Error("Connect Adena to deposit.");
      if (asset === "ugnot") {
        await liveClient.depositGNOT(walletAddr, amountScaled);
      } else {
        await liveClient.depositToken(walletAddr, asset as "kUSD" | "kBTC", amountScaled);
      }
      return `Deposit broadcast to ${chainId}`;
    });

  const handleWithdraw = (asset: string, amountScaled: number) =>
    runAction(async () => {
      if (mode === "sim") {
        sim.withdraw(asset, amountScaled);
        return `Withdrew ${fmtScaled(amountScaled, asset === "kUSD" ? 2 : 4)} ${assetLabel(asset)}`;
      }
      if (!adenaConnected) throw new Error("Connect Adena to withdraw.");
      if (asset === "ugnot") {
        await liveClient.withdrawGNOT(walletAddr, amountScaled);
      } else {
        await liveClient.withdrawToken(walletAddr, asset, amountScaled);
      }
      return `Withdraw broadcast to ${chainId}`;
    });

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[#08080a] text-[#fafafa]">
      {/* === 1. COMPACT 44PX TOP NAV BAR === */}
      <header className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.08] bg-[#09090b] px-3 text-xs">
        <div className="flex items-center gap-5">
          <button
            onClick={onBackHome}
            title="Back to Kestrel Landing Page"
            className="flex items-center gap-2 font-semibold tracking-tight transition hover:opacity-85"
          >
            <KestrelLogo size={24} variant="dark" />
            <span className="text-sm text-white">kestrel</span>
          </button>

          <nav className="hidden items-center gap-4 text-[11px] font-medium md:flex">
            <span className="text-white">Trade</span>
            <button
              onClick={() => {
                setMarketMenuOpen(false);
                setVaultOpen(true);
              }}
              className="text-[#8e8e96] transition hover:text-white"
            >
              {mode === "live" && chainId === "gnoland-1" ? "Vault" : "Vault & Faucet"}
            </button>
            <a
              href={`${explorerBase}/r/${namespace}/${dexSubpath}:${activeMarket.id}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#8e8e96] transition hover:text-white"
            >
              gnoweb SVG <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={`${explorerBase}/r/${namespace}/volhook`}
              target="_blank"
              rel="noreferrer"
              className="text-[#8e8e96] transition hover:text-white"
            >
              VolGuard
            </a>
            <button
              type="button"
              onClick={() => {
                setMarketMenuOpen(false);
                setProofOpen(true);
                setMission((m) => ({ ...m, proof: true }));
              }}
              className="inline-flex items-center gap-1 text-[#8e8e96] transition hover:text-white"
            >
              <ShieldCheck className="h-3 w-3" /> Proof
            </button>
            <button
              type="button"
              onClick={() => {
                setMarketMenuOpen(false);
                setGuideOpen(true);
              }}
              className="inline-flex items-center gap-1 text-[#8e8e96] transition hover:text-white"
            >
              <HelpCircle className="h-3 w-3" /> Guide
            </button>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {/* Quick Cmd+K Trigger */}
          <button
            type="button"
            onClick={() => setCmdOpen(true)}
            title="Open Command Palette (Ctrl+K)"
            className="hidden items-center gap-1 rounded-md border border-white/[0.09] bg-[#131317] px-2 py-1 font-mono-num text-[10px] text-[#8e8e96] transition hover:border-white/30 hover:text-white xl:inline-flex"
          >
            <Command className="h-2.5 w-2.5" />K
          </button>

          {/* Sandbox Autonomous Market Flow Toggle */}
          {mode === "sim" && (
            <button
              type="button"
              onClick={() => {
                const next = !liveFlow;
                setLiveFlow(next);
                if (next) setMission((m) => ({ ...m, flow: true }));
                showToast(
                  "ok",
                  next
                    ? "Live Market Flow ON — autonomous bots will fill resting orders"
                    : "Live Market Flow paused"
                );
              }}
              className={`hidden items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition sm:inline-flex ${
                liveFlow
                  ? "border-[#22c55e]/50 bg-[#22c55e]/15 text-[#22c55e]"
                  : "border-white/[0.1] bg-[#131317] text-[#8e8e96] hover:text-white"
              }`}
            >
              <Activity className={`h-3 w-3 ${liveFlow ? "animate-pulse" : ""}`} />
              {liveFlow ? "Flow ON" : "Live Flow"}
            </button>
          )}
          {/* 3-Way Network Segmented Pill: Sandbox | onyx-1 | Mainnet */}
          <div className="flex items-center rounded-md border border-white/[0.1] bg-[#131317] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={switchToSandbox}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                mode === "sim" ? "bg-white text-[#08080a] font-semibold" : "text-[#8e8e96] hover:text-white"
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span className="hidden sm:inline">Sandbox</span>
              <span className="sm:hidden">Sim</span>
            </button>
            <button
              type="button"
              onClick={switchToTestnet}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                mode === "live" && network === "testnet"
                  ? "bg-white text-[#08080a] font-semibold"
                  : "text-[#8e8e96] hover:text-white"
              }`}
            >
              onyx-1
            </button>
            <button
              type="button"
              onClick={switchToMainnet}
              className={`flex items-center gap-1 rounded px-2 py-0.5 font-medium transition ${
                mode === "live" && network === "mainnet"
                  ? "bg-white text-[#08080a] font-semibold"
                  : "text-[#8e8e96] hover:text-white"
              }`}
            >
              <Radio className="h-3 w-3" /> Mainnet
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMarketMenuOpen(false);
              setVaultOpen(true);
            }}
            className="hidden items-center gap-1 rounded-md border border-white/[0.1] bg-[#131317] px-2.5 py-1 text-[11px] font-medium text-white transition hover:border-white/35 sm:inline-flex"
          >
            <Landmark className="h-3 w-3" /> Deposit
          </button>

          <button
            type="button"
            onClick={adenaConnected ? () => setWalletModalOpen(true) : handleConnectAdena}
            className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1 text-[11px] font-semibold text-[#08080a] transition hover:bg-[#e4e4e7]"
          >
            {adenaConnected ? (
              <span className="h-1.5 w-1.5 rounded-full bg-[#16a34a]" />
            ) : (
              <Wallet className="h-3 w-3" />
            )}
            {adenaConnected ? `${walletAddr.slice(0, 7)}...${walletAddr.slice(-4)}` : "Connect"}
          </button>

          <button
            type="button"
            onClick={refresh}
            title="Refresh chain state"
            className="rounded-md border border-white/[0.08] p-1 text-[#8e8e96] transition hover:border-white/25 hover:text-white"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* === 2. COMPACT 46PX MARKET TICKER BAR === */}
      <div className="relative z-20 flex shrink-0 flex-wrap items-center gap-x-6 gap-y-1.5 border-b border-white/[0.08] bg-[#0b0b0d] px-3 py-1.5 text-xs">
        {/* Pair Dropdown with Click-Outside Dismissal */}
        <div ref={marketMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setMarketMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#141418] px-2.5 py-1 text-sm font-semibold text-white transition hover:border-white/25 hover:bg-[#1a1a20]"
          >
            <span>{activeMarket.id}</span>
            <span className="rounded bg-white/[0.12] px-1.5 py-0.5 text-[10px] font-semibold text-white">SPOT</span>
            <ChevronDown className={`h-3.5 w-3.5 text-[#8e8e96] transition-transform ${marketMenuOpen ? "rotate-180" : ""}`} />
          </button>

          {marketMenuOpen && (
            <div className="absolute left-0 mt-1.5 w-56 rounded-lg border border-white/[0.12] bg-[#111114] p-1.5 shadow-2xl">
              {markets.map((m) => {
                const dec = m.id === "kBTC-kUSD" ? 2 : m.id === "GNOT-kBTC" ? 6 : 4;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setActiveMarketId(m.id);
                      setSelectedPrice(null);
                      setMarketMenuOpen(false);
                    }}
                    className={`flex w-full items-center justify-between rounded-md px-2.5 py-2 text-left text-xs transition ${
                      m.id === activeMarketId ? "bg-white/[0.1] font-semibold text-white" : "text-[#d4d4d8] hover:bg-white/[0.05]"
                    }`}
                  >
                    <span>{m.id}</span>
                    <span className="font-mono-num">{fmtScaled(m.lastPrice || m.midPrice, dec)}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Inline Ticker Metrics */}
        <div>
          <div className="text-[10px] text-[#71717a]">Mark</div>
          <div className="font-mono-num font-semibold text-white">
            {fmtScaled(activeMarket.lastPrice || activeMarket.midPrice, priceDecimals)}
          </div>
        </div>
        {spotFeed && (
          <div>
            <div className="text-[10px] text-[#71717a]">Live Spot Index</div>
            <div className="font-mono-num flex items-center gap-1.5 font-medium text-[#e4e4e7]">
              {activeMarket.id === "kBTC-kUSD" ? (
                <>
                  <span>${spotFeed.btcUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
                  <span
                    className={`text-[10px] ${spotFeed.btcChange24h >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"}`}
                  >
                    {spotFeed.btcChange24h >= 0 ? "+" : ""}
                    {spotFeed.btcChange24h.toFixed(1)}%
                  </span>
                </>
              ) : activeMarket.id === "GNOT-kBTC" && spotFeed.gnotUsd > 0 ? (
                <span>{(spotFeed.gnotUsd / spotFeed.btcUsd).toFixed(7)}</span>
              ) : spotFeed.gnotUsd > 0 ? (
                <>
                  <span>${spotFeed.gnotUsd.toFixed(4)}</span>
                  <span
                    className={`text-[10px] ${spotFeed.gnotChange24h >= 0 ? "text-[#22c55e]" : "text-[#ef4444]"}`}
                  >
                    {spotFeed.gnotChange24h >= 0 ? "+" : ""}
                    {spotFeed.gnotChange24h.toFixed(1)}%
                  </span>
                </>
              ) : (
                <span>—</span>
              )}
            </div>
          </div>
        )}
        <div>
          <div className="text-[10px] text-[#71717a]">Oracle TWAP</div>
          <div className="font-mono-num font-medium text-[#e4e4e7]">{fmtScaled(activeMarket.twap, priceDecimals)}</div>
        </div>
        <div>
          <div className="text-[10px] text-[#71717a]">Best Bid / Ask</div>
          <div className="font-mono-num">
            <span className="text-[#22c55e]">{fmtScaled(activeMarket.bestBid, priceDecimals)}</span>
            <span className="text-[#52525b]"> / </span>
            <span className="text-[#ef4444]">{fmtScaled(activeMarket.bestAsk, priceDecimals)}</span>
          </div>
        </div>
        <div>
          <div className="text-[10px] text-[#71717a]">Spread</div>
          <div className="font-mono-num text-[#d4d4d8]">{activeMarket.spreadBps} bps</div>
        </div>
        <div>
          <div className="text-[10px] text-[#71717a]">Volume</div>
          <div className="font-mono-num text-white">
            {fmtScaled(activeMarket.volumeBase, 2)} {assetLabel(activeMarket.baseAsset)}
          </div>
        </div>
        <div className="hidden sm:block">
          <div className="text-[10px] text-[#71717a]">Attached Hook Realm</div>
          <div className="font-mono-num flex items-center gap-1.5">
            <span className="text-white">
              {activeMarket.hookName.includes("Loyalty") ? "LoyaltyVIP" : `VolGuard · ${volRegime.regime}`}
            </span>
            <span className="text-[#8e8e96]">
              ({activeMarket.hookName.includes("Loyalty") ? `${activeMarket.takerFeeBps} / ${activeMarket.makerFeeBps}` : `${volRegime.takerFeeBps} / ${volRegime.makerFeeBps}`} bps)
            </span>
          </div>
        </div>
      </div>

      {/* === INTERACTIVE 4-STEP SANDBOX DEMO MISSION BAR === */}
      {mode === "sim" && !missionDismissed && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] bg-[#101014] px-3 py-1.5 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded bg-white/[0.08] px-2 py-0.5 font-mono-num text-[10px] font-semibold text-white">
              <Sparkles className="h-2.5 w-2.5" /> SANDBOX DEMO
            </span>
            {[
              {
                key: "grid",
                done: mission.grid,
                label: "1. Deploy AI Grid",
                onClick: () => {
                  setBottomTab("copilot");
                  setMobilePane("account");
                },
              },
              {
                key: "flow",
                done: mission.flow,
                label: "2. Enable Live Flow",
                onClick: () => {
                  setLiveFlow(true);
                  setMission((m) => ({ ...m, flow: true }));
                  showToast("ok", "Live Market Flow ON — watch bots fill your resting orders");
                },
              },
              {
                key: "fill",
                done: mission.fill,
                label: "3. Watch Fill + Rebate",
                onClick: () => {
                  setBottomTab("fills");
                  setMobilePane("account");
                },
              },
              {
                key: "proof",
                done: mission.proof,
                label: "4. Verify On-Chain Proof",
                onClick: () => {
                  setProofOpen(true);
                  setMission((m) => ({ ...m, proof: true }));
                },
              },
            ].map((step) => (
              <button
                key={step.key}
                type="button"
                onClick={step.onClick}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] transition ${
                  step.done
                    ? "border-[#22c55e]/40 bg-[#22c55e]/12 text-[#22c55e]"
                    : "border-white/[0.1] bg-white/[0.03] text-[#d4d4d8] hover:border-white/30 hover:text-white"
                }`}
              >
                {step.done && <Check className="h-2.5 w-2.5" />}
                <span>{step.label}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            aria-label="Dismiss sandbox mission"
            onClick={() => setMissionDismissed(true)}
            className="rounded p-0.5 text-[#71717a] hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* === 3. EDGE-TO-EDGE 1PX HAIRLINE-DIVIDED 3-COLUMN WORKSTATION (100DVH ON BOTH MOBILE & DESKTOP) === */}
      <main className="flex min-h-0 flex-1 flex-col bg-[#0b0b0d] pb-12 lg:grid lg:grid-cols-12 lg:gap-[1px] lg:bg-white/[0.08] lg:pb-0">
        {/* LEFT COLUMN (Interactive Chart + Scrollable Bottom Blotter) */}
        <div
          className={`min-h-0 flex-1 flex-col bg-[#0b0b0d] lg:col-span-7 lg:flex lg:gap-[1px] lg:bg-white/[0.08] ${
            mobilePane === "chart" || mobilePane === "account" ? "flex" : "hidden"
          }`}
        >
          {/* Chart Container (fills 100% height on mobile Chart tab, 58% on desktop) */}
          <div
            className={`min-h-0 flex-1 flex-col bg-[#0b0b0d] lg:flex lg:h-[58%] lg:flex-none lg:shrink-0 ${
              mobilePane === "chart" ? "flex" : "hidden"
            }`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-3 py-1.5 text-[11px]">
              <div className="flex items-center gap-3 font-medium">
                <button
                  type="button"
                  onClick={() => setChartMode("candles")}
                  className={`inline-flex items-center gap-1.5 transition ${
                    chartMode === "candles" ? "text-white" : "text-[#787880] hover:text-white"
                  }`}
                >
                  <CandlestickChart className="h-3.5 w-3.5" /> Price
                </button>
                <button
                  type="button"
                  onClick={() => setChartMode("depth")}
                  className={`inline-flex items-center gap-1.5 transition ${
                    chartMode === "depth" ? "text-white" : "text-[#787880] hover:text-white"
                  }`}
                >
                  <AreaChart className="h-3.5 w-3.5" /> Depth
                </button>
              </div>
              <span className="font-mono-num text-[10px] text-[#71717a]">
                {mode === "live" ? `ABCI vm/qeval · ${chainId}` : "Instant Sandbox Engine"}
              </span>
            </div>

            <div className="min-h-0 flex-1">
              {chartMode === "candles" ? (
                <PriceChart
                  market={activeMarket}
                  trades={trades}
                  priceDecimals={priceDecimals}
                  openOrders={userState.openOrders}
                />
              ) : (
                <DepthChart orderbook={orderbook} priceDecimals={priceDecimals} />
              )}
            </div>
          </div>

          {/* Bottom Tabbed Account Panel (fills 100% height on mobile Account tab, remaining 42% on desktop) */}
          <div
            className={`min-h-0 flex-1 flex-col bg-[#0b0b0d] lg:flex ${
              mobilePane === "account" ? "flex" : "hidden"
            }`}
          >
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-3 text-[11px] font-medium">
              <div className="flex items-center gap-5">
                {(
                  [
                    ["orders", `Open Orders (${userState.openOrders.length})`],
                    ["balances", "Balances"],
                    ["fills", `Trade History (${trades.length})`],
                    ["hook", "VolGuard Hook"],
                    ["copilot", "AI Copilot (MCP)"],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setBottomTab(key)}
                    className={`inline-flex items-center gap-1 border-b-2 py-2 transition ${
                      bottomTab === key
                        ? "border-white text-white"
                        : "border-transparent text-[#787880] hover:text-white"
                    }`}
                  >
                    {key === "copilot" && <Bot className="h-3 w-3" />}
                    {label}
                  </button>
                ))}
              </div>
              <span className="font-mono-num hidden text-[10px] text-[#71717a] sm:inline">
                {userState.address.slice(0, 14)}...{userState.address.slice(-6)}
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              {bottomTab === "orders" &&
                (userState.openOrders.length === 0 ? (
                  <div className="py-6 text-center text-xs text-[#71717a]">No open orders</div>
                ) : (
                  <table className="w-full text-left text-[11px]">
                    <thead className="text-[10px] text-[#71717a]">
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
                          <td className="py-1.5 text-[#8e8e96]">#{o.id}</td>
                          <td className="font-sans font-medium text-white">{o.marketId}</td>
                          <td className={o.side === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                            {o.side === 0 ? "Buy" : "Sell"}
                          </td>
                          <td className="text-white">{fmtScaled(o.price, o.marketId === "kBTC-kUSD" ? 2 : 4)}</td>
                          <td className="text-[#d4d4d8]">
                            {fmtScaled(o.remaining, 3)} / {fmtScaled(o.origQty, 3)}
                          </td>
                          <td className="text-[#71717a]">#{o.height}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => handleCancel(o.marketId, o.id)}
                              disabled={busy}
                              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] text-[#ef4444] transition hover:bg-[#ef4444]/15"
                            >
                              <Trash2 className="h-3 w-3" /> Cancel
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ))}

              {bottomTab === "balances" && (
                <table className="w-full text-left text-[11px]">
                  <thead className="text-[10px] text-[#71717a]">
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
                      const dec = a === "kUSD" ? 2 : 4;
                      return (
                        <tr key={a} className="hover:bg-white/[0.03]">
                          <td className="py-2 font-sans font-semibold text-white">{assetLabel(a)}</td>
                          <td className="text-[#22c55e]">{fmtScaled(bal.available, dec)}</td>
                          <td className="text-[#8e8e96]">{fmtScaled(bal.locked, dec)}</td>
                          <td className="text-right">
                            <button
                              type="button"
                              onClick={() => setVaultOpen(true)}
                              className="font-sans text-[11px] font-medium text-white hover:underline"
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
                  <thead className="text-[10px] text-[#71717a]">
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
                        <td className="py-1.5 text-[#8e8e96]">#{tr.tradeId}</td>
                        <td className={tr.takerSide === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                          {tr.takerSide === 0 ? "Buy" : "Sell"}
                        </td>
                        <td className="text-white">{fmtScaled(tr.price, priceDecimals)}</td>
                        <td className="text-[#d4d4d8]">{fmtScaled(tr.baseQty, 3)}</td>
                        <td className="text-[#8e8e96]">{fmtScaled(tr.quoteQty, 2)}</td>
                        <td className="text-right text-[#71717a]">#{tr.height}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {bottomTab === "hook" && (
                <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                  <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-3">
                    <div className="text-[10px] text-[#71717a]">Active Regime</div>
                    <div className="font-mono-num mt-1 font-semibold text-white">{volRegime.regime}</div>
                  </div>
                  <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-3">
                    <div className="text-[10px] text-[#71717a]">EWMA Volatility</div>
                    <div className="font-mono-num mt-1 font-semibold text-white">{volRegime.ewmaVolBps} bps</div>
                  </div>
                  <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-3">
                    <div className="text-[10px] text-[#71717a]">Taker / Maker Fee</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#22c55e]">
                      {volRegime.takerFeeBps} / {volRegime.makerFeeBps} bps
                    </div>
                  </div>
                  <div className="rounded-md border border-white/[0.07] bg-[#09090b] p-3">
                    <div className="text-[10px] text-[#71717a]">Circuit Breaker</div>
                    <div className="font-mono-num mt-1 font-semibold text-[#d4d4d8]">
                      ±{volRegime.circuitBreakerBps / 100}% ({volRegime.ordersBlocked} blocked)
                    </div>
                  </div>
                </div>
              )}

              {bottomTab === "copilot" && (
                <AiCopilotPanel
                  market={activeMarket}
                  orderbook={orderbook}
                  userState={userState}
                  volRegime={volRegime}
                  priceDecimals={priceDecimals}
                  busy={busy}
                  mode={mode}
                  chainId={chainId}
                  adenaConnected={adenaConnected}
                  nativeUgnot={nativeUgnot}
                  onConnectAdena={handleConnectAdena}
                  onOpenVault={() => {
                    setMarketMenuOpen(false);
                    setVaultOpen(true);
                  }}
                  onLoadGridPreset={(preset) => {
                    setGridPreset(preset);
                    showToast("ok", `Loaded AI ${preset.levels}-level Grid into Order Ticket`);
                  }}
                  onDeployGridDirect={handlePlaceGrid}
                />
              )}
            </div>
          </div>
        </div>

        {/* MIDDLE COLUMN (Order Book / Trades) */}
        <div
          className={`min-h-0 flex-1 lg:col-span-2 lg:block lg:flex-none ${
            mobilePane === "book" ? "flex flex-col" : "hidden"
          }`}
        >
          <OrderbookPanel
            market={activeMarket}
            orderbook={orderbook}
            trades={trades}
            priceDecimals={priceDecimals}
            onSelectPrice={(p) => {
              setSelectedPrice(p);
              setMobilePane("trade");
            }}
          />
        </div>

        {/* RIGHT COLUMN (Order Entry Ticket + Anchored Vault Equity) */}
        <div
          className={`min-h-0 flex-1 lg:col-span-3 lg:block lg:flex-none ${
            mobilePane === "trade" ? "flex flex-col" : "hidden"
          }`}
        >
          <OrderTicket
            market={activeMarket}
            orderbook={orderbook}
            userState={userState}
            volRegime={volRegime}
            selectedPrice={selectedPrice}
            gridPreset={gridPreset}
            priceDecimals={priceDecimals}
            busy={busy}
            mode={mode}
            chainId={chainId}
            adenaConnected={adenaConnected}
            nativeUgnot={nativeUgnot}
            onConnectAdena={handleConnectAdena}
            onSwitchToSim={switchToSandbox}
            onOpenVault={() => {
              setMarketMenuOpen(false);
              setVaultOpen(true);
            }}
            onPlaceLimit={handlePlaceLimit}
            onPlaceMarket={handlePlaceMarket}
            onPlaceGrid={handlePlaceGrid}
          />
        </div>
      </main>

      {/* Non-Overlapping Bottom-Right Toast with Dismiss + 1-Click Sandbox Fallback */}
      {toast && (
        <div
          className={`animate-pro-toast fixed right-4 bottom-9 z-[80] flex max-w-md items-center gap-3 rounded-lg border px-3.5 py-2.5 text-xs font-medium shadow-2xl ${
            toast.kind === "ok"
              ? "border-white/25 bg-[#151519] text-white"
              : "border-[#ef4444]/45 bg-[#1a0b0c] text-[#fca5a5]"
          }`}
        >
          <span className="leading-snug">{toast.msg}</span>
          {toast.offerSandbox && mode !== "sim" && (
            <button
              type="button"
              onClick={() => {
                setVaultOpen(false);
                switchToSandbox();
              }}
              className="shrink-0 rounded bg-white px-2 py-1 text-[10px] font-semibold text-[#08080a] transition hover:bg-[#e4e4e7]"
            >
              Use Sandbox
            </button>
          )}
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setToast(null)}
            className="shrink-0 rounded p-0.5 text-white/60 transition hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* === MOBILE-NATIVE BOTTOM TAB BAR (< lg screens) === */}
      <nav
        aria-label="Mobile terminal navigation"
        className="fixed right-0 bottom-0 left-0 z-40 grid h-12 grid-cols-4 border-t border-white/[0.1] bg-[#09090b] text-[10.5px] font-medium lg:hidden"
      >
        {(
          [
            ["chart", "Chart", CandlestickChart],
            ["book", "Book", BookOpen],
            ["trade", "Trade", SlidersHorizontal],
            ["account", "Account", Layers],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            onClick={() => setMobilePane(key)}
            className={`flex flex-col items-center justify-center gap-0.5 transition ${
              mobilePane === key ? "text-white" : "text-[#71717a]"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* === 4. COMPACT 26PX BOTTOM STATUS BAR (DESKTOP) === */}
      <footer className="hidden h-6 shrink-0 items-center justify-between border-t border-white/[0.08] bg-[#09090b] px-3 font-mono-num text-[10px] text-[#71717a] lg:flex">
        <div className="flex items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-[#22c55e]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#22c55e]" />
            {mode === "live" ? `Online · ${chainId}` : liveFlow ? "Sandbox · Flow ON" : "Sandbox Mode"}
          </span>
          {rpcHeight && (
            <span className="hidden text-[#a1a1aa] sm:inline">
              Block #{rpcHeight.toLocaleString()} {rpcLatencyMs ? `· ${rpcLatencyMs}ms` : ""}
            </span>
          )}
          <span className="hidden items-center gap-1 md:inline-flex">
            <ShieldCheck className="h-3 w-3 text-white" /> VolGuard {volRegime.regime}
          </span>
        </div>
        <div className="flex items-center gap-4">
          <button type="button" onClick={() => setCmdOpen(true)} className="hidden hover:text-white sm:inline">
            Ctrl+K
          </button>
          <span className="hidden sm:inline">GnoVM v1.9.0</span>
          <a
            href={`${explorerBase}/r/${namespace}/${dexSubpath}`}
            target="_blank"
            rel="noreferrer"
            className="hover:text-white"
          >
            {explorerHost}
          </a>
        </div>
      </footer>

      <VaultModal
        open={vaultOpen}
        onClose={() => setVaultOpen(false)}
        userState={userState}
        mode={mode}
        chainId={chainId}
        busy={busy}
        adenaConnected={adenaConnected}
        nativeUgnot={nativeUgnot}
        walletBalances={walletBalances}
        onFaucet={handleFaucet}
        onDeposit={handleDeposit}
        onWithdraw={handleWithdraw}
      />

      <WalletModal
        open={walletModalOpen}
        onClose={() => setWalletModalOpen(false)}
        address={adenaAddr || walletAddr}
        chainId={chainId}
        explorerBase={explorerBase}
        dexSubpath={dexSubpath}
        walletBalances={walletBalances}
        userState={userState}
        busy={busy}
        onRefresh={refresh}
        onDeposit={handleDeposit}
        onOpenVault={() => setVaultOpen(true)}
        onDisconnect={handleDisconnectAdena}
      />

      <OnChainProofModal
        open={proofOpen}
        onClose={() => setProofOpen(false)}
        liveClient={liveClient}
        namespace={namespace}
        dexSubpath={dexSubpath}
        chainId={chainId}
        rpcUrl={rpcUrl}
        explorerBase={explorerBase}
        marketId={activeMarket.id}
        rpcHeight={rpcHeight}
        rpcLatencyMs={rpcLatencyMs}
      />

      <CommandPalette
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        markets={markets}
        mode={mode}
        network={network}
        liveFlow={liveFlow}
        namespace={namespace}
        dexSubpath={dexSubpath}
        chainId={chainId}
        explorerBase={explorerBase}
        onSelectMarket={(id) => {
          setActiveMarketId(id);
          setSelectedPrice(null);
        }}
        onSwitchSandbox={switchToSandbox}
        onSwitchMainnet={switchToMainnet}
        onSwitchTestnet={switchToTestnet}
        onToggleLiveFlow={() => {
          if (mode !== "sim") switchToSandbox();
          setLiveFlow((v) => !v);
        }}
        onOpenVault={() => setVaultOpen(true)}
        onOpenProof={() => setProofOpen(true)}
        onOpenGuide={() => setGuideOpen(true)}
        onOpenAiCopilot={() => setBottomTab("copilot")}
      />

      <TerminalGuideModal
        open={guideOpen}
        chainId={chainId}
        onClose={dismissGuide}
        onStartSandbox={switchToSandbox}
      />
    </div>
  );
}
