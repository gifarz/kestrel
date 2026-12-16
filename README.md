<div align="center">

<img src="web/public/kestrel-logo.jpg" alt="Kestrel Logo" width="84" height="84" style="border-radius: 18px;" />

# KESTREL

**Deterministic On-Chain `O(log N)` Central Limit Order Book (CLOB) & Programmable Go Hook-Realm DEX on Gno.land**

[![Live Workstation](https://img.shields.io/badge/Live%20App-kestrel--tools.pages.dev-08080a?style=for-the-badge&logo=cloudflarepages&logoColor=white)](https://kestrel-tools.pages.dev)
[![Watch Demo](https://img.shields.io/badge/Demo%20Video-YouTube-ef4444?style=for-the-badge&logo=youtube&logoColor=white)](https://youtu.be/hFbsBCBdzkI)
[![Gno.land Mainnet](https://img.shields.io/badge/Gno.land-gnoland--1%20Mainnet-22c55e?style=for-the-badge)](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/dex)
[![Gno.land onyx-1](https://img.shields.io/badge/Testnet-onyx--1%20Live-18181b?style=for-the-badge)](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex)
[![GnoVM Tests](https://img.shields.io/badge/Gno%20v1.8.1%20Tests-26%2F26%20PASS-ffffff?style=for-the-badge&labelColor=18181b)](contracts/)
[![DoraHacks BUIDL](https://img.shields.io/badge/Gnome%20Tavern-DoraHacks-f97316?style=for-the-badge)](https://dorahacks.io/build/54308)

<p>
  <a href="https://kestrel-tools.pages.dev"><b>Launch Terminal</b></a> •
  <a href="https://youtu.be/hFbsBCBdzkI"><b>Watch 2-Min Demo</b></a> •
  <a href="https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/dex"><b>Mainnet DEX (gnoland-1)</b></a> •
  <a href="https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex"><b>Testnet DEX (onyx-1)</b></a> •
  <a href="#live-gnoland-1-mainnet-deployment"><b>Deployed Realms</b></a> •
  <a href="#architecture"><b>Architecture</b></a>
</p>

<br />

<img src="docs/assets/terminal-live.png" alt="Kestrel Trading Workstation on Gno.land onyx-1" width="100%" />

</div>

---

## Overview

**Kestrel** is a fully on-chain spot Central Limit Order Book (CLOB) built natively for **GnoVM** (`gno v1.8.1`). Instead of relying on off-chain sequencers, opaque indexers, or rigid AMM curves, Kestrel pairs `O(log N)` AVL price-time priority matching with **Gno-native typed cross-realm Go Hook Realms** (`cross(cur)`), zero-dust escrow vaults, 1-transaction atomic grid market making, on-chain `gnoweb` SVG depth charts, an **AI Market-Maker MCP Server**, and an automated **MM Liquidity Keeper**.

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/assets/landing-hero.png" alt="Kestrel Landing Page" width="100%" />
      <sub><b>Monochrome Traders Hub Landing Page</b> — live <code>onyx-1</code> telemetry</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/assets/gnoweb-svg.png" alt="Live On-Chain gnoweb SVG Depth Chart" width="100%" />
      <sub><b>100% On-Chain <code>gnoweb</code> SVG Depth Chart</b> — rendered via <code>p/nt/svg/v0</code></sub>
    </td>
  </tr>
</table>

---

## Live `gnoland-1` Mainnet Deployment

All **8 Kestrel packages & realms** are deployed on **Gno.land Mainnet (`gnoland-1`)** under deployer [`g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4`](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/dex) *(also running live with active markets on [`onyx-1`](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex), switchable 1-click inside the terminal)*:

| Component | Type | Block (`gnoland-1`) | Live On-Chain Path | Explorer |
| :--- | :---: | :---: | :--- | :--- |
| **Kestrel Core DEX** | Realm | `#2327298` | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/dex` | [Mainnet ↗](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/dex) · [onyx-1 ↗](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/dex) |
| **VolGuard Hook** | Realm | `#2324171` | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/volhook` | [Mainnet ↗](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/volhook) · [onyx-1 ↗](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/volhook) |
| **LoyaltyVIP Hook** | Realm | `#2324173` | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/loyaltyhook` | [Mainnet ↗](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/loyaltyhook) · [onyx-1 ↗](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/loyaltyhook) |
| **Hook-Market Factory** | Realm | `#2327300` | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/hookfactory` | [Mainnet ↗](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/v1/hookfactory) · [onyx-1 ↗](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/hookfactory) |
| **Settlement Assets (GRC20)** | Realm | `#2324169` | `gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tokens` | [Mainnet ↗](https://gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tokens) · [onyx-1 ↗](https://onyx.testnets.gno.land/r/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tokens) |
| **Orderbook Engine** | Pure Pkg | `#2324167` | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/orderbook` | [Mainnet ↗](https://gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/orderbook) |
| **Hook Interface** | Pure Pkg | `#2324166` | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/hook` | [Mainnet ↗](https://gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/hook) |
| **Fixed-Point Math** | Pure Pkg | `#2324164` | `gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tickmath` | [Mainnet ↗](https://gno.land/p/g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel/tickmath) |

---

## Architecture

```mermaid
flowchart LR
    subgraph Clients["Clients & Automated Agents"]
        UI["Web Workstation\n(TradingView v5 + Adena)"]
        MCP["AI Market-Maker\nMCP Server (6 Tools)"]
        MM["Automated MM Keeper\n(scripts/mm-keeper.mjs)"]
    end

    subgraph Core["Gno.land Core Realms & Packages"]
        DEX["r/kestrel/dex\nMulti-Market CLOB + Zero-Dust Vault\n1-TX Grid + gnoweb SVG"]
        OB["p/kestrel/orderbook\nO(log N) AVL + FIFO + STP + TWAP"]
        MATH["p/kestrel/tickmath\nOverflow-Safe Fixed-Point Int64"]
        TOK["r/kestrel/tokens\nGRC20 kUSD & kBTC + Faucet"]
    end

    subgraph Hooks["Typed Cross-Realm Go Hooks — cross(cur)"]
        IFACE["p/kestrel/hook\nBeforeOrder / AfterTrade"]
        VOL["r/kestrel/volhook\nEWMA Fees (5→35 bps) + ±25% Breaker"]
        VIP["r/kestrel/loyaltyhook\nVIP Tiers (-6 bps) + ±20% Band Guard"]
        FAC["r/kestrel/hookfactory\nPermissionless 3-Way Market Launcher"]
    end

    UI -- "ABCI vm/qeval & Adena" --> DEX
    MCP -- "vm/qeval RPC" --> DEX
    MM -- "gnokey Post-Only ALO" --> DEX
    DEX --> OB
    DEX --> MATH
    DEX <--> TOK
    DEX -- "cross(cur)" --> IFACE
    IFACE -.-> VOL
    IFACE -.-> VIP
    FAC -- "Launch & Bind" --> DEX
    FAC -.-> VOL
    FAC -.-> VIP
```

---

## Key Capabilities

| Capability | Technical Implementation |
| :--- | :--- |
| **Typed Cross-Realm Go Hooks** | Any external Gno Realm implementing `hook.MarketHook` (`BeforeOrder`, `AfterTrade`) attaches directly to a Kestrel market over `cross(cur)` — zero ABI encoding, zero JSON serialization overhead. |
| **VolGuard & LoyaltyVIP Live** | Two distinct Hook Realms run simultaneously on the same DEX: **VolGuard** dynamically scales taker fees (`5 → 35 bps`) and maker rebates (`-2 → -5 bps`) via EWMA volatility with a `±25%` circuit breaker; **LoyaltyVIP** tracks cumulative trader volume (`Bronze → Diamond`) for up to `-6 bps` maker rebates. |
| **`O(log N)` AVL Matching Engine** | Built on `gno.land/p/nt/avl/v0` with 20-char zero-padded price keys, strict FIFO tick queues, **GTC / IOC / FOK / Post-Only (ALO)** time-in-force, **Self-Trade Prevention (STP)**, block-weighted **TWAP Oracle**, and bounded trade ring buffers (`MaxRecentTrades = 128`). |
| **Zero-Dust Vault Security (v1.8.1)** | Native `ugnot` deposits enforce `cur.Previous().IsUserCall()`, `unsafe.OriginSend()`, and live `banker.NewReadonlyBanker()` checks; GRC20 deposits enforce `grc20.IsCanonicalTeller(teller)`; `CheckSolvency()` proves `held >= totalAccounted` to the exact integer unit. |
| **1-TX Atomic Grid Market Making** | `PlaceGridOrders(marketID, lower, upper, levels, qty)` deploys 2–20 symmetric Post-Only bid/ask levels in a single transaction. |
| **Institutional Trading Terminal** | TradingView `lightweight-charts` v5 with resting order lines, stepped HTML-axis Depth Chart, tick grouping, L2 slippage calculator, persistent Adena Wallet modal, 1-tx atomic Faucet-to-Vault minting, `Ctrl+K` Command Palette, On-Chain Proof drawer, and zero-wallet **Sandbox Mode**. |
| **AI Copilot MCP & MM Keeper** | 6-tool Model Context Protocol server (`mcp-server/`) for AI market-making agents plus a zero-dependency automated liquidity keeper (`scripts/mm-keeper.mjs`) that continuously replenishes post-only bid/ask ladders on `onyx-1` or `gnoland-1`. |

<div align="center">
  <img src="docs/assets/terminal-ai-grid.png" alt="Kestrel AI Copilot and 1-TX Atomic Grid Execution" width="92%" />
  <br />
  <sub><b>In-Terminal AI Copilot (MCP) + 1-TX Atomic Grid Deployment</b> with live resting order lines</sub>
</div>

---

## Verified Gno v1.8.1 Test Suite (`26 / 26 PASS`)

| Package / Realm | Passing | Coverage Highlights |
| :--- | :---: | :--- |
| `p/kestrel/tickmath` | **7 / 7** | Tick alignment, overflow-safe `CalcQuoteCost` / `CalcQuoteCostCeil`, 200-pair ceil invariant grid, negative maker rebates, AVL key ordering |
| `p/kestrel/orderbook` | **7 / 7** | Strict FIFO price-time priority, multi-level price improvement sweep, cancel-middle FIFO preservation, Post-Only, IOC, FOK rollback, STP, TWAP, SVG render |
| `r/kestrel/volhook` | **3 / 3** | EWMA `Calm → Active → Volatile` transitions, calm decay, `±25%` upside/downside circuit breaker, `gnoweb` render |
| `r/kestrel/loyaltyhook` | **4 / 4** | `Bronze → Silver → Gold → Diamond` VIP rebate tiers (`-6 bps`), `±20%` fat-finger band guard, JSON telemetry, leaderboard render |
| `r/kestrel/dex` | **5 / 5** | Full spot lifecycle, 1-TX Grid + SVG render, **multi-hook composability (`volhook` + `loyaltyhook` simultaneously)**, STP + solvency, **60-operation property fuzz zero-dust solvency test** |

---

## Repository Structure

```text
kestrel/
├── contracts/gno.land/
│   ├── p/kestrel/
│   │   ├── tickmath/        # Overflow-safe fixed-point pricing, bps fees, padded AVL keys
│   │   ├── hook/            # Typed cross-realm MarketHook interface (BeforeOrder / AfterTrade)
│   │   └── orderbook/       # O(log N) AVL CLOB engine, FIFO, STP, TWAP, p/nt/svg depth renderer
│   └── r/kestrel/
│       ├── tokens/          # Canonical GRC20 testnet assets (kUSD, kBTC) + 1-tx Faucet
│       ├── volhook/         # Autonomous VolGuard EWMA fee + ±25% circuit breaker Hook Realm
│       ├── loyaltyhook/     # Stateful LoyaltyVIP volume tier Hook Realm (-6 bps rebate)
│       ├── hookfactory/     # Permissionless 3-way cross-realm Market + Hook Factory
│       └── dex/             # Multi-market CLOB DEX, zero-dust vault, 1-tx Grid, JSON RPC, gnoweb
├── web/                     # React 19 + TypeScript + Vite + Tailwind v4 + TradingView v5 workstation
├── mcp-server/              # 6-tool Model Context Protocol (MCP) server for AI market makers
├── scripts/
│   ├── deploy-onyx.ps1      # One-command onyx-1 deployment script
│   └── mm-keeper.mjs        # Automated on-chain post-only Market-Maker liquidity keeper
└── docs/assets/             # Product screenshots & documentation assets
```

---

## Quickstart

### 1. Run the Web Trading Terminal
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:5173`. Trade immediately in **Sandbox Mode** with zero setup, or switch to **Live `onyx-1`** and connect **Adena Wallet** (claim free `onyx-1` GNOT at [`faucet.gno.land`](https://faucet.gno.land), then use the 1-click **Vault & Faucet** modal for `kUSD` / `kBTC`).

### 2. Run the Gno v1.8.1 Test Suite
```bash
cd contracts
gno test -v ./...
```

### 3. Run the Automated Market-Maker Keeper
```bash
# Dry-run inspect live onyx-1 orderbooks & planned orders
node scripts/mm-keeper.mjs --dry-run --once

# Run continuously every 30s to keep all markets liquid
node scripts/mm-keeper.mjs --interval 30 --min-levels 5
```

### 4. Build & Run the AI Market-Maker MCP Server
```bash
cd mcp-server
npm install
npm run build
KESTREL_RPC_URL=https://rpc.onyx.testnets.gno.land:443 \
KESTREL_NAMESPACE=g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel \
npm start
```

### 5. Deploy to `onyx-1` Testnet
```powershell
.\scripts\deploy-onyx.ps1 -Namespace "<your-g1-address-or-namespace>" -KeyName "<your-gnokey>"
```

---

<div align="center">
  <sub>Built for the <b>Gnome Tavern Hackathon</b> on Gno.land · Zero floating-point math · Zero off-chain sequencers · 100% deterministic Go.</sub>
</div>
