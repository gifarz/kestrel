#!/usr/bin/env node
/**
 * Kestrel CLOB Automated Market-Maker (MM) Keeper
 *
 * Monitors live Gno.land orderbooks (onyx-1 or gnoland-1) via ABCI vm/qeval and
 * automatically replenishes two-sided resting liquidity whenever bids or asks
 * drop below the configured minimum depth.
 *
 * Usage:
 *   node scripts/mm-keeper.mjs --dry-run --once   # Inspect books & planned orders
 *   node scripts/mm-keeper.mjs --once             # Replenish once and exit
 *   node scripts/mm-keeper.mjs --interval 30      # Run continuously every 30s
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const ONCE = args.includes("--once");
const DRY_RUN = args.includes("--dry-run");
const intervalIdx = args.indexOf("--interval");
const INTERVAL_SEC = intervalIdx >= 0 ? Math.max(10, parseInt(args[intervalIdx + 1], 10) || 30) : 30;
const minLevelsIdx = args.indexOf("--min-levels");
const MIN_LEVELS = minLevelsIdx >= 0 ? Math.max(2, parseInt(args[minLevelsIdx + 1], 10) || 4) : 4;

const CFG = {
  rpcUrl: process.env.KESTREL_RPC_URL || "https://rpc.onyx.testnets.gno.land",
  chainId: process.env.KESTREL_CHAIN_ID || "onyx-1",
  namespace: process.env.KESTREL_NAMESPACE || "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel",
  dexAddr: process.env.KESTREL_DEX_ADDR || "g12w4ave48n0z6ge00fm64jvdjah5365rznvns2a",
  gnokeyBin:
    process.env.KESTREL_GNOKEY_BIN ||
    (process.platform === "win32" ? "C:\\Users\\gifar\\go\\bin\\gnokey.exe" : "gnokey"),
  keyHome: process.env.KESTREL_KEY_HOME || path.join(REPO_ROOT, ".gnokeys"),
  keyName: process.env.KESTREL_KEY_NAME || "kestrel_deployer",
  keyPass: process.env.KESTREL_KEY_PASS || "kestrel-testnet",
  mmAddr: process.env.KESTREL_MM_ADDR || "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4",
  gasFee: process.env.KESTREL_GAS_FEE || "1000000ugnot",
  gasWanted: process.env.KESTREL_GAS_WANTED || "35000000",
  maxDeposit: process.env.KESTREL_MAX_DEPOSIT || "5000000ugnot",
};

const DEX_PKG = `gno.land/r/${CFG.namespace}/dex`;
const TOKENS_PKG = `gno.land/r/${CFG.namespace}/tokens`;

const SIDE_BID = 0;
const SIDE_ASK = 1;
const TIF_POST_ONLY = 3; // ALO (never crosses existing user orders)

// Per-market sizing & spread ladder (% offsets from reference price)
const MARKET_PROFILES = {
  "GNOT-kUSD": {
    qtyPerLevel: 5_000_000, // 5 GNOT per ask level (6 levels = 30 GNOT)
    bidQtyPerLevel: 25_000_000, // 25 GNOT per bid level (deep kUSD bids!)
    offsetsBps: [50, 120, 210, 320, 460, 620],
  },
  "kBTC-kUSD": {
    qtyPerLevel: 250_000, // 0.25 kBTC per level (~$11,500/level, 6 levels = ~$70k/side!)
    bidQtyPerLevel: 250_000,
    offsetsBps: [35, 85, 150, 240, 350, 500],
  },
  "GNOT-kBTC": {
    qtyPerLevel: 5_000_000, // 5 GNOT per ask level
    bidQtyPerLevel: 20_000_000, // 20 GNOT per bid level
    offsetsBps: [80, 180, 300, 450, 650, 850],
  },
};

function toHex(str) {
  return "0x" + Buffer.from(str, "utf8").toString("hex");
}

function alignTick(price, tickSize, roundUp) {
  if (tickSize <= 1) return Math.max(1, Math.round(price));
  const rem = price % tickSize;
  if (rem === 0) return Math.max(tickSize, price);
  return roundUp ? price + (tickSize - rem) : Math.max(tickSize, price - rem);
}

async function qeval(pkgPath, expr) {
  const payload = `${pkgPath}.${expr}`;
  const url = `${CFG.rpcUrl.replace(/\/$/, "")}/abci_query?path=%22vm/qeval%22&data=${toHex(payload)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
  const json = await res.json();
  const base = json?.result?.response?.ResponseBase;
  if (base?.Error) throw new Error(`vm/qeval error: ${JSON.stringify(base.Error)}`);
  if (!base?.Data) return "";
  const decoded = Buffer.from(base.Data, "base64").toString("utf8").trim();
  const match = decoded.match(/^\("([\s\S]*)"\s+string\)$/);
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`);
    } catch {
      return match[1];
    }
  }
  return decoded;
}

function broadcastCall(pkgPath, func, callArgs, send = "") {
  const cmdArgs = [
    "maketx",
    "call",
    "-home",
    CFG.keyHome,
    "-pkgpath",
    pkgPath,
    "-func",
    func,
    "-gas-fee",
    CFG.gasFee,
    "-gas-wanted",
    CFG.gasWanted,
    "-max-deposit",
    CFG.maxDeposit,
    "-broadcast",
    "-chainid",
    CFG.chainId,
    "-remote",
    CFG.rpcUrl,
    "-insecure-password-stdin",
  ];
  if (send) {
    cmdArgs.push("-send", send);
  }
  for (const a of callArgs) {
    cmdArgs.push("-args", String(a));
  }
  cmdArgs.push(CFG.keyName);

  if (DRY_RUN) {
    console.log(`  [DRY-RUN] ${pkgPath}.${func}(${callArgs.join(", ")})${send ? ` [send=${send}]` : ""}`);
    return { ok: true, dryRun: true };
  }

  const res = spawnSync(CFG.gnokeyBin, cmdArgs, {
    input: `${CFG.keyPass}\n`,
    encoding: "utf8",
    timeout: 60_000,
  });

  const combined = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
  if (res.status !== 0 || combined.includes("Error:") || combined.includes("panic:")) {
    console.error(`  [ERR] ${pkgPath}.${func}(${callArgs.join(", ")}): ${combined.slice(0, 320)}`);
    return { ok: false, out: combined };
  }
  const heightMatch = combined.match(/HEIGHT:\s*(\d+)/i);
  const hashMatch = combined.match(/HASH:\s*([A-Fa-f0-9]+)/i);
  console.log(
    `  [OK] ${pkgPath}.${func}(${callArgs.join(", ")}) -> height=${heightMatch?.[1] || "?"} hash=${(hashMatch?.[1] || "").slice(0, 12)}`
  );
  return { ok: true, out: combined };
}

async function ensureVaultBalance(vaultBalances, asset, requiredScaled) {
  const avail = vaultBalances[asset]?.available || 0;
  if (avail >= requiredScaled) return true;
  const deficit = requiredScaled - avail;

  if (asset === "kUSD" || asset === "kBTC") {
    const faucetUnit = asset === "kUSD" ? 10_000_000_000 : 1_000_000;
    const mintCalls = Math.min(3, Math.ceil(deficit / faucetUnit));
    const totalDeposit = mintCalls * faucetUnit;
    console.log(`  [TOP-UP] Vault ${asset} low (avail=${avail}, need=${requiredScaled}). Minting & depositing ${totalDeposit}...`);
    for (let i = 0; i < mintCalls; i++) {
      broadcastCall(TOKENS_PKG, "Faucet", [asset]);
    }
    broadcastCall(TOKENS_PKG, "Approve", [asset, CFG.dexAddr, String(totalDeposit)]);
    const dep = broadcastCall(DEX_PKG, "DepositToken", [asset, String(totalDeposit)]);
    if (dep.ok && !DRY_RUN) {
      vaultBalances[asset] = {
        available: avail + totalDeposit,
        locked: vaultBalances[asset]?.locked || 0,
      };
    }
    return dep.ok;
  }

  if (asset === "ugnot") {
    // Deposit needed GNOT from keeper wallet into DEX escrow (keep ~5 GNOT gas reserve)
    const depositAmt = Math.min(18_000_000, Math.max(deficit, 10_000_000));
    console.log(`  [TOP-UP] Vault GNOT low (avail=${avail}, need=${requiredScaled}). Depositing ${depositAmt}ugnot...`);
    const dep = broadcastCall(DEX_PKG, "DepositGNOT", [], `${depositAmt}ugnot`);
    if (dep.ok && !DRY_RUN) {
      vaultBalances.ugnot = {
        available: avail + depositAmt,
        locked: vaultBalances.ugnot?.locked || 0,
      };
    }
    return dep.ok;
  }

  return false;
}

async function runCycle() {
  const ts = new Date().toISOString();
  console.log(`\n[${ts}] Kestrel MM Keeper cycle (${CFG.chainId} | minLevels=${MIN_LEVELS}${DRY_RUN ? " | DRY-RUN" : ""})`);

  const markets = JSON.parse(await qeval(DEX_PKG, "GetMarketsJSON()"));
  const userState = JSON.parse(await qeval(DEX_PKG, `GetUserStateJSON(${JSON.stringify(CFG.mmAddr)})`));
  const vault = userState.balances || {};

  console.log(
    `  Vault (${CFG.mmAddr.slice(0, 10)}...): GNOT=${((vault.ugnot?.available || 0) / 1e6).toFixed(2)} | kUSD=${((vault.kUSD?.available || 0) / 1e6).toFixed(2)} | kBTC=${((vault.kBTC?.available || 0) / 1e6).toFixed(4)}`
  );

  for (const m of markets) {
    const profile = MARKET_PROFILES[m.id];
    if (!profile) continue;

    const ob = JSON.parse(await qeval(DEX_PKG, `GetOrderbookJSON(${JSON.stringify(m.id)}, 12)`));
    const bids = ob.bids || [];
    const asks = ob.asks || [];
    const bestBid = bids[0]?.price || 0;
    const bestAsk = asks[0]?.price || 0;
    const refPrice =
      bestBid > 0 && bestAsk > 0
        ? Math.round((bestBid + bestAsk) / 2)
        : bestBid > 0
          ? bestBid
          : bestAsk > 0
            ? bestAsk
            : m.lastPrice || m.twap;

    console.log(
      `  Market ${m.id}: bids=${bids.length} (best=${(bestBid / 1e6).toFixed(4)}) | asks=${asks.length} (best=${(bestAsk / 1e6).toFixed(4)}) | ref=${(refPrice / 1e6).toFixed(4)}`
    );

    const needAsks = asks.length < MIN_LEVELS;
    const needBids = bids.length < MIN_LEVELS;
    if (!needAsks && !needBids) {
      console.log(`  -> ${m.id} healthy, no action needed.`);
      continue;
    }

    const tick = m.tickSize || 1000;
    const existingAskPrices = new Set(asks.map((l) => l.price));
    const existingBidPrices = new Set(bids.map((l) => l.price));

    let lowestPlacedAsk = bestAsk;

    if (needAsks) {
      const anchor = bestAsk > 0 ? bestAsk : bestBid > 0 ? bestBid : refPrice;
      const askPrices = [];
      for (const bps of profile.offsetsBps) {
        let p = alignTick(Math.round((anchor * (10_000 + bps)) / 10_000), tick, true);
        if (bestBid > 0 && p <= bestBid) p = alignTick(bestBid + tick, tick, true);
        if (!existingAskPrices.has(p) && !askPrices.includes(p)) {
          askPrices.push(p);
        }
      }
      const toPlace = askPrices.slice(0, Math.max(1, MIN_LEVELS + 1 - asks.length));
      if (toPlace.length > 0) {
        const neededBase = toPlace.length * profile.qtyPerLevel;
        const okBal = await ensureVaultBalance(vault, m.baseAsset, neededBase);
        if (okBal) {
          console.log(`  -> Placing ${toPlace.length} post-only ASK levels on ${m.id}...`);
          for (const p of toPlace) {
            const r = broadcastCall(DEX_PKG, "PlaceLimitOrder", [
              m.id,
              String(SIDE_ASK),
              String(p),
              String(profile.qtyPerLevel),
              String(TIF_POST_ONLY),
            ]);
            if (r.ok && !DRY_RUN) {
              if (vault[m.baseAsset]) {
                vault[m.baseAsset].available = Math.max(0, vault[m.baseAsset].available - profile.qtyPerLevel);
              }
              if (lowestPlacedAsk === 0 || p < lowestPlacedAsk) lowestPlacedAsk = p;
            }
          }
        }
      }
    }

    if (needBids) {
      const bidQty = profile.bidQtyPerLevel || profile.qtyPerLevel;
      const anchor = bestBid > 0 ? bestBid : lowestPlacedAsk > 0 ? lowestPlacedAsk : refPrice;
      const bidPrices = [];
      for (const bps of profile.offsetsBps) {
        let p = alignTick(Math.round((anchor * (10_000 - bps)) / 10_000), tick, false);
        if (lowestPlacedAsk > 0 && p >= lowestPlacedAsk) p = alignTick(lowestPlacedAsk - tick, tick, false);
        if (p > 0 && !existingBidPrices.has(p) && !bidPrices.includes(p)) {
          bidPrices.push(p);
        }
      }
      const toPlace = bidPrices.slice(0, Math.max(1, MIN_LEVELS + 1 - bids.length));
      if (toPlace.length > 0) {
        const neededQuote = toPlace.reduce((sum, p) => sum + Math.ceil((p * bidQty) / 1e6), 0);
        const okBal = await ensureVaultBalance(vault, m.quoteAsset, neededQuote);
        if (okBal) {
          console.log(`  -> Placing ${toPlace.length} post-only BID levels on ${m.id}...`);
          for (const p of toPlace) {
            const r = broadcastCall(DEX_PKG, "PlaceLimitOrder", [
              m.id,
              String(SIDE_BID),
              String(p),
              String(bidQty),
              String(TIF_POST_ONLY),
            ]);
            if (r.ok && !DRY_RUN && vault[m.quoteAsset]) {
              const cost = Math.ceil((p * bidQty) / 1e6);
              vault[m.quoteAsset].available = Math.max(0, vault[m.quoteAsset].available - cost);
            }
          }
        }
      }
    }
  }
}

async function main() {
  do {
    try {
      await runCycle();
    } catch (err) {
      console.error(`[MM Keeper Error] ${err.message}`);
    }
    if (ONCE) break;
    await new Promise((r) => setTimeout(r, INTERVAL_SEC * 1000));
  } while (true);
}

main();
