import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  BarChart2,
  Check,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Layers,
  Menu,
  ShieldCheck,
  Terminal,
  X,
} from "lucide-react";
import { KestrelLogo } from "./KestrelLogo";
import { TradingBackdrop } from "./TradingBackdrop";
import { PriceChart } from "./PriceChart";
import { RevealSection } from "./RevealSection";
import { TaglineReveal } from "./TaglineReveal";
import { KestrelLiveClient, MAINNET_CONFIG, TESTNET_CONFIG } from "../lib/gnoClient";
import { KestrelSimEngine } from "../lib/simEngine";
import { fmtScaled, type MarketInfo, type OrderbookData, type TradeFill, type VolHookRegime } from "../lib/types";

interface LandingPageProps {
  onLaunchTerminal: (marketId?: string) => void;
}

const FAQ_ITEMS = [
  {
    q: "How does Kestrel match orders completely on-chain?",
    a: "Kestrel runs an O(log N) Central Limit Order Book directly in GnoVM using native AVL trees. Bids and asks settle in strict price-time FIFO priority with GTC, IOC, FOK, Post-Only, and self-trade prevention.",
  },
  {
    q: "How do VolGuard cross-realm Go Hooks protect liquidity providers?",
    a: "External realms implement Kestrel's typed Go MarketHook interface over cross(cur). VolGuard tracks EWMA realized volatility after every fill, scaling taker fees from 5 bps to 35 bps during volatility spikes while paying up to -5 bps maker rebates and blocking orders outside a ±25% band.",
  },
  {
    q: "How are native GNOT and GRC20 vault deposits secured?",
    a: "DepositGNOT enforces IsUserCall, reads OriginSend, and verifies the live realm banker balance before crediting accounts. External tokens must pass grc20.IsCanonicalTeller, and CheckSolvency proves held balances always cover liabilities.",
  },
  {
    q: "Can I test the terminal immediately without Adena Wallet?",
    a: "Yes. The terminal streams real live Gno.land orderbooks, fills, TWAP, and VolGuard telemetry immediately without a wallet. Switch anytime between Sandbox (zero-wallet local execution), onyx-1, and gnoland-1 Mainnet directly in the top bar.",
  },
  {
    q: "How do AI market makers connect via MCP?",
    a: "Kestrel includes a Model Context Protocol server querying live Gno.land ABCI vm/qeval endpoints. AI agents can read L2 imbalance, inspect VolGuard regimes, and compute inventory-skewed single-transaction grid quotes.",
  },
  {
    q: "Where can I inspect the live smart contracts on Gno.land Mainnet?",
    a: "All eight Gno v1.9.0 packages and realms (tickmath, hook, orderbook, tokens, volhook, loyaltyhook, hookfactory, dex) are deployed on Gno.land Mainnet (gnoland-1) with 26/26 passing GnoVM tests and native gnoweb SVG depth charts.",
  },
];

const GNO_BASE = `https://gno.land/r/${MAINNET_CONFIG.namespace}`;
const GNO_PKG_BASE = `https://gno.land/p/${MAINNET_CONFIG.namespace}`;

/**
 * Animated rising dot-matrix / pixel-bar orderbook horizon silhouette in monochrome white.
 */
function DotMatrixHorizon() {
  const cols = 48;
  const rows = 12;
  const cells: Array<{ x: number; y: number; opacity: number; h: number; delay: string }> = [];

  for (let c = 0; c < cols; c++) {
    const nx = (c - cols / 2) / (cols / 2);
    const ridge = Math.exp(-nx * nx * 2.4) * rows;
    const wave = Math.sin(c * 0.65) * 0.9 + Math.cos(c * 0.28) * 0.6;
    const maxRow = Math.max(1, Math.min(rows, Math.round(ridge + wave)));
    for (let r = 0; r < maxRow; r++) {
      const distFromEdge = maxRow - r;
      const op = Math.min(0.84, 0.16 + (distFromEdge / rows) * 0.68);
      const delaySec = ((c * 0.09 + r * 0.14) % 3.2).toFixed(2);
      cells.push({
        x: c * 24 + 8,
        y: (rows - 1 - r) * 14 + 6,
        opacity: Number(op.toFixed(2)),
        h: (c + r) % 3 === 0 ? 7 : 4,
        delay: `${delaySec}s`,
      });
    }
  }

  return (
    <svg
      viewBox={`0 0 ${cols * 24} ${rows * 14 + 12}`}
      className="h-[155px] w-full sm:h-[210px]"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      {[120, 260, 420, 740, 900, 1040].map((x) => (
        <line
          key={x}
          x1={x}
          y1={0}
          x2={x}
          y2={rows * 14}
          stroke="rgba(255,255,255,0.1)"
          strokeWidth="1"
          strokeDasharray="2 4"
        />
      ))}
      {cells.map((cell, i) => (
        <rect
          key={i}
          x={cell.x}
          y={cell.y}
          width="3"
          height={cell.h}
          rx="1"
          fill="#FFFFFF"
          fillOpacity={cell.opacity}
        />
      ))}
    </svg>
  );
}

export function LandingPage({ onLaunchTerminal }: LandingPageProps) {
  const sim = useMemo(() => new KestrelSimEngine(), []);
  const mainnetClient = useMemo(() => new KestrelLiveClient(MAINNET_CONFIG), []);
  const testnetClient = useMemo(() => new KestrelLiveClient(TESTNET_CONFIG), []);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [navScrolled, setNavScrolled] = useState(false);
  const [activeSection, setActiveSection] = useState("#home");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tierTab, setTierTab] = useState<"regimes" | "orders">("regimes");
  const [previewMarketId, setPreviewMarketId] = useState("GNOT-kUSD");
  const [liveSynced, setLiveSynced] = useState(false);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [orderbook, setOrderbook] = useState<OrderbookData>(() => sim.getOrderbook("GNOT-kUSD", 5));
  const [trades, setTrades] = useState<TradeFill[]>(() => sim.getTrades("GNOT-kUSD", 16));
  const [volRegime, setVolRegime] = useState<VolHookRegime>(() => sim.getVolRegime("GNOT-kUSD"));

  useEffect(() => {
    const sectionIds = ["home", "overview", "markets", "regimes", "architecture", "faq"];
    let rafId = 0;

    const updateActive = () => {
      rafId = 0;
      const y = window.scrollY;
      setNavScrolled(y > 24);

      if (y < 100) {
        setActiveSection("#home");
        return;
      }

      const nearBottom = window.innerHeight + y >= document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        setActiveSection("#faq");
        return;
      }

      let current = "#home";
      for (const id of sectionIds) {
        const el = document.getElementById(id);
        if (!el) continue;
        if (el.getBoundingClientRect().top <= 160) {
          current = `#${id}`;
        }
      }
      setActiveSection(current);
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateActive);
    };

    updateActive();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const syncFrom = async (client: KestrelLiveClient) => {
      const [mkts, ob, tr, vol] = await Promise.all([
        client.getMarkets(),
        client.getOrderbook(previewMarketId, 5),
        client.getTrades(previewMarketId, 16),
        client.getVolRegime(previewMarketId),
      ]);
      if (!active) return;
      if (mkts.length > 0) setMarkets(mkts);
      setOrderbook(ob);
      setTrades(tr);
      setVolRegime(vol);
      setLiveSynced(true);
    };

    (async () => {
      try {
        await syncFrom(mainnetClient);
      } catch {
        try {
          await syncFrom(testnetClient);
        } catch {
          // Fallback to initial snapshot if RPC is temporarily unreachable
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [mainnetClient, testnetClient, previewMarketId]);

  const activeMarket = markets.find((m) => m.id === previewMarketId) || markets[0];
  const priceDec = previewMarketId === "kBTC-kUSD" ? 2 : previewMarketId === "GNOT-kBTC" ? 6 : 4;

  const navLinks = [
    { href: "#home", label: "Home" },
    { href: "#overview", label: "Overview" },
    { href: "#markets", label: "Markets" },
    { href: "#regimes", label: "VolGuard" },
    { href: "#architecture", label: "Architecture" },
    { href: "#faq", label: "FAQ" },
  ];

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, href: string) => {
    e.preventDefault();
    setActiveSection(href);
    const id = href.replace(/^#/, "");
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const regimeCards =
    tierTab === "regimes"
      ? [
          {
            badge: "REGIME 01",
            title: "Calm Regime",
            headlineMetric: "5 bps",
            headlineSub: "Taker Fee · -2 bps Maker Rebate",
            meterPct: 20,
            meterLabel: "EWMA Vol < 50 bps",
            highlight: false,
            specs: [
              { label: "EWMA Volatility", value: "< 50 bps" },
              { label: "Taker Fee", value: "5 bps" },
              { label: "Maker Rebate", value: "-2 bps" },
              { label: "Circuit Breaker", value: "±25% Band" },
              { label: "Matching Engine", value: "O(log N) AVL" },
            ],
          },
          {
            badge: "REGIME 02",
            title: "Active Regime",
            headlineMetric: "15 bps",
            headlineSub: "Taker Fee · 0 bps Maker Fee",
            meterPct: 55,
            meterLabel: "EWMA Vol 50–149 bps",
            highlight: true,
            specs: [
              { label: "EWMA Volatility", value: "50–149 bps" },
              { label: "Taker Fee", value: "15 bps" },
              { label: "Maker Fee", value: "0 bps" },
              { label: "Circuit Breaker", value: "±25% Band" },
              { label: "TWAP Oracle", value: "Block-Weighted" },
            ],
          },
          {
            badge: "REGIME 03",
            title: "Volatile Regime",
            headlineMetric: "35 bps",
            headlineSub: "Taker Fee · -5 bps Maker Rebate",
            meterPct: 95,
            meterLabel: "EWMA Vol >= 150 bps",
            highlight: false,
            specs: [
              { label: "EWMA Volatility", value: ">= 150 bps" },
              { label: "Taker Fee", value: "35 bps" },
              { label: "Maker Rebate", value: "-5 bps" },
              { label: "LVR Protection", value: "Active Surge" },
              { label: "Solvency Proof", value: "Zero-Dust" },
            ],
          },
        ]
      : [
          {
            badge: "MODE 01",
            title: "Limit & Post-Only",
            headlineMetric: "FIFO",
            headlineSub: "Strict price-time queue priority",
            meterPct: null as number | null,
            meterLabel: "",
            highlight: false,
            specs: [
              { label: "Queue Priority", value: "Strict FIFO" },
              { label: "Spread Crossing", value: "Post-Only Guard" },
              { label: "Self-Trade Guard", value: "Auto-Cancel" },
              { label: "Tick Precision", value: "6 Decimals" },
              { label: "Maker Rebate", value: "Up to -5 bps" },
            ],
          },
          {
            badge: "MODE 02",
            title: "Atomic 1-TX Grid",
            headlineMetric: "2–20",
            headlineSub: "Symmetric bid/ask levels in 1 tx",
            meterPct: null as number | null,
            meterLabel: "",
            highlight: true,
            specs: [
              { label: "Grid Levels", value: "2 to 20 Levels" },
              { label: "Settlement", value: "1 Atomic TX" },
              { label: "Distribution", value: "Symmetric" },
              { label: "Order Type", value: "Post-Only" },
              { label: "Gas Efficiency", value: "Single Call" },
            ],
          },
          {
            badge: "MODE 03",
            title: "IOC & FOK Sweep",
            headlineMetric: "0 Dust",
            headlineSub: "Instant remainder unlock on fill",
            meterPct: null as number | null,
            meterLabel: "",
            highlight: false,
            specs: [
              { label: "IOC Behavior", value: "Fill & Cancel Rest" },
              { label: "FOK Behavior", value: "All or Nothing" },
              { label: "Partial Refunds", value: "Instant Unlock" },
              { label: "Escrow Safety", value: "Zero Stuck Dust" },
              { label: "Hook Validation", value: "Pre-Match" },
            ],
          },
        ];

  const deployedContracts = [
    { name: "r/kestrel/v1/dex", kind: "Realm", block: "#2327298", desc: "Multi-market CLOB, vault escrow, atomic grids, gnoweb SVG", url: `${GNO_BASE}/v1/dex` },
    { name: "r/kestrel/volhook", kind: "Realm", block: "#2324171", desc: "EWMA volatility dynamic fees & ±25% circuit breaker", url: `${GNO_BASE}/volhook` },
    { name: "r/kestrel/loyaltyhook", kind: "Realm", block: "#2324173", desc: "On-chain VIP volume-tier fees (-6 bps rebate) & leaderboard", url: `${GNO_BASE}/loyaltyhook` },
    { name: "r/kestrel/v1/hookfactory", kind: "Realm", block: "#2327300", desc: "3-way cross-realm permissionless Hook-Market Factory", url: `${GNO_BASE}/v1/hookfactory` },
    { name: "r/kestrel/tokens", kind: "Realm", block: "#2324169", desc: "kUSD & kBTC canonical GRC20 settlement realm", url: `${GNO_BASE}/tokens` },
    { name: "p/kestrel/orderbook", kind: "Package", block: "#2324167", desc: "O(log N) AVL book engine & p/nt/svg depth renderer", url: `${GNO_PKG_BASE}/orderbook` },
    { name: "p/kestrel/hook", kind: "Package", block: "#2324166", desc: "Typed cross-realm Go MarketHook interface", url: `${GNO_PKG_BASE}/hook` },
    { name: "p/kestrel/tickmath", kind: "Package", block: "#2324164", desc: "Pure integer fixed-point tick & fee arithmetic", url: `${GNO_PKG_BASE}/tickmath` },
  ];

  const topAsks = [...orderbook.asks.slice(0, 3)].reverse();
  const topBids = orderbook.bids.slice(0, 3);

  return (
    <div id="home" className="relative min-h-screen bg-[#08080a] text-[#fafafa]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-black"
      >
        Skip to content
      </a>

      <TradingBackdrop />

      {/* === FLOATING PILL NAVBAR (FIXED & TRANSPARENT AT INITIAL TOP, FROSTED ON SCROLL) === */}
      <header
        className={`animate-pro-nav fixed top-0 right-0 left-0 z-40 px-4 py-3.5 transition-all duration-300 ${
          navScrolled
            ? "border-b border-white/[0.08] bg-[#08080a]/95"
            : "border-b border-transparent bg-transparent"
        }`}
      >
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4">
          <a href="#home" className="flex items-center gap-2.5">
            <KestrelLogo size={32} variant="dark" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-white">kestrel</div>
              <div className="font-mono-num text-[10px] tracking-wide text-[#787880]">gno.land/r/kestrel</div>
            </div>
          </a>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] p-1 md:flex"
          >
            {navLinks.map((item) => {
              const isActive = activeSection === item.href;
              return (
                <a
                  key={item.href}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition duration-200 ${
                    isActive
                      ? "bg-white font-semibold text-[#08080a]"
                      : "text-[#9898a0] hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  {item.label}
                </a>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <a
              href={`${GNO_BASE}/v1/dex`}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-xs font-medium text-[#9898a0] transition hover:text-white lg:inline-flex"
            >
              gno.land Explorer <ChevronRight className="h-3.5 w-3.5" />
            </a>
            <button
              onClick={() => onLaunchTerminal()}
              className="pro-btn-white inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              Start Trading <ChevronRight className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-black md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#08080a] p-6 md:hidden">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <KestrelLogo size={28} variant="dark" />
              <span className="text-sm font-semibold text-white">kestrel</span>
            </div>
            <button
              onClick={() => setMobileOpen(false)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-black"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex flex-col gap-5">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-2xl font-medium text-white hover:text-[#9898a0]"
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
            className="pro-btn-white w-full py-3 text-xs tracking-wide"
          >
            Start Trading
          </button>
        </div>
      )}

      <main id="main-content" className="relative z-10">
        {/* === 1. FULL-VIEWPORT HERO ON MOBILE & DESKTOP (100dvh) + ANIMATED DOT-MATRIX HORIZON === */}
        <section className="relative flex min-h-dvh flex-col justify-between overflow-hidden border-b border-white/[0.08] pt-24 sm:pt-32">
          <div className="mx-auto flex w-full max-w-[1240px] flex-1 flex-col justify-center px-4 py-6 sm:py-8">
            <div className="mx-auto max-w-[740px] text-center">
              <div className="animate-pro-rise mb-5 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-[#d4d4d8]">
                <BarChart2 className="h-3.5 w-3.5 text-white" />
                <span>{liveSynced ? "Live on Gno.land Mainnet" : "Deployed on Gno.land · gnoland-1"}</span>
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22c55e] opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22c55e]" />
                </span>
              </div>

              <h1 className="animate-pro-rise delay-75 text-4xl font-semibold tracking-tight leading-[1.06] text-white sm:text-6xl [text-wrap:balance]">
                Your Gateway to Deterministic On-Chain Markets
              </h1>

              <p className="animate-pro-rise delay-150 mx-auto mt-5 max-w-[560px] text-sm leading-relaxed text-[#9898a0] sm:text-base [text-wrap:pretty]">
                Trade GNOT, kBTC, and GRC20 pairs on GnoVM AVL orderbooks with strict FIFO matching, programmable
                VolGuard Go Hooks, and zero-dust vaults.
              </p>

              <div className="animate-pro-rise delay-220 mt-7 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onLaunchTerminal()}
                  className="pro-btn-white group inline-flex items-center gap-2 px-6 py-3 text-xs font-semibold"
                >
                  Open Trading Terminal{" "}
                  <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
                </button>
                <a
                  href="#markets"
                  className="pro-btn-outline group inline-flex items-center gap-1.5 px-6 py-3 text-xs font-medium text-white"
                >
                  Explore Markets{" "}
                  <ArrowUpRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </a>
              </div>

              {/* Floating Live Telemetry Strip */}
              <div className="animate-pro-rise delay-300 mt-7 flex flex-wrap items-center justify-center gap-2.5 text-[11px]">
                {markets.slice(0, 2).map((m) => {
                  const dec = m.id === "kBTC-kUSD" ? 2 : 4;
                  return (
                    <button
                      key={m.id}
                      onClick={() => onLaunchTerminal(m.id)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-[#d4d4d8] transition duration-200 hover:-translate-y-0.5 hover:border-white/30 hover:bg-white/[0.08] hover:text-white"
                    >
                      <span className="font-semibold text-white">{m.id}</span>
                      <span className="font-mono-num text-[#a1a1aa]">${fmtScaled(m.lastPrice, dec)}</span>
                      <span className="font-mono-num text-[10px] text-white/55">TWAP ${fmtScaled(m.twap, dec)}</span>
                    </button>
                  );
                })}
                <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-[#a1a1aa]">
                  <ShieldCheck className="h-3.5 w-3.5 text-white" />
                  <span>VolGuard {volRegime.takerFeeBps} bps</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bottom-Anchored Animated Dot-Matrix Horizon + Subtle Scroll Cue */}
          <div className="relative mx-auto w-full max-w-[1240px] px-4">
            <DotMatrixHorizon />
            <a
              href="#overview"
              aria-label="Scroll to overview"
              className="animate-scroll-cue absolute bottom-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#08080a]/80 px-3 py-1 text-[10px] font-medium tracking-wider text-[#a1a1aa] uppercase backdrop-blur-md transition hover:border-white/40 hover:text-white"
            >
              <span>Explore</span>
              <ChevronDown className="h-3 w-3" />
            </a>
          </div>
        </section>

        {/* === 2. LIGHT WHITE SECTION: BUILT FOR GNOVM. VERIFIED ON-CHAIN. === */}
        <section id="overview" className="scroll-mt-20 bg-white py-20 text-[#09090b] sm:py-24">
          <div className="mx-auto max-w-[1240px] px-4">
            <RevealSection>
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
                <div className="max-w-[540px]">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#404040] uppercase">
                    On-Chain Infrastructure
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#09090b] sm:text-5xl [text-wrap:balance]">
                    Built for GnoVM. Verified On-Chain.
                  </h2>
                </div>
                <p className="max-w-[380px] text-sm leading-relaxed text-[#52525b] [text-wrap:pretty]">
                  Every orderbook tick, maker rebate, and solvency invariant executes transparently in pure Go realms
                  with zero off-chain sequencers.
                </p>
              </div>
            </RevealSection>

            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              <RevealSection delayMs={0}>
                <div className="pro-card-light flex h-full flex-col justify-between p-7">
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090b] text-white">
                      <Layers className="h-4 w-4" />
                    </div>
                    <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#09090b]">
                      Deterministic AVL CLOB
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#52525b]">
                      O(log N) price-level matching with strict FIFO time priority, Post-Only guards, IOC/FOK sweeps,
                      and atomic 1-transaction grid placement.
                    </p>
                  </div>
                  <div className="mt-7 flex items-center justify-between border-t border-black/[0.08] pt-5">
                    <span className="font-mono-num text-xs font-medium text-[#52525b]">26 / 26 GnoVM Tests</span>
                    <button
                      onClick={() => onLaunchTerminal()}
                      className="pro-btn-black inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      Trade Book <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </RevealSection>

              <RevealSection delayMs={90}>
                <div className="pro-card-light flex h-full flex-col justify-between p-7">
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#09090b] text-white">
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#09090b]">
                      VolGuard Go Hooks
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#52525b]">
                      Typed cross-realm Go interfaces dynamically scale taker fees from 5 to 35 bps during volatility
                      spikes while rewarding passive makers up to -5 bps.
                    </p>
                  </div>
                  <div className="mt-7 flex items-center justify-between border-t border-black/[0.08] pt-5">
                    <span className="font-mono-num text-xs font-medium text-[#52525b]">±25% Circuit Breaker</span>
                    <a
                      href="#regimes"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#09090b] hover:underline"
                    >
                      View Regimes <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </RevealSection>

              <RevealSection delayMs={180}>
                <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[18px] bg-[#09090b] p-7 text-white">
                  <div className="relative z-10">
                    <div className="text-[11px] font-medium tracking-[0.16em] text-[#9898a0] uppercase">
                      Zero-Dust Solvency
                    </div>
                    <div className="font-mono-num mt-3 text-5xl font-semibold tracking-tight text-white">100%</div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#a1a1aa]">
                      On-chain verified vault accounting across 8 gnoland-1 packages &amp; realms with native gnoweb SVG
                      depth rendering.
                    </p>
                  </div>
                  <div className="relative z-10 mt-7 flex items-center justify-between border-t border-white/[0.12] pt-5">
                    <span className="font-mono-num text-xs text-[#a1a1aa]">8 Live Realms &amp; Pkgs</span>
                    <button
                      onClick={() => onLaunchTerminal()}
                      className="pro-btn-white inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      Launch Terminal <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </RevealSection>
            </div>
          </div>
        </section>

        {/* === 3. DARK SECTION: LIVE TERMINAL PREVIEW + TAGLINE REVEAL + INSTITUTIONAL SPEC CARDS === */}
        <section id="markets" className="scroll-mt-20 bg-[#08080a] py-20 text-white sm:py-28">
          <div className="mx-auto max-w-[1240px] px-4">
            <RevealSection>
              <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#a1a1aa] uppercase">
                    Live Workstation Preview
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                    Real-Time Gno.land Market Feed
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {["GNOT-kUSD", "kBTC-kUSD", "GNOT-kBTC"].map((id) => (
                    <button
                      key={id}
                      onClick={() => setPreviewMarketId(id)}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                        previewMarketId === id
                          ? "bg-white font-semibold text-[#08080a]"
                          : "border border-white/[0.12] bg-white/[0.04] text-[#9898a0] hover:text-white"
                      }`}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              </div>
            </RevealSection>

            {/* Embedded Interactive Monochrome Trading Preview */}
            <RevealSection>
              <div className="pro-shell overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0d0d10] px-5 py-3">
                  <div className="flex items-center gap-3">
                    <KestrelLogo size={22} variant="dark" />
                    <span className="font-mono-num text-xs font-semibold text-white">{activeMarket?.id}</span>
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white">
                      {liveSynced ? "LIVE RPC" : "SNAPSHOT"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-5 font-mono-num text-xs">
                    <div>
                      <span className="text-[#71717a]">Mark </span>
                      <span className="font-semibold text-white">${fmtScaled(activeMarket?.lastPrice || 0, priceDec)}</span>
                    </div>
                    <div>
                      <span className="text-[#71717a]">TWAP </span>
                      <span className="text-[#d4d4d8]">${fmtScaled(activeMarket?.twap || 0, priceDec)}</span>
                    </div>
                    <div>
                      <span className="text-[#71717a]">VolGuard </span>
                      <span className="text-white">{volRegime.takerFeeBps} bps</span>
                    </div>
                    <button
                      onClick={() => onLaunchTerminal(activeMarket?.id)}
                      className="pro-btn-white inline-flex items-center gap-1 px-3.5 py-1 text-[11px]"
                    >
                      Full Terminal <ArrowUpRight className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                <div className="grid lg:grid-cols-[1fr_290px]">
                  <div className="h-[360px] border-b border-white/[0.08] lg:border-r lg:border-b-0">
                    {activeMarket && (
                      <PriceChart market={activeMarket} trades={trades} priceDecimals={priceDec} />
                    )}
                  </div>

                  {/* Balanced Right Preview: Live L2 Top-of-Book Ladder + Recent Fills */}
                  <div className="flex flex-col justify-between bg-[#0b0b0d] p-4">
                    <div className="space-y-4">
                      {/* Compact Live Orderbook Snapshot */}
                      <div>
                        <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[#71717a]">
                          <span>Live L2 Order Book</span>
                          <span className="font-mono-num text-[10px] text-[#a1a1aa]">
                            Spread {orderbook.spreadBps} bps
                          </span>
                        </div>
                        <div className="space-y-1 font-mono-num text-[11px]">
                          {topAsks.map((lvl) => (
                            <div key={`ask-${lvl.price}`} className="flex items-center justify-between py-0.5">
                              <span className="text-[#ef4444]">${fmtScaled(lvl.price, priceDec)}</span>
                              <span className="text-[#a1a1aa]">{fmtScaled(lvl.qty, 2)}</span>
                            </div>
                          ))}
                          <div className="my-1.5 border-y border-white/[0.07] py-1 text-center text-[10px] text-[#d4d4d8]">
                            Mid ${fmtScaled(orderbook.midPrice, priceDec)}
                          </div>
                          {topBids.map((lvl) => (
                            <div key={`bid-${lvl.price}`} className="flex items-center justify-between py-0.5">
                              <span className="text-[#22c55e]">${fmtScaled(lvl.price, priceDec)}</span>
                              <span className="text-[#a1a1aa]">{fmtScaled(lvl.qty, 2)}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Recent On-Chain Fills */}
                      <div className="border-t border-white/[0.07] pt-3">
                        <div className="mb-2 flex items-center justify-between text-[11px] font-medium text-[#71717a]">
                          <span>Recent Fills</span>
                          <span className="font-mono-num text-[10px]">
                            {trades.length} {trades.length === 1 ? "fill" : "fills"}
                          </span>
                        </div>
                        <div className="space-y-1 font-mono-num text-[11px]">
                          {trades.slice(0, 3).map((t) => (
                            <div key={t.tradeId} className="flex items-center justify-between py-0.5">
                              <span className={t.takerSide === 0 ? "text-[#22c55e]" : "text-[#ef4444]"}>
                                ${fmtScaled(t.price, priceDec)}
                              </span>
                              <span className="text-[#d4d4d8]">{fmtScaled(t.baseQty, 2)}</span>
                              <span className="text-[10px] text-[#71717a]">#{t.height}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onLaunchTerminal(activeMarket?.id)}
                      className="pro-btn-outline mt-4 flex w-full items-center justify-center gap-1.5 py-2 text-xs font-semibold"
                    >
                      <Terminal className="h-3.5 w-3.5" /> Trade {activeMarket?.id}
                    </button>
                  </div>
                </div>
              </div>
            </RevealSection>

            {/* Word-by-Word Scroll Tagline Reveal */}
            <TaglineReveal text="Every tick, fill, and Go Hook executes deterministically on GnoVM and settles transparently on-chain." />

            {/* Fee Regimes & Execution Modes (Clean Institutional Spec Cards — Zero Fake Bars) */}
            <div id="regimes" className="scroll-mt-24 pt-4">
              <RevealSection>
                <div className="flex flex-col items-center text-center">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#a1a1aa] uppercase">
                    Programmable VolGuard Engine
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                    Adaptive Fee Regimes &amp; Order Modes
                  </h2>
                  <div className="mt-6 inline-flex rounded-full border border-white/[0.12] bg-white/[0.04] p-1">
                    <button
                      onClick={() => setTierTab("regimes")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        tierTab === "regimes" ? "bg-white text-[#08080a]" : "text-[#9898a0] hover:text-white"
                      }`}
                    >
                      VolGuard Regimes
                    </button>
                    <button
                      onClick={() => setTierTab("orders")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        tierTab === "orders" ? "bg-white text-[#08080a]" : "text-[#9898a0] hover:text-white"
                      }`}
                    >
                      Order Execution
                    </button>
                  </div>
                </div>
              </RevealSection>

              <div className="mt-10 grid gap-5 lg:grid-cols-3">
                {regimeCards.map((card, idx) => (
                  <RevealSection key={card.title} delayMs={idx * 90}>
                    <div
                      className={`pro-card pro-card-lift flex h-full flex-col justify-between p-6 ${
                        card.highlight ? "border-white/30 bg-[#131317]" : ""
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[11px] font-medium tracking-widest text-[#8e8e96]">
                            {card.badge}
                          </span>
                          {card.highlight && (
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#08080a]">
                              DEFAULT
                            </span>
                          )}
                        </div>

                        <h3 className="mt-3 text-lg font-semibold tracking-tight text-white">{card.title}</h3>
                        <div className="mt-2 flex items-baseline gap-2.5">
                          <span className="font-mono-num text-3xl font-semibold tracking-tight text-white">
                            {card.headlineMetric}
                          </span>
                          <span className="text-xs text-[#8e8e96]">{card.headlineSub}</span>
                        </div>

                        {/* Real Numeric Volatility Meter (only on numeric VolGuard cards) */}
                        {card.meterPct !== null && (
                          <div className="mt-4 rounded-lg border border-white/[0.07] bg-[#0a0a0c] p-2.5">
                            <div className="mb-1.5 flex items-center justify-between font-mono-num text-[10px]">
                              <span className="text-[#8e8e96]">Volatility Band</span>
                              <span className="text-white">{card.meterLabel}</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                              <div className="h-full rounded-full bg-white" style={{ width: `${card.meterPct}%` }} />
                            </div>
                          </div>
                        )}

                        {/* Clean Architectural Key-Value Spec Table */}
                        <div className="mt-5 divide-y divide-white/[0.06] border-t border-white/[0.06] text-xs">
                          {card.specs.map((s) => (
                            <div key={s.label} className="flex items-center justify-between py-2.5">
                              <span className="text-[#8e8e96]">{s.label}</span>
                              <span className="font-mono-num font-medium text-white">{s.value}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <button
                        onClick={() => onLaunchTerminal()}
                        className={`mt-6 w-full py-2.5 text-xs ${
                          card.highlight ? "pro-btn-white" : "pro-btn-outline font-semibold"
                        }`}
                      >
                        Try in Terminal
                      </button>
                    </div>
                  </RevealSection>
                ))}
              </div>

              {/* Continuous Monochrome Stack Marquee */}
              <div
                className="relative mt-16 overflow-hidden border-t border-white/[0.08] pt-10"
                style={{
                  maskImage: "linear-gradient(to right, transparent, black 10%, black 90%, transparent)",
                  WebkitMaskImage: "linear-gradient(to right, transparent, black 10%, black 90%, transparent)",
                }}
              >
                <div className="animate-marquee gap-12 text-xs font-semibold tracking-[0.18em] text-[#71717a] uppercase">
                  {[0, 1].map((dup) => (
                    <div key={dup} className="flex shrink-0 items-center gap-12 pr-12">
                      <span>GnoVM v1.9.0</span>
                      <span className="text-white/20">·</span>
                      <span>AVL CLOB</span>
                      <span className="text-white/20">·</span>
                      <span>GRC20 Canonical</span>
                      <span className="text-white/20">·</span>
                      <span>Adena Wallet</span>
                      <span className="text-white/20">·</span>
                      <span>gnoweb SVG</span>
                      <span className="text-white/20">·</span>
                      <span>MCP Agent SDK</span>
                      <span className="text-white/20">·</span>
                      <span>VolGuard Go Hooks</span>
                      <span className="text-white/20">·</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* === 4. LIGHT WHITE SECTION: TRANSPARENCY & LIVE MAINNET CONTRACTS === */}
        <section id="architecture" className="scroll-mt-20 bg-white py-20 text-[#09090b] sm:py-24">
          <div className="mx-auto max-w-[1240px] px-4">
            <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
              <RevealSection>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#404040] uppercase">
                  Live On-Chain Verification
                </div>
                <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#09090b] sm:text-4xl [text-wrap:balance]">
                  Full Realm Transparency on Gno.land Mainnet
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#52525b] [text-wrap:pretty]">
                  Every package and realm is deployed directly on gnoland-1 with readable Go source code, canonical GRC20
                  verification, and real-time gnoweb SVG depth charts.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-[#18181b]">
                  {[
                    "Phantom-payment-safe DepositGNOT via IsUserCall & OriginSend",
                    "Strict grc20.IsCanonicalTeller enforcement for external tokens",
                    "CheckSolvency() invariant proving zero-dust vault coverage",
                    "Typed cross-realm Go Hooks with zero ABI serialization overhead",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#09090b] text-white">
                        <Check className="h-3 w-3" />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href={`${GNO_BASE}/v1/dex`}
                    target="_blank"
                    rel="noreferrer"
                    className="pro-btn-black inline-flex items-center gap-1.5 px-5 py-2.5 text-xs"
                  >
                    Inspect DEX on gnoweb <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    onClick={() => onLaunchTerminal()}
                    className="rounded-full border border-black/15 px-5 py-2.5 text-xs font-semibold text-[#09090b] transition hover:border-black"
                  >
                    Open Terminal
                  </button>
                </div>
              </RevealSection>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {deployedContracts.map((c, idx) => (
                  <RevealSection key={c.name} delayMs={idx * 55}>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="pro-card-light group flex h-full flex-col justify-between p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-[#09090b] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            {c.kind}
                          </span>
                          <span className="font-mono-num text-[11px] text-[#71717a]">{c.block}</span>
                        </div>
                        <div className="font-mono-num mt-3 flex items-center justify-between text-sm font-semibold text-[#09090b]">
                          <span>{c.name}</span>
                          <ArrowUpRight className="h-4 w-4 text-[#71717a] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#09090b]" />
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[#52525b]">{c.desc}</p>
                      </div>
                    </a>
                  </RevealSection>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* === 5. DARK SECTION: FAQ + FINAL CTA === */}
        <section id="faq" className="scroll-mt-20 bg-[#08080a] py-20 text-white sm:py-24">
          <div className="mx-auto max-w-[920px] px-4">
            <RevealSection>
              <div className="text-center">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#a1a1aa] uppercase">
                  Questions &amp; Answers
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Frequently Asked Questions
                </h2>
              </div>
            </RevealSection>

            <div className="mt-10 divide-y divide-white/[0.08] rounded-2xl border border-white/[0.1] bg-[#0e0e11]">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q} className="px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="flex w-full items-center justify-between gap-4 text-left text-sm font-medium text-white"
                    >
                      <span>{item.q}</span>
                      <ChevronDown
                        className={`h-4 w-4 shrink-0 text-[#8e8e96] transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-white" : ""
                        }`}
                      />
                    </button>
                    {isOpen && <p className="mt-3 text-xs leading-relaxed text-[#9898a0]">{item.a}</p>}
                  </div>
                );
              })}
            </div>

            <RevealSection>
              <div className="mt-16 rounded-2xl border border-white/[0.12] bg-[#0e0e11] p-8 text-center sm:p-12">
                <div className="mx-auto mb-5 flex justify-center">
                  <KestrelLogo size={44} variant="dark" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-4xl">
                  Ready to trade on Gno.land?
                </h2>
                <p className="mx-auto mt-3 max-w-[480px] text-sm text-[#9898a0]">
                  Launch the live CLOB trading workstation with instant switching across Sandbox, onyx-1, and gnoland-1
                  Mainnet with Adena Wallet signing.
                </p>
                <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={() => onLaunchTerminal()}
                    className="pro-btn-white inline-flex items-center gap-2 px-7 py-3 text-xs font-semibold"
                  >
                    Launch Trading Terminal <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <a
                    href="https://github.com/gifarz/kestrel"
                    target="_blank"
                    rel="noreferrer"
                    className="pro-btn-outline inline-flex items-center gap-1.5 px-6 py-3 text-xs font-medium text-white"
                  >
                    View Source on GitHub <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            </RevealSection>
          </div>
        </section>
      </main>

      {/* Minimalist Monochrome Footer (z-10 so it always renders cleanly above TradingBackdrop) */}
      <footer className="relative z-10 border-t border-white/[0.08] bg-[#050507] py-10 text-xs text-[#71717a]">
        <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-4 px-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <KestrelLogo size={24} variant="dark" />
            <span className="font-semibold text-white">kestrel</span>
            <span className="font-mono-num text-[#64646c]">· gno.land gnoland-1</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href={`${GNO_BASE}/v1/dex`} target="_blank" rel="noreferrer" className="transition hover:text-white">
              gnoweb DEX
            </a>
            <a href={`${GNO_BASE}/volhook`} target="_blank" rel="noreferrer" className="transition hover:text-white">
              VolGuard Realm
            </a>
            <a
              href="https://github.com/gifarz/kestrel"
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-white"
            >
              GitHub
            </a>
            <button onClick={() => onLaunchTerminal()} className="font-medium text-white hover:underline">
              Terminal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
