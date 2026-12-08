import { useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Check,
  ChevronDown,
  Menu,
  X,
  TrendingUp,
  ShieldCheck,
  Terminal,
  Activity,
} from "lucide-react";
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
    a: "Kestrel implements an O(log N) Central Limit Order Book directly in GnoVM using native AVL trees. Bids and asks settle in strict price time FIFO priority with GTC, IOC, FOK, PostOnly, and self trade prevention.",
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
    a: "Yes. The terminal streams real live onyx-1 orderbooks, fills, TWAP, and VolGuard telemetry immediately without a wallet. You can also toggle Sim Mode inside the terminal for instant simulated execution, or connect Adena to sign live onyx-1 transactions.",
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
    { href: "#home", label: "Home" },
    { href: "#programs", label: "Fee Regimes" },
    { href: "#tools", label: "Trading Tools" },
    { href: "#bento", label: "Architecture" },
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

  return (
    <div id="home" className="relative min-h-screen bg-[#050606] text-[#f5f7f6]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-[#9fef00] focus:px-4 focus:py-2 focus:text-xs focus:font-semibold focus:text-[#090b0a]"
      >
        Skip to content
      </a>

      <TradingBackdrop />

      {/* Top Institutional Navbar */}
      <header className="animate-pro-nav sticky top-0 z-30 border-b border-white/[0.06] bg-[#050606]/85 px-4 py-3.5 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between gap-4">
          <a href="#home" className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#9fef00]/40 bg-[#9fef00]/12">
              <TrendingUp className="h-4 w-4 text-[#9fef00]" />
            </div>
            <span className="text-sm font-semibold tracking-wider text-[#f5f7f6] uppercase">Kestrel</span>
          </a>

          <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="text-xs font-medium text-[#848b88] transition duration-200 hover:text-[#f5f7f6]"
              >
                {item.label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              onClick={() => onLaunchTerminal()}
              className="pro-btn-outline px-4 py-1.5 text-xs font-semibold tracking-wide uppercase"
            >
              Launch Terminal
            </button>
            <button
              type="button"
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              onClick={() => setMobileOpen((v) => !v)}
              className="pro-btn-outline flex h-9 w-9 items-center justify-center md:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Full-Height Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 flex flex-col justify-between bg-[#050606]/98 p-6 backdrop-blur-xl md:hidden">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold tracking-wider uppercase">Kestrel</span>
            <button onClick={() => setMobileOpen(false)} className="pro-btn-outline flex h-9 w-9 items-center justify-center">
              <X className="h-4 w-4" />
            </button>
          </div>
          <nav className="flex flex-col gap-5">
            {navLinks.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className="text-2xl font-medium text-[#f5f7f6] hover:text-[#9fef00]"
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
            className="pro-btn-lime w-full py-3 text-xs tracking-wider uppercase"
          >
            Start Trading
          </button>
        </div>
      )}

      <main id="main-content" className="relative z-10">
        {/* === 1. HERO + EMBEDDED LIVE TRADING PLATFORM === */}
        <section className="mx-auto max-w-[1240px] px-4 pt-14 pb-20 sm:pt-20">
          <div className="mx-auto max-w-[680px] text-center">
            <div className="animate-pro-rise mb-4 inline-flex items-center gap-2 text-[11px] font-medium tracking-[0.2em] text-[#c6d632] uppercase">
              <span className="h-1.5 w-1.5 rounded-full bg-[#9fef00]" />
              {liveSynced ? "LIVE ON GNO.LAND ONYX-1 TESTNET" : "ON CHAIN ORDERBOOK ON GNO.LAND"}
            </div>

            <h1 className="animate-pro-rise delay-75 text-4xl font-normal tracking-tight leading-[1.08] sm:text-6xl [text-wrap:balance]">
              <span className="text-[#f5f7f6]">Your reliable engine for</span>
              <br />
              <span className="text-[#7a807d]">deterministic on chain trading.</span>
            </h1>

            <p className="animate-pro-rise delay-150 mx-auto mt-5 max-w-[560px] text-sm leading-relaxed text-[#848b88] sm:text-base [text-wrap:pretty]">
              Central Limit Order Book built natively on GnoVM AVL trees with typed cross realm Go Hook Realms, zero
              dust escrow vaults, and instant gnoweb SVG depth.
            </p>

            <div className="animate-pro-rise delay-220 mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onLaunchTerminal()}
                className="pro-btn-lime inline-flex items-center gap-2 px-6 py-2.5 text-xs tracking-wider uppercase"
              >
                Start Trading <ArrowRight className="h-3.5 w-3.5" />
              </button>
              <a
                href={`${ONYX_BASE}/dex`}
                target="_blank"
                rel="noreferrer"
                className="pro-btn-outline inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium text-[#f5f7f6]"
              >
                Inspect gnoweb SVG <ExternalLink className="h-3.5 w-3.5 text-[#9fef00]" />
              </a>
            </div>
          </div>

          {/* Embedded Browser-Framed Live Trading Workstation Preview */}
          <div className="pro-shell animate-pro-rise delay-300 mx-auto mt-14 max-w-[1120px] overflow-hidden">
            {/* Browser/Terminal Top Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-[#111413] px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
                <span className="font-mono-num ml-2 text-[11px] text-[#848b88]">
                  kestrel-tools.pages.dev/#terminal · onyx-1
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono-num inline-flex items-center gap-1.5 rounded-full border border-[#9fef00]/30 bg-[#9fef00]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#9fef00]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#9fef00]" /> VolGuard {volRegime.regime} ({volRegime.takerFeeBps} / {volRegime.makerFeeBps} bps)
                </span>
                <button
                  onClick={() => onLaunchTerminal(previewMarketId)}
                  className="rounded-full bg-[#9fef00] px-3 py-1 text-[11px] font-semibold text-[#090b0a] transition hover:bg-[#b2ff1f]"
                >
                  Open Full Terminal
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 divide-y divide-white/[0.07] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
              {/* Left Asset / Bid-Ask Watchlist Table */}
              <div className="bg-[#0b0d0c] p-4 lg:col-span-4">
                <div className="mb-3 flex items-center justify-between text-[11px] font-medium tracking-wider text-[#848b88] uppercase">
                  <span>Live onyx-1 Markets</span>
                  <span className="font-mono-num text-[#9fef00]">Bid / Ask</span>
                </div>

                <div className="space-y-2">
                  {markets.map((m) => {
                    const dec = m.id === "kBTC-kUSD" ? 2 : 4;
                    const active = m.id === previewMarketId;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPreviewMarketId(m.id)}
                        className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left transition ${
                          active
                            ? "border-[#9fef00]/45 bg-[#141916]"
                            : "border-white/[0.06] bg-[#0f1211] hover:border-white/15"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-semibold text-[#f5f7f6]">{m.id}</div>
                          <div className="font-mono-num text-[10px] text-[#848b88]">
                            {m.openOrders} orders · {m.spreadBps} bps
                          </div>
                        </div>
                        <div className="font-mono-num text-right text-xs">
                          <div className="text-[#22c55e]">{fmtScaled(m.bestBid, dec)}</div>
                          <div className="text-[#ef4444]">{fmtScaled(m.bestAsk, dec)}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/[0.06] bg-[#0f1211] p-3 text-xs">
                  <div>
                    <div className="text-[10px] text-[#848b88]">TWAP Oracle</div>
                    <div className="font-mono-num mt-0.5 font-semibold text-[#f5f7f6]">
                      {fmtScaled(activeMarket.twap, priceDec)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-[#848b88]">On Chain Fills</div>
                    <div className="font-mono-num mt-0.5 font-semibold text-[#9fef00]">
                      {markets.reduce((s, m) => s + m.tradeCount, 0)} Verified
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Candlestick + TWAP Chart */}
              <div className="bg-[#0d0f0e] p-4 lg:col-span-8">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-3">
                    <span className="text-sm font-semibold text-[#f5f7f6]">{activeMarket.id}</span>
                    <span className="font-mono-num text-lg font-semibold text-[#9fef00]">
                      {fmtScaled(activeMarket.lastPrice, priceDec)}
                    </span>
                    <span className="font-mono-num text-[11px] text-[#848b88]">
                      Spread {activeMarket.spreadBps} bps
                    </span>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#848b88]">GnoVM ABCI Live</span>
                </div>
                <PriceChart market={activeMarket} trades={trades} priceDecimals={priceDec} />
              </div>
            </div>
          </div>
        </section>

        {/* === 2. THREE-COLUMN VOLGUARD & ORDER COMPARISON CARDS === */}
        <RevealSection id="programs" className="mx-auto max-w-[1240px] px-4 py-20">
          <div className="mx-auto max-w-[680px] text-center">
            <h2 className="text-3xl font-normal tracking-tight sm:text-5xl [text-wrap:balance]">
              <span className="text-[#f5f7f6]">Execution regimes</span>{" "}
              <span className="text-[#7a807d]">built for real liquidity.</span>
            </h2>
            <p className="mt-3 text-sm text-[#848b88]">
              VolGuard Hook Realm adapts fees and maker rebates automatically on every matched fill.
            </p>

            {/* Pill Toggle */}
            <div className="mt-7 inline-flex rounded-full border border-white/10 bg-[#0d0f0e] p-1 text-xs">
              <button
                type="button"
                onClick={() => setTierTab("regimes")}
                className={`rounded-full px-5 py-2 font-semibold transition ${
                  tierTab === "regimes" ? "bg-[#9fef00] text-[#090b0a]" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                VolGuard Regimes
              </button>
              <button
                type="button"
                onClick={() => setTierTab("orders")}
                className={`rounded-full px-5 py-2 font-semibold transition ${
                  tierTab === "orders" ? "bg-[#9fef00] text-[#090b0a]" : "text-[#848b88] hover:text-[#f5f7f6]"
                }`}
              >
                Order Modes
              </button>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {regimeCards.map((card) => (
              <div
                key={card.title}
                className={`pro-card pro-card-lift flex flex-col overflow-hidden ${
                  card.highlight ? "border-[#9fef00]/45 shadow-[0_0_50px_-24px_rgba(159,239,0,0.35)]" : ""
                }`}
              >
                {/* Header bar (Lime-crowned on center card just like Dribbble reference!) */}
                <div
                  className={`px-5 py-4 ${
                    card.highlight
                      ? "bg-[#9fef00] text-[#090b0a]"
                      : "border-b border-white/[0.07] bg-[#141716] text-[#f5f7f6]"
                  }`}
                >
                  <div
                    className={`font-mono-num text-[10px] font-semibold tracking-widest uppercase ${
                      card.highlight ? "text-[#090b0a]/75" : "text-[#848b88]"
                    }`}
                  >
                    {card.badge}
                  </div>
                  <div className="mt-0.5 text-base font-semibold tracking-wide">{card.title}</div>
                </div>

                {/* Metric Rows with Horizontal Progress Tracks */}
                <div className="flex-1 space-y-4 p-5">
                  {card.rows.map((row) => (
                    <div key={row.label}>
                      <div className="mb-1.5 flex items-center justify-between text-xs">
                        <span className="text-[#848b88]">{row.label}</span>
                        <span className="font-mono-num font-semibold text-[#f5f7f6]">{row.value}</span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-[#1c201e]">
                        <div
                          className="h-full rounded-full bg-[#9fef00]"
                          style={{ width: `${row.pct}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-9 text-center">
            <button
              onClick={() => onLaunchTerminal()}
              className="pro-btn-lime px-8 py-3 text-xs tracking-widest uppercase"
            >
              Start Trading
            </button>
          </div>
        </RevealSection>

        {/* === 3. MONOCHROME STACK STRIP === */}
        <section className="border-y border-white/[0.06] bg-[#080a09] px-4 py-7">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-6">
            <span className="text-[10px] font-semibold tracking-[0.22em] text-[#5d6360] uppercase">Powered By</span>
            <div className="flex flex-wrap items-center gap-8 text-xs font-semibold tracking-[0.14em] text-[#7a807d] uppercase">
              <span>Gno.land onyx-1</span>
              <span>GnoVM v1.8.1</span>
              <span>Native AVL Trees</span>
              <span>GRC20 Canonical</span>
              <span>Adena Wallet</span>
              <span>MCP Agents</span>
            </div>
          </div>
        </section>

        {/* === 4. ALL-IN-ONE TOOLS (2-COLUMN SPLIT) === */}
        <RevealSection id="tools" className="mx-auto max-w-[1240px] px-4 py-20 sm:py-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12">
            {/* Left Dotted Wireframe Telemetry Card */}
            <div className="pro-card overflow-hidden p-8 lg:col-span-5">
              <div
                className="relative flex h-64 flex-col items-center justify-center rounded-xl border border-white/[0.06] bg-[#080a09] p-6"
                style={{
                  backgroundImage: "radial-gradient(rgba(159,239,0,0.22) 1px, transparent 1px)",
                  backgroundSize: "18px 18px",
                }}
              >
                <div className="grid grid-cols-2 gap-3 text-xs">
                  {[
                    { name: "AVL Engine", stat: "O(log N)" },
                    { name: "VolGuard", stat: "Dynamic bps" },
                    { name: "Escrow Vault", stat: "Zero Dust" },
                    { name: "MCP Server", stat: "6 AI Tools" },
                  ].map((node) => (
                    <div
                      key={node.name}
                      className="rounded-xl border border-[#9fef00]/30 bg-[#0d0f0e]/95 px-4 py-3 text-center shadow-[0_0_24px_-12px_rgba(159,239,0,0.45)]"
                    >
                      <div className="font-semibold text-[#f5f7f6]">{node.name}</div>
                      <div className="font-mono-num mt-0.5 text-[11px] text-[#9fef00]">{node.stat}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right 2-Column Checkmark List */}
            <div className="lg:col-span-7">
              <h2 className="text-3xl font-normal tracking-tight sm:text-5xl [text-wrap:balance]">
                <span className="text-[#f5f7f6]">Trade with complete</span>{" "}
                <span className="text-[#7a807d]">all in one execution tools.</span>
              </h2>
              <p className="mt-4 max-w-[540px] text-sm leading-relaxed text-[#848b88]">
                Every primitive required for institutional market making and transparent spot trading runs natively inside
                audited Gno packages.
              </p>

              <div className="mt-7 grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                {[
                  "O(log N) AVL price time book",
                  "Typed Go MarketHook realms",
                  "Phantom payment OriginSend guard",
                  "Atomic 20 level grid orders",
                  "Self trade prevention built in",
                  "Block weighted TWAP oracle",
                  "100% on chain gnoweb SVG depth",
                  "AI market maker MCP server",
                ].map((item) => (
                  <div key={item} className="flex items-center gap-2.5 text-[#d5dad7]">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#9fef00]/15 text-[#9fef00]">
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{item}</span>
                  </div>
                ))}
              </div>

              <div className="mt-8">
                <button
                  onClick={() => onLaunchTerminal()}
                  className="pro-btn-lime inline-flex items-center gap-2 px-6 py-2.5 text-xs tracking-wider uppercase"
                >
                  Open Live Terminal <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </RevealSection>

        {/* === 5. WORD-BY-WORD TAGLINE REVEAL === */}
        <section className="mx-auto max-w-[1240px] px-4">
          <TaglineReveal text="Every order, every fill, and every dynamic fee rule executes transparently inside GnoVM without a single off chain sequencer." />
        </section>

        {/* === 6. BENTO ARCHITECTURE GRID === */}
        <RevealSection id="bento" className="mx-auto max-w-[1240px] px-4 py-16 sm:py-24">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Top-left wide card */}
            <div className="pro-card pro-card-lift flex flex-col justify-between p-6 lg:col-span-7">
              <div>
                <div className="font-mono-num text-[11px] text-[#9fef00] uppercase">Deterministic Matching</div>
                <h3 className="mt-1.5 text-2xl font-medium text-[#f5f7f6]">Zero slippage limit execution</h3>
                <p className="mt-2 max-w-md text-sm text-[#848b88]">
                  Live resting bids and asks clear at exact tick boundaries with integer fixed point math and zero
                  rounding dust.
                </p>
              </div>
              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-white/[0.06] bg-[#080a09] p-4">
                <div className="flex items-center gap-3 font-mono-num text-xs">
                  <span className="rounded-md border border-[#22c55e]/30 bg-[#22c55e]/10 px-2.5 py-1 text-[#22c55e]">
                    BID {fmtScaled(activeMarket.bestBid, priceDec)}
                  </span>
                  <span className="rounded-md border border-[#9fef00]/40 bg-[#9fef00]/15 px-2.5 py-1 text-[#9fef00]">
                    TWAP {fmtScaled(activeMarket.twap, priceDec)}
                  </span>
                  <span className="rounded-md border border-[#ef4444]/30 bg-[#ef4444]/10 px-2.5 py-1 text-[#ef4444]">
                    ASK {fmtScaled(activeMarket.bestAsk, priceDec)}
                  </span>
                </div>
                <button
                  onClick={() => onLaunchTerminal(activeMarket.id)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#9fef00] hover:underline"
                >
                  Trade {activeMarket.id} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Top-right card */}
            <div className="pro-card pro-card-lift flex flex-col justify-between p-6 lg:col-span-5">
              <div>
                <div className="font-mono-num text-[11px] text-[#c6d632] uppercase">Verifiable Solvency</div>
                <h3 className="mt-1.5 text-2xl font-medium text-[#f5f7f6]">Live gnoweb SVG & proofs</h3>
                <p className="mt-2 text-sm text-[#848b88]">
                  Inspect live vault solvency, protocol fees, and base64 SVG depth charts straight from onyx-1.
                </p>
              </div>
              <div className="mt-6 flex items-center justify-between rounded-xl border border-white/[0.06] bg-[#080a09] p-4">
                <div className="flex items-center gap-2 text-xs text-[#f5f7f6]">
                  <ShieldCheck className="h-4 w-4 text-[#9fef00]" /> 10 / 10 Gno v1.8.1 Tests Passing
                </div>
                <a
                  href={`${ONYX_BASE}/dex`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#9fef00] hover:underline"
                >
                  gnoweb <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {/* Bottom full-width architecture flow card */}
            <div className="pro-card p-6 lg:col-span-12">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-mono-num text-[11px] text-[#9fef00] uppercase">Cross Realm Flow</div>
                  <h3 className="mt-1 text-xl font-medium text-[#f5f7f6]">Composable GnoVM execution pipeline</h3>
                </div>
                <span className="font-mono-num flex items-center gap-1.5 text-xs text-[#848b88]">
                  <Activity className="h-3.5 w-3.5 text-[#9fef00]" /> Zero ABI Serialization
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                {[
                  { tag: "01", title: "Trader / Adena / MCP", sub: "MsgCall signed tx" },
                  { tag: "02", title: "r/kestrel/dex", sub: "Escrow & AVL matching" },
                  { tag: "03", title: "r/kestrel/volhook", sub: "cross(cur) dynamic fees" },
                  { tag: "04", title: "On Chain Settlement", sub: "Zero dust & SVG Render" },
                ].map((node) => (
                  <div key={node.tag} className="rounded-xl border border-white/[0.08] bg-[#080a09] p-4">
                    <div className="font-mono-num text-[10px] font-semibold text-[#9fef00]">STAGE {node.tag}</div>
                    <div className="mt-1 text-sm font-semibold text-[#f5f7f6]">{node.title}</div>
                    <div className="mt-0.5 text-xs text-[#848b88]">{node.sub}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </RevealSection>

        {/* === 7. FAQ ACCORDION === */}
        <RevealSection id="faq" className="mx-auto max-w-[820px] px-4 py-16">
          <div className="text-center">
            <h2 className="text-3xl font-normal tracking-tight sm:text-4xl">
              <span className="text-[#f5f7f6]">Frequently asked</span>{" "}
              <span className="text-[#7a807d]">questions.</span>
            </h2>
          </div>

          <div className="mt-9 space-y-2.5">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="pro-card overflow-hidden">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-medium text-[#f5f7f6] transition hover:text-[#9fef00]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[#848b88] transition-transform duration-300 ${
                        isOpen ? "rotate-180 text-[#9fef00]" : ""
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="border-t border-white/[0.07] px-5 py-4 text-sm leading-relaxed text-[#848b88]">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </RevealSection>

        {/* === 8. BOTTOM CTA === */}
        <RevealSection className="mx-auto max-w-[1120px] px-4 pt-6 pb-20">
          <div className="pro-shell overflow-hidden px-6 py-14 text-center sm:px-12">
            <div className="font-mono-num text-[11px] font-semibold tracking-[0.2em] text-[#c6d632] uppercase">
              Start Trading On Chain
            </div>
            <h2 className="mt-2.5 text-3xl font-normal tracking-tight sm:text-5xl [text-wrap:balance]">
              <span className="text-[#f5f7f6]">Launch the live Kestrel</span>{" "}
              <span className="text-[#7a807d]">terminal today.</span>
            </h2>
            <p className="mx-auto mt-3 max-w-lg text-sm text-[#848b88]">
              Inspect real resting orderbooks on onyx-1, claim testnet tokens, or deploy a single transaction grid.
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => onLaunchTerminal()}
                className="pro-btn-lime inline-flex items-center gap-2 px-7 py-3 text-xs tracking-wider uppercase"
              >
                <Terminal className="h-4 w-4" /> Start From Today
              </button>
              <a
                href={`${ONYX_BASE}/dex`}
                target="_blank"
                rel="noreferrer"
                className="pro-btn-outline inline-flex items-center gap-1.5 px-6 py-3 text-xs font-medium"
              >
                View gnoweb Realm <ExternalLink className="h-3.5 w-3.5 text-[#9fef00]" />
              </a>
            </div>
          </div>
        </RevealSection>
      </main>

      {/* Footer */}
      <footer className="relative z-10 border-t border-white/[0.08] bg-[#050606] px-4 py-10">
        <div className="mx-auto flex max-w-[1240px] flex-col items-start justify-between gap-6 sm:flex-row sm:items-center">
          <div>
            <div className="flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#9fef00]" />
              <span className="text-sm font-semibold tracking-wider uppercase">Kestrel</span>
              <span className="text-xs text-[#848b88]">· Gno.land onyx-1 CLOB</span>
            </div>
            <p className="mt-1 text-xs text-[#5d6360]">
              Open source Gno v1.8.1 smart contracts for the Gnome Tavern Hackathon.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono-num text-xs text-[#848b88]">
            <a href={`${ONYX_BASE}/dex`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">r/dex</a>
            <a href={`${ONYX_BASE}/volhook`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">r/volhook</a>
            <a href={`${ONYX_BASE}/tokens`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">r/tokens</a>
            <a href={`${ONYX_PKG_BASE}/orderbook`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">p/orderbook</a>
            <a href={`${ONYX_PKG_BASE}/hook`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">p/hook</a>
            <a href={`${ONYX_PKG_BASE}/tickmath`} target="_blank" rel="noreferrer" className="hover:text-[#9fef00]">p/tickmath</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
