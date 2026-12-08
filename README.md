# Kestrel — On-Chain Central Limit Order Book (CLOB) & Programmable Hook-Realm DEX

> **Built for the Gnome Tavern Hackathon on Gno.land (`onyx-1`, Gno v1.8.1)**
>
> **Live Web App (Cloudflare Pages):** https://kestrel-tools.pages.dev
> **Live `gnoweb` On-Chain SVG DEX:** https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex
> **Source Code:** https://github.com/gifarz/kestrel

### Live `onyx-1` Testnet Deployment
| Component | Live On-Chain Path | gnoweb Link |
| :--- | :--- | :--- |
| **Kestrel DEX (Core CLOB)** | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex` | [View Live SVG Depth & Markets](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex) |
| **VolGuard Hook Realm** | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/volhook` | [View Live Volatility Regime](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/volhook) |
| **Testnet GRC20 Faucet** | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tokens` | [View kUSD / kBTC Supply](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tokens) |
| **Orderbook Engine (`/p/`)** | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/orderbook` | [Inspect Pure Package](https://onyx.testnets.gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/orderbook) |
| **Hook Interface (`/p/`)** | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/hook` | [Inspect Interface](https://onyx.testnets.gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/hook) |
| **Fixed-Point Math (`/p/`)** | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tickmath` | [Inspect Math Library](https://onyx.testnets.gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tickmath) |

**Kestrel** is a fully on-chain, deterministic `O(log N)` Central Limit Order Book (CLOB) exchange built natively on GnoVM's AVL trees, featuring **Gno-native typed cross-realm Go Hook Realms**, zero-dust escrow vaults, single-transaction on-chain grid market making, live `gnoweb` SVG depth charts, an AI Market-Maker MCP Server, and a React trading terminal.

---

## Why Kestrel Exploits Gno.land's Unique Superpowers

1. **Typed Cross-Realm Go Hooks (`p/kestrel/hook` + `r/kestrel/volhook`):**
   Unlike EVM/CosmWasm DEXs that ABI-encode or JSON-serialize opaque bytes, any external Gno Realm can implement `hook.MarketHook` (`BeforeOrder(cur realm, HookContext)` and `AfterTrade(cur realm, TradeContext)`) and attach directly to a Kestrel market over `cross(cur)`.
2. **Native `O(log N)` AVL Price-Time Priority Matching (`p/kestrel/orderbook`):**
   Built directly on `gno.land/p/nt/avl/v0` with 20-char zero-padded price keys, strict FIFO queues per tick, **GTC / IOC / FOK / Post-Only** time-in-force, **Self-Trade Prevention (STP)**, block-weighted **TWAP Oracle**, and bounded trade ring-buffers (`MaxRecentTrades = 128`).
3. **Zero-Dust Escrow & Gno v1.8.1 Security:**
   - Native `ugnot` deposits enforce `cur.Previous().IsUserCall()` + `unsafe.OriginSend()` + live `banker.NewReadonlyBanker()` balance solvency checks (100% phantom-payment proof).
   - External GRC20 tokens enforce `grc20.IsCanonicalTeller(teller)` to reject spoofed/embedded teller attacks.
   - `CheckSolvency(cur realm, asset)` verifies `held >= totalAccounted` on-chain to the exact integer unit.
   - Zero floating-point arithmetic anywhere — 100% overflow-safe fixed-point integer math (`p/kestrel/tickmath`).
4. **100% On-Chain `gnoweb` SVG Depth Charts:**
   `Render(path)` uses `gno.land/p/nt/svg/v0` to render live cumulative bid/ask depth curves directly from chain state.

---

## Architecture

```
contracts/gno.land/
├── p/kestrel/
│   ├── tickmath/    # Overflow-safe fixed-point pricing, tick alignment, fee/rebate bps, AVL keys
│   ├── hook/        # Typed cross-realm MarketHook interface (HookContext, HookDecision, TradeContext)
│   └── orderbook/   # O(log N) AVL CLOB matching engine, STP, FOK/IOC/PostOnly, TWAP, SVG depth chart
└── r/kestrel/
    ├── tokens/      # Canonical GRC20 testnet assets (kUSD, kBTC) with 1-tx Faucet
    ├── volhook/     # Autonomous VolGuard Hook Realm (EWMA dynamic fees + 25% circuit breaker)
    └── dex/         # Multi-market CLOB exchange, zero-dust escrow vault, 1-tx Grid MM, JSON RPC, gnoweb UI

mcp-server/          # Model Context Protocol (MCP) server for AI market-making agents on onyx-1
web/                 # React + Vite + Tailwind trading terminal (Adena wallet + Live onyx-1 + Sim Mode)
scripts/             # One-command onyx-1 deployment script (deploy-onyx.ps1)
```

---

## Verified Gno v1.8.1 Test Suite

All packages and cross-realm integration tests compile and pass under `gno v1.8.1`:
- `p/kestrel/tickmath`: 4/4 tests passing (tick alignment, overflow-safe `CalcQuoteCost`/`CalcQuoteCostCeil`, negative maker rebates, AVL key ordering)
- `p/kestrel/orderbook`: 3/3 tests passing (strict price-time FIFO, partial fills, Post-Only, IOC, FOK, Self-Trade Prevention, TWAP, SVG depth render)
- `r/kestrel/volhook`: 1/1 test passing (EWMA Calm -> Volatile dynamic fee transitions + 25% circuit breaker)
- `r/kestrel/dex`: 2/2 integration tests passing (Faucet -> Approve -> DepositGNOT/DepositToken -> Partial Fill -> Cross-Realm VolGuard Hook -> Maker Rebate -> Cancel -> Exact Solvency Check -> Single-TX 6-Level Grid -> JSON & SVG Render)

---

## Quickstart

### 1. Run Web Trading Terminal
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173`. Use **Sim Mode** immediately with zero setup, or switch to **Live onyx-1** and connect **Adena Wallet**.

### 2. Build & Run MCP Server (AI Market-Maker Agent)
```bash
cd mcp-server
npm install
npm run build
KESTREL_RPC_URL=https://rpc.onyx.testnets.gno.land:443 KESTREL_NAMESPACE=<your-ns> npm start
```

### 3. Deploy to Gno.land `onyx-1` Testnet
```powershell
.\scripts\deploy-onyx.ps1 -Namespace "<your-g1-address-or-namespace>" -KeyName "<your-gnokey>"
```
