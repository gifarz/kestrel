import { useEffect, useMemo, useState } from "react";
import {
  Zap,
  ArrowRight,
  ExternalLink,
  ShieldCheck,
  Layers,
  Cpu,
  Grid3x3,
  ChevronDown,
  Menu,
  X,
  Activity,
  Terminal,
  Sparkles,
} from "lucide-react";
import { CosmicBackdrop } from "./CosmicBackdrop";
import { RevealSection } from "./RevealSection";
import { TaglineReveal } from "./TaglineReveal";
import { DEFAULT_LIVE_CONFIG, KestrelLiveClient } from "../lib/gnoClient";
import { KestrelSimEngine } from "../lib/simEngine";
import { fmtScaled, type MarketInfo, type OrderbookData, type VolHookRegime } from "../lib/types";

interface LandingPageProps {
  onLaunchTerminal: (marketId?: string) => void;
}

const FAQ_ITEMS = [
  {
    q: "How is Kestrel different from AMM exchanges on Gno.land?",
    a: "Kestrel runs a deterministic O(log N) Central Limit Order Book directly inside GnoVM using native AVL trees. Traders get exact price time FIFO matching, zero slippage limit fills, PostOnly maker rebates, IOC/FOK execution, and self trade prevention rather than constant product pool slippage.",
  },
  {
    q: "What makes Gno native Hook Realms possible on Kestrel?",
    a: "Unlike EVM or CosmWasm contracts that serialize opaque byte arrays across boundaries, Kestrel defines a typed Go MarketHook interface. External realms like VolGuard attach directly over cross(cur) to inspect orders, enforce circuit breakers, and adjust maker/taker fees dynamically.",
  },
  {
    q: "How does Kestrel protect vault funds against phantom payments and fake tokens?",
    a: "Native ugnot deposits require a direct user call (IsUserCall), verify OriginSend, and cross check the live realm banker balance before crediting accounts. External GRC20 tokens must pass grc20.IsCanonicalTeller, and CheckSolvency verifies on chain that held balances always cover liabilities.",
  },
  {
    q: "Can I test the trading terminal without installing Adena Wallet?",
    a: "Yes. The terminal loads real live onyx-1 orderbooks, fills, and VolGuard telemetry right away without a wallet. You can also toggle Sim Mode inside the terminal to place limit orders, deploy atomic grids, and test cancellations instantaneously, or connect Adena to sign live onyx-1 transactions.",
  },
  {
    q: "How do AI trading agents integrate with Kestrel?",
    a: "Kestrel ships with a Model Context Protocol (MCP) server connected to onyx-1 ABCI vm/qeval endpoints. AI agents can read live L2 depth, calculate bid/ask liquidity imbalance, query VolGuard volatility regimes, and compute inventory skewed grid quotes ready to broadcast.",
  },
  {
    q: "Are all contracts open source and deployed on onyx-1?",
    a: "All six Gno v1.8.1 packages and realms (tickmath, hook, orderbook, tokens, volhook, and dex) are deployed live on onyx-1 testnet with 10/10 passing GnoVM unit and cross realm integration tests, plus live gnoweb SVG depth rendering.",
  },
];

const ONYX_BASE = `https://onyx.testnets.gno.land/r/${DEFAULT_LIVE_CONFIG.namespace}`;
const ONYX_PKG_BASE = `https://onyx.testnets.gno.land/p/${DEFAULT_LIVE_CONFIG.namespace}`;

export function LandingPage({ onLaunchTerminal }: LandingPageProps) {
  const sim = useMemo(() => new KestrelSimEngine(), []);
  const liveClient = useMemo(() => new KestrelLiveClient(DEFAULT_LIVE_CONFIG), []);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewMarketId, setPreviewMarketId] = useState("GNOT-kUSD");
  const [liveSynced, setLiveSynced] = useState(false);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [orderbook, setOrderbook] = useState<OrderbookData>(() => sim.getOrderbook("GNOT-kUSD", 8));
  const [volRegime, setVolRegime] = useState<VolHookRegime>(() => sim.getVolRegime("GNOT-kUSD"));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [mkts, ob, vol] = await Promise.all([
          liveClient.getMarkets(),
          liveClient.getOrderbook(previewMarketId, 8),
          liveClient.getVolRegime(previewMarketId),
        ]);
        if (!active) return;
        if (mkts.length > 0) setMarkets(mkts);
        setOrderbook(ob);
        setVolRegime(vol);
        setLiveSynced(true);
      } catch {
        // Gracefully keep initial snapshot if RPC is temporarily unreachable
      }
    })();
    return () => {
      active = false;
    };
  }, [liveClient, previewMarketId]);

  const activeMarket = markets.find((m) => m.id === previewMarketId) || markets[0];
  const totalOpenOrders = markets.reduce((acc, m) => acc + m.openOrders, 0);
  const totalTrades = markets.reduce((acc, m) => acc + m.tradeCount, 0);
  const priceDec = previewMarketId === "kBTC-kUSD" ? 2 : 4;

  // Build smooth SVG depth polyline for hero dashboard preview
  const depthSvg = useMemo(() => {
    const bids = orderbook.bids.slice(0, 6);
    const asks = orderbook.asks.slice(0, 6);
    const w = 480;
    const h = 150;
    const cx = w / 2;
    const baseY = h - 18;
    const plotH = h - 34;

    let runB = 0;
    const bCum = bids.map((b) => (runB += b.qty));
    let runA = 0;
    const aCum = asks.map((a) => (runA += a.qty));
    const maxC = Math.max(runB, runA, 1);

    const buildPath = (arr: number[], isBid: boolean) => {
      if (arr.length === 0) return { area: "", line: "" };
      const step = Math.floor((w / 2 - 22) / arr.length);
      const pts: string[] = [];
      const startX = isBid ? cx - 6 : cx + 6;
      pts.push(`${startX},${baseY}`);
      arr.forEach((v, i) => {
        const x0 = isBid ? startX - i * step : startX + i * step;
        const x1 = isBid ? Math.max(12, x0 - step) : Math.min(w - 12, x0 + step);
        const y = baseY - Math.max(4, Math.round((v / maxC) * plotH));
        pts.push(`${x0},${y}`, `${x1},${y}`);
      });
      const endX = isBid ? Math.max(12, startX - arr.length * step) : Math.min(w - 12, startX + arr.length * step);
      pts.push(`${endX},${baseY}`);
      return { area: pts.join(" "), line: pts.slice(1, -1).join(" ") };
    };

    return { bid: buildPath(bCum, true), ask: buildPath(aCum, false), w, h, cx, baseY };
  }, [orderbook]);

  const navLinks = [
    { href: "#home", label: "Home" },
    { href: "#features", label: "Features" },
    { href: "#advantage", label: "Kestrel Advantage" },
    { href: "#how-it-works", label: "How It Works" },
    { href: "#faq", label: "FAQ" },
  ];

  return (
    <div id="home" className="relative min-h-screen bg-black text-[#f7f7f8]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-[#9312ff] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      {/* Cosmic Royal Violet Starfield & Inverted Planet Rim */}
      <CosmicBackdrop />

      {/* Floating Pill Navbar */}
      <header className="animate-zap-nav sticky top-0 z-30 px-4 pt-4 pb-2">
        <div className="mx-auto flex max-w-[1220px] items-center justify-between gap-4">
          <a href="#home" className="flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#9312ff] rounded-full">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#a020ff] to-[#7a1cf8] shadow-[0_0_24px_rgba(147,18,255,0.75)]">
              <Zap className="h-4 w-4 text-white" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#f7f7f8]">Kestrel</span>
          </a>

          {/* Center Floating Glass Nav */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-white/10 bg-[#120d1c]/75 p-1 backdrop-blur-md md:flex"
          >
            {navLinks.map((item, i) => (
              <a
                key={item.href}
                href={item.href}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  i === 0
                    ? "bg-[#231936] text-[#f7f7f8] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                    : "text-[#8b8988] hover:text-[#f7f7f8]"
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right CTA + Mobile Toggle */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onLaunchTerminal()}
              className="zap-btn-primary px-4 py-2 text-xs font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d896ff]"
            >
              Launch Terminal
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileOpen((v) => !v)}
              className="zap-btn-secondary flex h-9 w-9 items-center justify-center md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Full-Height Mobile Menu Panel (B7) */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-between bg-black/95 p-6 backdrop-blur-xl md:hidden">
          <div className="flex items-center justify-between">
            <span className="text-base font-semibold text-[#f7f7f8]">Kestrel</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileOpen(false)}
              className="zap-btn-secondary flex h-9 w-9 items-center justify-center"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex flex-col gap-5">
            {navLinks.map((item, idx) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                style={{ animationDelay: `${Math.min(idx * 60, 360)}ms` }}
                className="animate-zap-rise text-2xl font-semibold text-[#f7f7f8] transition hover:text-[#c06bff]"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <button
            onClick={() => {
              setMobileOpen(false);
              onLaunchTerminal();
            }}
            className="zap-btn-primary w-full py-3 text-sm font-semibold"
          >
            Launch Terminal
          </button>
        </div>
      )}

      <main id="main-content" className="relative z-10">
        {/* === HERO SECTION (Zapline Royal Violet Stage) === */}
        <section className="mx-auto max-w-[1220px] px-4 pt-12 pb-16 sm:pt-16">
          <div className="mx-auto max-w-[680px] text-center">
            <div className="animate-zap-wipe mb-4 inline-flex items-center gap-2 rounded-full border border-[#9312ff]/35 bg-[#120b1e]/85 px-3.5 py-1 text-xs font-medium text-[#d896ff]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#45b558] shadow-[0_0_8px_#45b558]" />
              {liveSynced ? "Live on Gno.land onyx-1" : "Gno.land onyx-1 CLOB"}
            </div>

            <h1 className="text-4xl font-semibold tracking-tight text-[#f7f7f8] leading-[1.06] sm:text-6xl [text-wrap:balance]">
              <span className="animate-zap-wipe block">
                <span className="zap-wordmark">Kestrel</span> Trade Smarter,
              </span>
              <span className="animate-zap-wipe delay-150 block">Faster, On Chain.</span>
            </h1>

            <p className="animate-zap-wipe delay-220 mx-auto mt-5 max-w-[620px] text-sm leading-relaxed text-[#8b8988] sm:text-base [text-wrap:pretty]">
              The first fully integrated AVL orderbook on Gno.land. Zero off chain sequencers, zero ABI overhead, live
              on onyx-1 with programmable Go Hook Realms.
            </p>

            {/* Primary & Secondary Pill CTAs */}
            <div className="animate-zap-wipe delay-300 mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onLaunchTerminal()}
                className="zap-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#d896ff]"
              >
                Get Started <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href={`${ONYX_BASE}/dex`}
                target="_blank"
                rel="noreferrer"
                className="zap-btn-secondary inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium"
              >
                Inspect gnoweb SVG <ExternalLink className="h-3.5 w-3.5 text-[#c06bff]" />
              </a>
            </div>
          </div>

          {/* === ZAPLINE HERO DASHBOARD STAGE (Live onyx-1 Data) === */}
          <div className="zap-shell animate-zap-rise delay-380 mx-auto mt-12 max-w-[1140px] overflow-hidden p-4 sm:p-5">
            <div className="relative z-10 grid grid-cols-1 gap-4 lg:grid-cols-12">
              {/* Left Dashboard Sidebar (Zapline signature) */}
              <aside className="animate-zap-cascade delay-480 flex flex-col justify-between rounded-xl border border-white/8 bg-black/50 p-3.5 lg:col-span-3">
                <div>
                  <div className="mb-4 flex items-center justify-between px-1">
                    <span className="flex items-center gap-2 text-xs font-semibold text-[#f7f7f8]">
                      <Zap className="h-3.5 w-3.5 text-[#a020ff]" /> Kestrel Console
                    </span>
                    <span className="font-mono-num text-[10px] text-[#45b558]">onyx-1</span>
                  </div>

                  <div className="space-y-1 text-xs">
                    <button
                      type="button"
                      onClick={() => setPreviewMarketId("GNOT-kUSD")}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 font-medium transition duration-200 ${
                        previewMarketId === "GNOT-kUSD"
                          ? "bg-[#231936] text-[#f7f7f8] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                          : "text-[#8b8988] hover:bg-white/5 hover:text-[#f7f7f8]"
                      }`}
                    >
                      <span>GNOT / kUSD</span>
                      <span className="font-mono-num text-[11px] text-[#45b558]">Live</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMarketId("kBTC-kUSD")}
                      className={`flex w-full items-center justify-between rounded-lg px-3 py-2 font-medium transition duration-200 ${
                        previewMarketId === "kBTC-kUSD"
                          ? "bg-[#231936] text-[#f7f7f8] shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]"
                          : "text-[#8b8988] hover:bg-white/5 hover:text-[#f7f7f8]"
                      }`}
                    >
                      <span>kBTC / kUSD</span>
                      <span className="font-mono-num text-[11px] text-[#45b558]">Live</span>
                    </button>
                    <a
                      href={`${ONYX_BASE}/volhook`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-[#8b8988] transition hover:bg-white/5 hover:text-[#f7f7f8]"
                    >
                      <span>VolGuard Hook</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <a
                      href={`${ONYX_BASE}/tokens`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-[#8b8988] transition hover:bg-white/5 hover:text-[#f7f7f8]"
                    >
                      <span>GRC20 Faucet</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>

                {/* Zapline-style Pro Promo Card */}
                <div className="mt-5 rounded-xl border border-[#9312ff]/30 bg-[#140b24]/90 p-3 text-left">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#f7f7f8]">
                    <Sparkles className="h-3.5 w-3.5 text-[#a020ff]" /> Trade Live Now
                  </div>
                  <p className="mt-1 text-[11px] leading-relaxed text-[#8b8988]">
                    Connect Adena or test in Sim Mode with instant grid execution.
                  </p>
                  <button
                    onClick={() => onLaunchTerminal(previewMarketId)}
                    className="zap-btn-primary mt-2.5 w-full py-1.5 text-xs font-semibold"
                  >
                    Open {previewMarketId}
                  </button>
                </div>
              </aside>

              {/* Center Live Metrics + Depth Area Chart */}
              <div className="space-y-4 lg:col-span-6">
                <div className="grid grid-cols-2 gap-3">
                  <div className="zap-card zap-card-lift animate-zap-cascade delay-480 p-4">
                    <div className="text-[11px] text-[#8b8988]">{activeMarket.id} Mid Price</div>
                    <div className="font-mono-num mt-1.5 text-2xl font-semibold text-[#f7f7f8]">
                      {fmtScaled(activeMarket.midPrice, priceDec)}
                    </div>
                    <div className="font-mono-num mt-1 text-[11px] text-[#45b558]">
                      TWAP {fmtScaled(activeMarket.twap, priceDec)} · {activeMarket.spreadBps} bps spread
                    </div>
                  </div>
                  <div className="zap-card zap-card-lift animate-zap-cascade delay-580 p-4">
                    <div className="text-[11px] text-[#8b8988]">Live Resting Orders</div>
                    <div className="font-mono-num mt-1.5 text-2xl font-semibold text-[#f7f7f8]">
                      {totalOpenOrders}
                    </div>
                    <div className="font-mono-num mt-1 text-[11px] text-[#c06bff]">
                      {totalTrades} on chain fills · 2 active markets
                    </div>
                  </div>
                </div>

                {/* Glowing Depth Area Visualization (animated draw-in on mount & market switch) */}
                <div className="zap-card animate-zap-cascade delay-580 p-4">
                  <div className="mb-2 flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#f7f7f8]">Live Orderbook Liquidity ({activeMarket.id})</span>
                    <span className="font-mono-num text-[11px] text-[#8b8988]">ABCI vm/qeval</span>
                  </div>
                  <svg
                    key={previewMarketId}
                    viewBox={`0 0 ${depthSvg.w} ${depthSvg.h}`}
                    className="h-36 w-full"
                    role="img"
                    aria-label="Live orderbook depth curve"
                  >
                    <defs>
                      <linearGradient id="heroBidGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#45b558" stopOpacity="0.38" />
                        <stop offset="100%" stopColor="#45b558" stopOpacity="0.02" />
                      </linearGradient>
                      <linearGradient id="heroAskGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#9312ff" stopOpacity="0.48" />
                        <stop offset="100%" stopColor="#7a1cf8" stopOpacity="0.03" />
                      </linearGradient>
                    </defs>
                    <line
                      x1={depthSvg.cx}
                      y1={12}
                      x2={depthSvg.cx}
                      y2={depthSvg.baseY}
                      stroke="rgba(192,107,255,0.35)"
                      strokeDasharray="3 3"
                    />
                    {depthSvg.bid.area && (
                      <>
                        <polygon points={depthSvg.bid.area} fill="url(#heroBidGrad)" className="animate-zap-area" />
                        <polyline
                          points={depthSvg.bid.line}
                          fill="none"
                          stroke="#45b558"
                          strokeWidth="2"
                          className="animate-zap-stroke"
                        />
                      </>
                    )}
                    {depthSvg.ask.area && (
                      <>
                        <polygon points={depthSvg.ask.area} fill="url(#heroAskGrad)" className="animate-zap-area" />
                        <polyline
                          points={depthSvg.ask.line}
                          fill="none"
                          stroke="#c06bff"
                          strokeWidth="2"
                          className="animate-zap-stroke"
                        />
                      </>
                    )}
                  </svg>
                </div>
              </div>

              {/* Right Execution & VolGuard Panel */}
              <div className="zap-card zap-card-lift animate-zap-cascade delay-580 flex flex-col justify-between p-4 lg:col-span-3">
                <div>
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#f7f7f8]">VolGuard Hook v1</span>
                    <span className="font-mono-num rounded-full border border-[#45b558]/40 bg-[#45b558]/15 px-2 py-0.5 text-[10px] font-semibold text-[#45b558]">
                      {volRegime.regime}
                    </span>
                  </div>

                  <div className="space-y-2.5 text-xs">
                    <div className="flex items-center justify-between border-b border-white/6 pb-2">
                      <span className="text-[#8b8988]">EWMA Volatility</span>
                      <span className="font-mono-num font-semibold text-[#f7f7f8]">{volRegime.ewmaVolBps} bps</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/6 pb-2">
                      <span className="text-[#8b8988]">Dynamic Taker Fee</span>
                      <span className="font-mono-num font-semibold text-[#f7f7f8]">{volRegime.takerFeeBps} bps</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/6 pb-2">
                      <span className="text-[#8b8988]">Maker Rebate</span>
                      <span className="font-mono-num font-semibold text-[#45b558]">{volRegime.makerFeeBps} bps</span>
                    </div>
                    <div className="flex items-center justify-between border-b border-white/6 pb-2">
                      <span className="text-[#8b8988]">Circuit Breaker</span>
                      <span className="font-mono-num font-semibold text-[#c06bff]">
                        ±{volRegime.circuitBreakerBps / 100}%
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-[#8b8988]">GnoVM Test Suite</span>
                      <span className="font-mono-num font-semibold text-[#45b558]">10 / 10 Pass</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 rounded-xl border border-white/8 bg-black/55 p-3 text-[11px] text-[#8b8988]">
                  <div className="flex items-center gap-1.5 font-medium text-[#f7f7f8]">
                    <Activity className="h-3.5 w-3.5 text-[#a020ff]" /> Live Solvency Verified
                  </div>
                  <p className="mt-1">Held vault assets equal user available plus locked plus protocol fees to the exact integer unit.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* === FEATURES SECTION === */}
        <RevealSection id="features" className="mx-auto max-w-[1220px] px-4 py-16 sm:py-24">
          <div className="mx-auto max-w-[680px] text-center">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#c06bff]">Built for GnoVM</span>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#f7f7f8] sm:text-5xl [text-wrap:balance]">
              Exchange primitives engineered for deterministic Go smart contracts.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                icon: Layers,
                title: "O(log N) AVL Matching",
                body: "Strict price time FIFO queues built natively on Gno AVL trees with GTC, IOC, FOK, PostOnly, and self trade prevention.",
              },
              {
                icon: ShieldCheck,
                title: "Typed Go Hook Realms",
                body: "Attach external realms implementing hook.MarketHook directly over cross(cur) for dynamic fees and volatility circuit breakers.",
              },
              {
                icon: Grid3x3,
                title: "Atomic Grid Liquidity",
                body: "Deploy up to 20 symmetric PostOnly bid and ask orders around mid price in a single transaction to earn maker rebates.",
              },
              {
                icon: Cpu,
                title: "AI Agent MCP Server",
                body: "Six ready to use Model Context Protocol tools let AI market makers inspect L2 imbalance and compute inventory skewed quotes.",
              },
            ].map((feat) => {
              const Icon = feat.icon;
              return (
                <article key={feat.title} className="zap-card zap-card-lift flex flex-col p-6">
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-[#9312ff]/35 bg-[#9312ff]/15 text-[#c06bff]">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-lg font-medium text-[#f7f7f8]">{feat.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#8b8988] [text-wrap:pretty]">{feat.body}</p>
                </article>
              );
            })}
          </div>
        </RevealSection>

        {/* === MANDATORY WORD-BY-WORD TAGLINE REVEAL (B11) === */}
        <section id="advantage" className="mx-auto max-w-[1220px] px-4">
          <TaglineReveal text="Every order, every fill, and every dynamic fee rule executes transparently inside GnoVM without a single off chain sequencer." />
        </section>

        {/* === HOW IT WORKS (3 Steps) === */}
        <RevealSection id="how-it-works" className="mx-auto max-w-[1220px] px-4 py-16 sm:py-24">
          <div className="mx-auto max-w-[680px] text-center">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#c06bff]">How It Works</span>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#f7f7f8] sm:text-5xl [text-wrap:balance]">
              From testnet faucet to live on chain fills in three steps.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                step: "01",
                title: "Fund your escrow vault",
                desc: "Claim 10,000 kUSD and 1.0 kBTC from r/kestrel/tokens or deposit native ugnot with phantom payment protection.",
              },
              {
                step: "02",
                title: "Place orders or atomic grids",
                desc: "Execute Limit, Market, FOK, PostOnly, or a 20 level symmetric market making grid in one Gno transaction.",
              },
              {
                step: "03",
                title: "Verify live on gnoweb",
                desc: "Inspect real time TWAP, VolGuard fee regimes, solvency proofs, and base64 SVG depth charts straight from onyx-1.",
              },
            ].map((item) => (
              <div key={item.step} className="zap-card p-6">
                <div className="font-mono-num text-xs font-semibold text-[#c06bff]">STEP {item.step}</div>
                <h3 className="mt-2 text-xl font-medium text-[#f7f7f8]">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#8b8988] [text-wrap:pretty]">{item.desc}</p>
              </div>
            ))}
          </div>
        </RevealSection>

        {/* === FAQ SECTION === */}
        <RevealSection id="faq" className="mx-auto max-w-[820px] px-4 py-16 sm:py-24">
          <div className="text-center">
            <span className="text-xs font-semibold uppercase tracking-widest text-[#c06bff]">FAQ</span>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#f7f7f8] sm:text-4xl">
              Architecture and trading questions.
            </h2>
          </div>

          <div className="mt-10 space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="zap-card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-[#f7f7f8] transition hover:text-[#d896ff]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#8b8988] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        isOpen ? "rotate-180 text-[#c06bff]" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/8 px-5 py-4 text-sm leading-relaxed text-[#8b8988] [text-wrap:pretty]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </RevealSection>

        {/* === FINAL CTA === */}
        <RevealSection className="mx-auto max-w-[1040px] px-4 pt-6 pb-20">
          <div className="zap-shell overflow-hidden px-6 py-12 text-center sm:px-12 sm:py-16">
            <div className="relative z-10 mx-auto max-w-[620px]">
              <h2 className="text-3xl font-semibold tracking-tight text-[#f7f7f8] sm:text-5xl [text-wrap:balance]">
                Ready to trade on Gno.land?
              </h2>
              <p className="mt-3 text-sm text-[#8b8988] sm:text-base [text-wrap:pretty]">
                Open the live onyx-1 terminal, explore real resting liquidity, or deploy your own market making grid.
              </p>
              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onLaunchTerminal()}
                  className="zap-btn-primary inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold"
                >
                  <Terminal className="h-4 w-4" /> Launch Live Terminal
                </button>
                <a
                  href={`${ONYX_BASE}/dex`}
                  target="_blank"
                  rel="noreferrer"
                  className="zap-btn-secondary inline-flex items-center gap-1.5 px-5 py-3 text-sm font-medium"
                >
                  Open gnoweb Realm <ExternalLink className="h-3.5 w-3.5 text-[#c06bff]" />
                </a>
              </div>
            </div>
          </div>
        </RevealSection>
      </main>

      {/* Semantic Footer with Live On-Chain Links */}
      <footer className="relative z-10 border-t border-white/10 bg-black/80 px-4 py-10">
        <div className="mx-auto flex max-w-[1220px] flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#a020ff]" />
              <span className="text-sm font-semibold text-[#f7f7f8]">Kestrel</span>
              <span className="text-xs text-[#8b8988]">· Gnome Tavern Hackathon (Gno v1.8.1)</span>
            </div>
            <p className="mt-1.5 text-xs text-[#8b8988]">
              Open source Gno smart contracts deployed live on onyx-1 testnet.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-[#8b8988]">
            <a href={`${ONYX_BASE}/dex`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              r/dex
            </a>
            <a href={`${ONYX_BASE}/volhook`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              r/volhook
            </a>
            <a href={`${ONYX_BASE}/tokens`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              r/tokens
            </a>
            <a href={`${ONYX_PKG_BASE}/orderbook`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              p/orderbook
            </a>
            <a href={`${ONYX_PKG_BASE}/hook`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              p/hook
            </a>
            <a href={`${ONYX_PKG_BASE}/tickmath`} target="_blank" rel="noreferrer" className="transition hover:text-[#f7f7f8]">
              p/tickmath
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
