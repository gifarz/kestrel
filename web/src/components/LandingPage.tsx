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
import { DEFAULT_LIVE_CONFIG, KestrelLiveClient } from "../lib/gnoClient";
import { KestrelSimEngine } from "../lib/simEngine";
import { fmtScaled, type MarketInfo, type TradeFill, type VolHookRegime } from "../lib/types";

interface LandingPageProps {
  onLaunchTerminal: (marketId?: string) => void;
}

const FAQ_ITEMS = [
  {
    q: "How does Kestrel match orders completely on chain?",
    a: "Kestrel runs an O(log N) Central Limit Order Book directly in GnoVM using native AVL trees. Bids and asks settle in strict price time FIFO priority with GTC, IOC, FOK, PostOnly, and self trade prevention.",
  },
  {
    q: "How do VolGuard cross realm Go Hooks protect liquidity providers?",
    a: "External realms implement Kestrel's typed Go MarketHook interface over cross(cur). VolGuard tracks EWMA realized volatility after every fill, scaling taker fees from 5 bps to 35 bps during volatility spikes while paying up to -5 bps maker rebates and blocking orders outside a 25% band.",
  },
  {
    q: "How are native GNOT and GRC20 vault deposits secured?",
    a: "DepositGNOT enforces IsUserCall, reads OriginSend, and verifies the live realm banker balance before crediting accounts. External tokens must pass grc20.IsCanonicalTeller, and CheckSolvency proves held balances always cover liabilities.",
  },
  {
    q: "Can I test the terminal immediately without Adena Wallet?",
    a: "Yes. The terminal streams real live onyx-1 orderbooks, fills, TWAP, and VolGuard telemetry immediately without a wallet. You can toggle Sim Mode inside the terminal for instant simulated execution, or connect Adena to sign live onyx-1 transactions.",
  },
  {
    q: "How do AI market makers connect via MCP?",
    a: "Kestrel includes a Model Context Protocol server querying live onyx-1 ABCI vm/qeval endpoints. AI agents can read L2 imbalance, inspect VolGuard regimes, and compute inventory skewed single transaction grid quotes.",
  },
  {
    q: "Where can I inspect the live smart contracts on onyx-1?",
    a: "All six Gno v1.8.1 packages and realms (tickmath, hook, orderbook, tokens, volhook, dex) are deployed live on onyx-1 with 10/10 passing GnoVM tests and native gnoweb SVG depth charts.",
  },
];

const ONYX_BASE = `https://onyx.testnets.gno.land/r/${DEFAULT_LIVE_CONFIG.namespace}`;
const ONYX_PKG_BASE = `https://onyx.testnets.gno.land/p/${DEFAULT_LIVE_CONFIG.namespace}`;

/**
 * Traders Hub inspired rising dot-matrix / ASCII pixel-bar horizon silhouette
 * rendered in crisp monochrome white on black.
 */
function DotMatrixHorizon() {
  const cols = 48;
  const rows = 12;
  const cells: Array<{ x: number; y: number; opacity: number; h: number }> = [];

  for (let c = 0; c < cols; c++) {
    const nx = (c - cols / 2) / (cols / 2); // -1 .. 1
    // Smooth mountain / orderbook depth curve peak in the center
    const ridge = Math.exp(-nx * nx * 2.4) * rows;
    const wave = Math.sin(c * 0.65) * 0.9 + Math.cos(c * 0.28) * 0.6;
    const maxRow = Math.max(1, Math.min(rows, Math.round(ridge + wave)));
    for (let r = 0; r < maxRow; r++) {
      const yFromBottom = r;
      const distFromEdge = maxRow - r;
      const op = Math.min(0.82, 0.14 + (distFromEdge / rows) * 0.68);
      cells.push({
        x: c * 24 + 8,
        y: (rows - 1 - yFromBottom) * 14 + 6,
        opacity: Number(op.toFixed(2)),
        h: (c + r) % 3 === 0 ? 7 : 4,
      });
    }
  }

  return (
    <svg
      viewBox={`0 0 ${cols * 24} ${rows * 14 + 12}`}
      className="h-[150px] w-full sm:h-[210px]"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      {/* Subtle vertical architectural ticks like Traders Hub hero */}
      {[120, 260, 420, 740, 900, 1040].map((x) => (
        <line
          key={x}
          x1={x}
          y1={0}
          x2={x}
          y2={rows * 14}
          stroke="rgba(255,255,255,0.12)"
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
  const liveClient = useMemo(() => new KestrelLiveClient(DEFAULT_LIVE_CONFIG), []);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [tierTab, setTierTab] = useState<"regimes" | "orders">("regimes");
  const [previewMarketId, setPreviewMarketId] = useState("GNOT-kUSD");
  const [liveSynced, setLiveSynced] = useState(false);

  const [markets, setMarkets] = useState<MarketInfo[]>(() => sim.getMarkets());
  const [trades, setTrades] = useState<TradeFill[]>(() => sim.getTrades("GNOT-kUSD", 16));
  const [volRegime, setVolRegime] = useState<VolHookRegime>(() => sim.getVolRegime("GNOT-kUSD"));

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [mkts, tr, vol] = await Promise.all([
          liveClient.getMarkets(),
          liveClient.getTrades(previewMarketId, 16),
          liveClient.getVolRegime(previewMarketId),
        ]);
        if (!active) return;
        if (mkts.length > 0) setMarkets(mkts);
        setTrades(tr);
        setVolRegime(vol);
        setLiveSynced(true);
      } catch {
        // Fallback to initial snapshot if RPC is temporarily unreachable
      }
    })();
    return () => {
      active = false;
    };
  }, [liveClient, previewMarketId]);

  const activeMarket = markets.find((m) => m.id === previewMarketId) || markets[0];
  const priceDec = previewMarketId === "kBTC-kUSD" ? 2 : 4;

  const navLinks = [
    { href: "#home", label: "Home", active: true },
    { href: "#overview", label: "Overview" },
    { href: "#markets", label: "Markets" },
    { href: "#regimes", label: "VolGuard" },
    { href: "#architecture", label: "Architecture" },
    { href: "#faq", label: "FAQ" },
  ];

  const regimeCards =
    tierTab === "regimes"
      ? [
          {
            badge: "PHASE 01",
            title: "CALM REGIME",
            highlight: false,
            rows: [
              { label: "EWMA Volatility", value: "< 50 bps", pct: 25 },
              { label: "Taker Fee", value: "5 bps", pct: 20 },
              { label: "Maker Rebate", value: "-2 bps", pct: 40 },
              { label: "Circuit Breaker", value: "±25% Band", pct: 85 },
              { label: "Matching Engine", value: "O(log N) AVL", pct: 100 },
            ],
          },
          {
            badge: "PHASE 02",
            title: "ACTIVE REGIME",
            highlight: true,
            rows: [
              { label: "EWMA Volatility", value: "50 – 149 bps", pct: 60 },
              { label: "Taker Fee", value: "15 bps", pct: 50 },
              { label: "Maker Fee", value: "0 bps", pct: 65 },
              { label: "Circuit Breaker", value: "±25% Band", pct: 85 },
              { label: "TWAP Oracle", value: "Block Weighted", pct: 100 },
            ],
          },
          {
            badge: "PHASE 03",
            title: "VOLATILE REGIME",
            highlight: false,
            rows: [
              { label: "EWMA Volatility", value: ">= 150 bps", pct: 95 },
              { label: "Taker Fee", value: "35 bps", pct: 90 },
              { label: "Maker Rebate", value: "-5 bps", pct: 100 },
              { label: "LVR Protection", value: "Active", pct: 100 },
              { label: "Solvency Check", value: "Zero Dust", pct: 100 },
            ],
          },
        ]
      : [
          {
            badge: "MODE 01",
            title: "LIMIT & POSTONLY",
            highlight: false,
            rows: [
              { label: "Queue Priority", value: "Strict FIFO", pct: 100 },
              { label: "Spread Crossing", value: "PostOnly Guard", pct: 85 },
              { label: "Self Trade Guard", value: "Auto Cancel", pct: 100 },
              { label: "Tick Precision", value: "6 Decimals", pct: 90 },
              { label: "Maker Rebate", value: "Up to -5 bps", pct: 80 },
            ],
          },
          {
            badge: "MODE 02",
            title: "ATOMIC 1 TX GRID",
            highlight: true,
            rows: [
              { label: "Grid Levels", value: "2 to 20 Levels", pct: 100 },
              { label: "Transactions", value: "1 Atomic TX", pct: 100 },
              { label: "Order Placement", value: "Symmetric", pct: 90 },
              { label: "Execution Type", value: "PostOnly Bids/Asks", pct: 95 },
              { label: "Gas Efficiency", value: "Single Call", pct: 100 },
            ],
          },
          {
            badge: "MODE 03",
            title: "IOC & FOK SWEEP",
            highlight: false,
            rows: [
              { label: "IOC Behavior", value: "Fill & Discard", pct: 85 },
              { label: "FOK Behavior", value: "All or Nothing", pct: 100 },
              { label: "Partial Refunds", value: "Instant Unlock", pct: 100 },
              { label: "Escrow Safety", value: "Zero Stuck Dust", pct: 100 },
              { label: "Hook Validation", value: "Pre Match", pct: 95 },
            ],
          },
        ];

  const deployedContracts = [
    { name: "r/kestrel/dex", kind: "Realm", block: "#1700913", desc: "Multi market CLOB, vault escrow, atomic grids, gnoweb SVG", url: `${ONYX_BASE}/dex` },
    { name: "r/kestrel/volhook", kind: "Realm", block: "#1700758", desc: "EWMA volatility dynamic fees & ±25% circuit breaker", url: `${ONYX_BASE}/volhook` },
    { name: "r/kestrel/tokens", kind: "Realm", block: "#1700756", desc: "kUSD & kBTC canonical GRC20 faucet realm", url: `${ONYX_BASE}/tokens` },
    { name: "p/kestrel/orderbook", kind: "Package", block: "#1700755", desc: "O(log N) AVL book engine & p/nt/svg depth renderer", url: `${ONYX_PKG_BASE}/orderbook` },
    { name: "p/kestrel/hook", kind: "Package", block: "#1700747", desc: "Typed cross realm Go MarketHook interface", url: `${ONYX_PKG_BASE}/hook` },
    { name: "p/kestrel/tickmath", kind: "Package", block: "#1700746", desc: "Pure integer fixed point tick & fee arithmetic", url: `${ONYX_PKG_BASE}/tickmath` },
  ];

  return (
    <div id="home" className="relative min-h-screen bg-[#080808] text-[#FAFAFA]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-black"
      >
        Skip to content
      </a>

      <TradingBackdrop />

      {/* === TRADERS HUB FLOATING PILL NAVBAR === */}
      <header className="animate-pro-nav sticky top-0 z-30 border-b border-white/[0.06] bg-[#080808]/80 px-4 py-3.5 backdrop-blur-xl">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4">
          {/* Dual-line Gno-style Brand Lockup */}
          <a href="#home" className="flex items-center gap-2.5">
            <KestrelLogo size={32} variant="dark" />
            <div className="leading-tight">
              <div className="text-sm font-semibold tracking-tight text-white">kestrel</div>
              <div className="font-mono-num text-[10px] tracking-wide text-[#7A7A7A]">gno.land/r/kestrel</div>
            </div>
          </a>

          {/* Centered Floating Pill Navigation (Traders Hub motif) */}
          <nav
            aria-label="Primary"
            className="hidden items-center gap-1 rounded-full border border-white/[0.1] bg-white/[0.04] p-1 md:flex"
          >
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition duration-200 ${
                  item.active
                    ? "bg-white text-[#080808] font-semibold"
                    : "text-[#A0A0A0] hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {item.label}
              </a>
            ))}
          </nav>

          {/* Right Utility + High-Contrast White Pill CTA */}
          <div className="flex items-center gap-3">
            <a
              href={`${ONYX_BASE}/dex`}
              target="_blank"
              rel="noreferrer"
              className="hidden items-center gap-1 text-xs font-medium text-[#A0A0A0] transition hover:text-white lg:inline-flex"
            >
              onyx-1 Explorer <ChevronRight className="h-3.5 w-3.5" />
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

      {/* Mobile Full-Height Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-between bg-[#080808]/98 p-6 backdrop-blur-xl md:hidden">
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
                className="text-2xl font-medium text-white hover:text-[#A0A0A0]"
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
        {/* === 1. TRADERS HUB HERO (BLACK CANVAS + DOT-MATRIX HORIZON + STEPPED WHITE CUTOUT) === */}
        <section className="relative overflow-hidden pt-16 sm:pt-24">
          <div className="mx-auto max-w-[1240px] px-4">
            <div className="mx-auto max-w-[720px] text-center">
              {/* Traders Hub Eyebrow Pill */}
              <div className="animate-pro-rise mb-6 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.05] px-3.5 py-1.5 text-xs font-medium text-[#D4D4D4]">
                <BarChart2 className="h-3.5 w-3.5 text-white" />
                <span>{liveSynced ? "Live on Gno.land onyx-1" : "On Chain CLOB · Gno.land"}</span>
                <span className="h-1.5 w-1.5 rounded-full bg-white" />
              </div>

              <h1 className="animate-pro-rise delay-75 text-4xl font-semibold tracking-tight leading-[1.06] text-white sm:text-6xl [text-wrap:balance]">
                Your Gateway to Deterministic On Chain Markets
              </h1>

              <p className="animate-pro-rise delay-150 mx-auto mt-5 max-w-[560px] text-sm leading-relaxed text-[#9A9A9A] sm:text-base [text-wrap:pretty]">
                Trade GNOT, kBTC, and GRC20 pairs on GnoVM AVL orderbooks with strict FIFO matching, programmable
                VolGuard Go Hooks, and zero dust vaults.
              </p>

              {/* Dual Monochrome Pill CTAs */}
              <div className="animate-pro-rise delay-220 mt-8 flex flex-wrap items-center justify-center gap-3">
                <button
                  onClick={() => onLaunchTerminal()}
                  className="pro-btn-white inline-flex items-center gap-2 px-6 py-3 text-xs font-semibold"
                >
                  Open Trading Terminal <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <a
                  href="#markets"
                  className="pro-btn-outline inline-flex items-center gap-1.5 px-6 py-3 text-xs font-medium text-white"
                >
                  Explore Markets <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              </div>

              {/* Floating Live Telemetry Strip */}
              <div className="animate-pro-rise delay-300 mt-8 flex flex-wrap items-center justify-center gap-2.5 text-[11px]">
                {markets.slice(0, 2).map((m) => {
                  const dec = m.id === "kBTC-kUSD" ? 2 : 4;
                  return (
                    <button
                      key={m.id}
                      onClick={() => onLaunchTerminal(m.id)}
                      className="inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-[#D4D4D4] transition hover:border-white/30 hover:text-white"
                    >
                      <span className="font-semibold text-white">{m.id}</span>
                      <span className="font-mono-num text-[#9A9A9A]">${fmtScaled(m.lastPrice, dec)}</span>
                      <span className="font-mono-num text-[10px] text-white/60">TWAP ${fmtScaled(m.twap, dec)}</span>
                    </button>
                  );
                })}
                <div className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.1] bg-white/[0.04] px-3.5 py-1.5 text-[#A0A0A0]">
                  <ShieldCheck className="h-3.5 w-3.5 text-white" />
                  <span>VolGuard {volRegime.takerFeeBps} bps</span>
                </div>
              </div>
            </div>

            {/* Traders Hub Rising Dot-Matrix Horizon Silhouette */}
            <div className="relative mt-10 sm:mt-14">
              <DotMatrixHorizon />
            </div>
          </div>

          {/* Signature Traders Hub Stepped White Architectural Cutout Transition */}
          <div className="relative z-10 -mt-6 flex items-end justify-end">
            <div className="h-7 w-[58%] rounded-tl-[24px] bg-white sm:h-9 sm:w-[46%]" />
          </div>
        </section>

        {/* === 2. LIGHT WHITE SECTION: BUILT FOR GNOVM. VERIFIED ON CHAIN. (TRADERS HUB 3-COLUMN BENTO) === */}
        <section id="overview" className="bg-white py-20 text-[#080808] sm:py-24">
          <div className="mx-auto max-w-[1240px] px-4">
            <RevealSection>
              <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
                <div className="max-w-[540px]">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#404040] uppercase">
                    On Chain Infrastructure
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#080808] sm:text-5xl [text-wrap:balance]">
                    Built for GnoVM. Verified On Chain.
                  </h2>
                </div>
                <p className="max-w-[380px] text-sm leading-relaxed text-[#525252] [text-wrap:pretty]">
                  Every orderbook tick, maker rebate, and solvency invariant executes transparently in pure Go realms
                  with zero off chain sequencers.
                </p>
              </div>
            </RevealSection>

            {/* Traders Hub 3-Column Light Bento Cards */}
            <div className="mt-12 grid gap-5 lg:grid-cols-3">
              {/* Card 1 */}
              <RevealSection>
                <div className="pro-card-light flex h-full flex-col justify-between p-7">
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#080808] text-white">
                      <Layers className="h-4 w-4" />
                    </div>
                    <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#080808]">
                      Deterministic AVL CLOB
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#525252]">
                      O(log N) price level matching with strict FIFO time priority, PostOnly guards, IOC/FOK sweeps, and
                      atomic 1 transaction grid placement.
                    </p>
                  </div>
                  <div className="mt-7 flex items-center justify-between border-t border-black/[0.08] pt-5">
                    <span className="font-mono-num text-xs font-medium text-[#525252]">10 / 10 GnoVM Tests</span>
                    <button
                      onClick={() => onLaunchTerminal()}
                      className="pro-btn-black inline-flex items-center gap-1.5 px-4 py-2 text-xs"
                    >
                      Trade Book <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </RevealSection>

              {/* Card 2 */}
              <RevealSection>
                <div className="pro-card-light flex h-full flex-col justify-between p-7">
                  <div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#080808] text-white">
                      <ShieldCheck className="h-4 w-4" />
                    </div>
                    <h3 className="mt-5 text-xl font-semibold tracking-tight text-[#080808]">
                      VolGuard Go Hooks
                    </h3>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#525252]">
                      Typed cross realm Go interfaces dynamically scale taker fees from 5 to 35 bps during volatility
                      spikes while rewarding passive makers up to -5 bps.
                    </p>
                  </div>
                  <div className="mt-7 flex items-center justify-between border-t border-black/[0.08] pt-5">
                    <span className="font-mono-num text-xs font-medium text-[#525252]">±25% Circuit Breaker</span>
                    <a
                      href="#regimes"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#080808] hover:underline"
                    >
                      View Regimes <ArrowUpRight className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              </RevealSection>

              {/* Card 3: Oversized Metric Highlight Card (Traders Hub 10,000+ motif) */}
              <RevealSection>
                <div className="relative flex h-full flex-col justify-between overflow-hidden rounded-[18px] bg-[#080808] p-7 text-white">
                  <div className="relative z-10">
                    <div className="text-[11px] font-medium tracking-[0.16em] text-[#9A9A9A] uppercase">
                      Zero Dust Solvency
                    </div>
                    <div className="font-mono-num mt-3 text-5xl font-semibold tracking-tight text-white">100%</div>
                    <p className="mt-2.5 text-sm leading-relaxed text-[#A0A0A0]">
                      On chain verified vault accounting across 6 live onyx-1 packages &amp; realms with native gnoweb SVG
                      depth rendering.
                    </p>
                  </div>
                  <div className="relative z-10 mt-7 flex items-center justify-between border-t border-white/[0.12] pt-5">
                    <span className="font-mono-num text-xs text-[#A0A0A0]">6 Live Realms</span>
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

        {/* === 3. DARK SECTION: LIVE TERMINAL PREVIEW + TAGLINE REVEAL + FEE REGIMES === */}
        <section id="markets" className="bg-[#080808] py-20 text-white sm:py-28">
          <div className="mx-auto max-w-[1240px] px-4">
            <RevealSection>
              <div className="mb-10 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
                <div>
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#A0A0A0] uppercase">
                    Live Workstation Preview
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                    Real Time onyx-1 Market Feed
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {["GNOT-kUSD", "kBTC-kUSD"].map((id) => (
                    <button
                      key={id}
                      onClick={() => setPreviewMarketId(id)}
                      className={`rounded-full px-4 py-1.5 text-xs font-medium transition ${
                        previewMarketId === id
                          ? "bg-white text-[#080808] font-semibold"
                          : "border border-white/[0.12] bg-white/[0.04] text-[#A0A0A0] hover:text-white"
                      }`}
                    >
                      {id}
                    </button>
                  ))}
                </div>
              </div>
            </RevealSection>

            {/* Embedded Monochrome Trading Shell */}
            <RevealSection>
              <div className="pro-shell overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0C0C0C] px-5 py-3">
                  <div className="flex items-center gap-3">
                    <KestrelLogo size={22} variant="dark" />
                    <span className="font-mono-num text-xs font-semibold text-white">{activeMarket?.id}</span>
                    <span className="rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-white">
                      {liveSynced ? "LIVE RPC" : "SNAPSHOT"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-5 font-mono-num text-xs">
                    <div>
                      <span className="text-[#737373]">Mark </span>
                      <span className="font-semibold text-white">${fmtScaled(activeMarket?.lastPrice || 0, priceDec)}</span>
                    </div>
                    <div>
                      <span className="text-[#737373]">TWAP </span>
                      <span className="text-[#D4D4D4]">${fmtScaled(activeMarket?.twap || 0, priceDec)}</span>
                    </div>
                    <div>
                      <span className="text-[#737373]">VolGuard </span>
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

                <div className="grid lg:grid-cols-[1fr_280px]">
                  <div className="h-[340px] border-b border-white/[0.08] lg:border-r lg:border-b-0">
                    {activeMarket && (
                      <PriceChart market={activeMarket} trades={trades} priceDecimals={priceDec} />
                    )}
                  </div>
                  <div className="flex flex-col justify-between bg-[#0B0B0B] p-4">
                    <div>
                      <div className="mb-3 flex items-center justify-between text-[11px] font-medium text-[#737373]">
                        <span>Recent On Chain Fills</span>
                        <span className="font-mono-num">{trades.length} fills</span>
                      </div>
                      <div className="space-y-1.5 font-mono-num text-xs">
                        {trades.slice(0, 7).map((t) => (
                          <div key={t.tradeId} className="flex items-center justify-between py-0.5">
                            <span className={t.takerSide === 0 ? "text-[#22C55E]" : "text-[#EF4444]"}>
                              ${fmtScaled(t.price, priceDec)}
                            </span>
                            <span className="text-[#D4D4D4]">{fmtScaled(t.baseQty, 2)}</span>
                            <span className="text-[10px] text-[#737373]">#{t.height}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={() => onLaunchTerminal(activeMarket?.id)}
                      className="pro-btn-outline mt-4 flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-semibold"
                    >
                      <Terminal className="h-3.5 w-3.5" /> Trade {activeMarket?.id}
                    </button>
                  </div>
                </div>
              </div>
            </RevealSection>

            {/* Mandatory Word-by-Word Scroll Tagline Reveal */}
            <TaglineReveal text="Every tick, fill, and Go Hook executes deterministically on GnoVM and settles transparently on chain." />

            {/* Fee Regimes & Execution Modes */}
            <div id="regimes" className="pt-4">
              <RevealSection>
                <div className="flex flex-col items-center text-center">
                  <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#A0A0A0] uppercase">
                    Programmable VolGuard Engine
                  </div>
                  <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                    Adaptive Fee Regimes &amp; Order Modes
                  </h2>
                  <div className="mt-6 inline-flex rounded-full border border-white/[0.12] bg-white/[0.04] p-1">
                    <button
                      onClick={() => setTierTab("regimes")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        tierTab === "regimes" ? "bg-white text-black" : "text-[#9A9A9A] hover:text-white"
                      }`}
                    >
                      VolGuard Regimes
                    </button>
                    <button
                      onClick={() => setTierTab("orders")}
                      className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                        tierTab === "orders" ? "bg-white text-black" : "text-[#9A9A9A] hover:text-white"
                      }`}
                    >
                      Order Execution
                    </button>
                  </div>
                </div>
              </RevealSection>

              <div className="mt-10 grid gap-5 lg:grid-cols-3">
                {regimeCards.map((card) => (
                  <RevealSection key={card.title}>
                    <div
                      className={`pro-card pro-card-lift flex h-full flex-col justify-between p-6 ${
                        card.highlight ? "border-white/35 bg-[#141414]" : ""
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[11px] font-medium tracking-widest text-[#8A8A8A]">
                            {card.badge}
                          </span>
                          {card.highlight && (
                            <span className="rounded-full bg-white px-2.5 py-0.5 text-[10px] font-semibold text-black">
                              DEFAULT
                            </span>
                          )}
                        </div>
                        <h3 className="mt-3 text-xl font-semibold tracking-tight text-white">{card.title}</h3>
                        <div className="mt-6 space-y-4">
                          {card.rows.map((r) => (
                            <div key={r.label}>
                              <div className="flex items-center justify-between text-xs">
                                <span className="text-[#9A9A9A]">{r.label}</span>
                                <span className="font-mono-num font-medium text-white">{r.value}</span>
                              </div>
                              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.08]">
                                <div
                                  className="h-full rounded-full bg-white transition-all duration-500"
                                  style={{ width: `${r.pct}%` }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <button
                        onClick={() => onLaunchTerminal()}
                        className={`mt-7 w-full py-2.5 text-xs ${
                          card.highlight ? "pro-btn-white" : "pro-btn-outline font-semibold"
                        }`}
                      >
                        Try in Terminal
                      </button>
                    </div>
                  </RevealSection>
                ))}
              </div>

              {/* Monochrome Ecosystem Strip (Traders Hub payment-bar motif) */}
              <div className="mt-16 border-t border-white/[0.08] pt-10">
                <div className="flex flex-wrap items-center justify-center gap-x-10 gap-y-4 text-xs font-semibold tracking-[0.18em] text-[#737373] uppercase">
                  <span>GnoVM v1.8.1</span>
                  <span>AVL CLOB</span>
                  <span>GRC20 Canonical</span>
                  <span>Adena Wallet</span>
                  <span>gnoweb SVG</span>
                  <span>MCP Agent SDK</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* === 4. LIGHT WHITE SECTION: TRANSPARENCY & LIVE ONYX-1 CONTRACTS === */}
        <section id="architecture" className="bg-white py-20 text-[#080808] sm:py-24">
          <div className="mx-auto max-w-[1240px] px-4">
            <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-start">
              <RevealSection>
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-black/10 bg-black/[0.04] px-3 py-1 text-[11px] font-medium tracking-wide text-[#404040] uppercase">
                  Live On Chain Verification
                </div>
                <h2 className="text-3xl font-semibold tracking-tight leading-tight text-[#080808] sm:text-4xl [text-wrap:balance]">
                  Full Realm Transparency on Gno.land onyx-1
                </h2>
                <p className="mt-4 text-sm leading-relaxed text-[#525252] [text-wrap:pretty]">
                  Every package and realm is deployed directly on the onyx-1 testnet with readable Go source code,
                  canonical GRC20 verification, and real time gnoweb SVG depth charts.
                </p>

                <ul className="mt-6 space-y-3 text-sm text-[#171717]">
                  {[
                    "Phantom payment safe DepositGNOT via IsUserCall & OriginSend",
                    "Strict grc20.IsCanonicalTeller enforcement for external tokens",
                    "CheckSolvency() invariant proving zero dust vault coverage",
                    "Typed cross realm Go Hooks with zero ABI serialization overhead",
                  ].map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#080808] text-white">
                        <Check className="h-3 w-3" />
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-8 flex flex-wrap items-center gap-3">
                  <a
                    href={`${ONYX_BASE}/dex`}
                    target="_blank"
                    rel="noreferrer"
                    className="pro-btn-black inline-flex items-center gap-1.5 px-5 py-2.5 text-xs"
                  >
                    Inspect DEX on gnoweb <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <button
                    onClick={() => onLaunchTerminal()}
                    className="rounded-full border border-black/15 px-5 py-2.5 text-xs font-semibold text-[#080808] transition hover:border-black"
                  >
                    Open Terminal
                  </button>
                </div>
              </RevealSection>

              <div className="grid gap-3.5 sm:grid-cols-2">
                {deployedContracts.map((c) => (
                  <RevealSection key={c.name}>
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noreferrer"
                      className="pro-card-light group flex h-full flex-col justify-between p-5"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="rounded-full bg-[#080808] px-2.5 py-0.5 text-[10px] font-semibold text-white">
                            {c.kind}
                          </span>
                          <span className="font-mono-num text-[11px] text-[#737373]">{c.block}</span>
                        </div>
                        <div className="font-mono-num mt-3 flex items-center justify-between text-sm font-semibold text-[#080808]">
                          <span>{c.name}</span>
                          <ArrowUpRight className="h-4 w-4 text-[#737373] transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#080808]" />
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-[#525252]">{c.desc}</p>
                      </div>
                    </a>
                  </RevealSection>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* === 5. DARK SECTION: FAQ + FINAL CTA + MINIMALIST GNO FOOTER === */}
        <section id="faq" className="bg-[#080808] py-20 text-white sm:py-24">
          <div className="mx-auto max-w-[920px] px-4">
            <RevealSection>
              <div className="text-center">
                <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-white/[0.12] bg-white/[0.04] px-3 py-1 text-[11px] font-medium text-[#A0A0A0] uppercase">
                  Questions &amp; Answers
                </div>
                <h2 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                  Frequently Asked Questions
                </h2>
              </div>
            </RevealSection>

            <div className="mt-10 divide-y divide-white/[0.08] rounded-2xl border border-white/[0.1] bg-[#0D0D0D]">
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
                        className={`h-4 w-4 shrink-0 text-[#8A8A8A] transition-transform duration-200 ${
                          isOpen ? "rotate-180 text-white" : ""
                        }`}
                      />
                    </button>
                    {isOpen && <p className="mt-3 text-xs leading-relaxed text-[#9A9A9A]">{item.a}</p>}
                  </div>
                );
              })}
            </div>

            {/* Final High-Contrast CTA Banner */}
            <RevealSection>
              <div className="mt-16 rounded-2xl border border-white/[0.12] bg-[#101010] p-8 text-center sm:p-12">
                <div className="mx-auto mb-5 flex justify-center">
                  <KestrelLogo size={44} variant="dark" />
                </div>
                <h2 className="text-2xl font-semibold tracking-tight text-white sm:text-4xl">
                  Ready to trade on Gno.land?
                </h2>
                <p className="mx-auto mt-3 max-w-[480px] text-sm text-[#9A9A9A]">
                  Launch the live Hyperliquid-grade CLOB terminal connected directly to onyx-1 with instant Sim Mode or
                  Adena Wallet signing.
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

      {/* Minimalist Monochrome Footer */}
      <footer className="border-t border-white/[0.08] bg-[#050505] py-10 text-xs text-[#737373]">
        <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-between gap-4 px-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <KestrelLogo size={24} variant="dark" />
            <span className="font-semibold text-white">kestrel</span>
            <span className="font-mono-num text-[#666666]">· gno.land onyx-1</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <a href={`${ONYX_BASE}/dex`} target="_blank" rel="noreferrer" className="hover:text-white">
              gnoweb DEX
            </a>
            <a href={`${ONYX_BASE}/volhook`} target="_blank" rel="noreferrer" className="hover:text-white">
              VolGuard Realm
            </a>
            <a href="https://github.com/gifarz/kestrel" target="_blank" rel="noreferrer" className="hover:text-white">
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
