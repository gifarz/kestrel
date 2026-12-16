#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import path from "node:path";

const DEPLOYER = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4";
const KEY_NAME = "kestrel_deployer";
const KEY_PASS = "kestrel-testnet\n";
const KEY_HOME = path.resolve(process.cwd(), ".gnokeys");
const GNOKEY_BIN =
  process.env.GNOKEY_BIN || "C:\\Users\\gifar\\go\\bin\\gnokey.exe";

const NETWORKS = {
  mainnet: {
    label: "Gno.land Mainnet (gnoland-1)",
    chainId: "gnoland-1",
    rpcUrl: "https://rpc.gno.land",
    dexPkg: `gno.land/r/${DEPLOYER}/kestrel/v1/dex`,
    btcQty: 50_000,
    gnotQty: 3_000_000,
    gasFee: "200000ugnot",
  },
  testnet: {
    label: "Gno.land Onyx Testnet (onyx-1)",
    chainId: "onyx-1",
    rpcUrl: "https://rpc.onyx.testnets.gno.land",
    dexPkg: `gno.land/r/${DEPLOYER}/kestrel/dex`,
    btcQty: 20_000,
    gnotQty: 3_000_000,
    gasFee: "60000ugnot",
    singleGasFee: "22000ugnot",
    singleGasWanted: "20000000",
  },
};

function parseArgs(argv) {
  let network = "mainnet";
  let onlyMarket = "";
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--network" && argv[i + 1]) {
      network = argv[++i].toLowerCase();
    } else if (argv[i] === "--market" && argv[i + 1]) {
      onlyMarket = argv[++i];
    }
  }
  if (!NETWORKS[network]) {
    throw new Error(`Unknown network "${network}". Use --network mainnet or testnet.`);
  }
  return { network, onlyMarket };
}

function qeval(net, expr) {
  const out = execFileSync(
    GNOKEY_BIN,
    [
      "query",
      "vm/qeval",
      "-remote",
      net.rpcUrl,
      "-data",
      `${net.dexPkg}.${expr}`,
    ],
    { encoding: "utf8", maxBuffer: 1024 * 1024 * 8 }
  );
  const m = out.match(/data:\s*\("([\s\S]*)"\s+string\)/);
  if (!m) {
    throw new Error(`Unexpected qeval output for ${expr}:\n${out}`);
  }
  return JSON.parse(m[1].replace(/\\"/g, '"').replace(/\\\\/g, "\\"));
}

function queryCoins(net, addr) {
  try {
    const out = execFileSync(
      GNOKEY_BIN,
      ["query", `bank/balances/${addr}`, "-remote", net.rpcUrl],
      { encoding: "utf8" }
    );
    const m = out.match(/data:\s*"([^"]*)"/);
    return m ? m[1] : "(empty)";
  } catch (err) {
    return `(balance query error: ${err.message})`;
  }
}

function callDex(net, func, args = [], opts = {}) {
  const {
    gasFee = net.gasFee || "200000ugnot",
    gasWanted = "50000000",
    maxDeposit = "8000000ugnot",
    retries = 3,
  } = opts;
  const cmdArgs = [
    "maketx",
    "call",
    "-home",
    KEY_HOME,
    "-pkgpath",
    net.dexPkg,
    "-func",
    func,
    "-gas-fee",
    gasFee,
    "-gas-wanted",
    gasWanted,
    "-max-deposit",
    maxDeposit,
    "-broadcast",
    "-chainid",
    net.chainId,
    "-remote",
    net.rpcUrl,
    "-insecure-password-stdin",
  ];
  for (const a of args) cmdArgs.push("-args", String(a));
  cmdArgs.push(KEY_NAME);

  let lastErr;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const out = execFileSync(GNOKEY_BIN, cmdArgs, {
        input: KEY_PASS,
        encoding: "utf8",
        maxBuffer: 1024 * 1024 * 8,
      });
      const hashMatch = out.match(/hash:\s*([A-Fa-f0-9]+)/i);
      const heightMatch = out.match(/height:\s*(\d+)/i);
      return {
        hash: hashMatch ? hashMatch[1] : "",
        height: heightMatch ? Number(heightMatch[1]) : 0,
        raw: out,
      };
    } catch (err) {
      lastErr = err;
      const msg =
        err?.stderr?.toString() || err?.stdout?.toString() || err.message || "";
      const isTransient =
        /request timeout|context deadline exceeded|ECONNRESET|ETIMEDOUT|EOF|Bad Gateway|Service Unavailable/i.test(
          msg
        );
      if (!isTransient || attempt === retries) {
        throw err;
      }
      console.warn(
        `    Transient RPC error on ${func} (attempt ${attempt}/${retries}), retrying...`
      );
    }
  }
  throw lastErr;
}

async function fetchCoinGeckoSpot() {
  const url =
    "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,gno-land&vs_currencies=usd";
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`CoinGecko HTTP ${res.status}`);
  }
  const data = await res.json();
  const btcUsd = data?.bitcoin?.usd;
  const gnotUsd = data?.["gno-land"]?.usd;
  if (typeof btcUsd !== "number" || typeof gnotUsd !== "number") {
    throw new Error(`Invalid CoinGecko response: ${JSON.stringify(data)}`);
  }
  return { btcUsd, gnotUsd };
}

function roundToTick(scaledPrice, tickSize) {
  return Math.max(tickSize, Math.round(scaledPrice / tickSize) * tickSize);
}

function fmtUsd(scaled) {
  return `$${(scaled / 1e6).toFixed(scaled >= 100_000_000 ? 2 : 4)}`;
}

function summarizeMarket(m) {
  return {
    id: m.id,
    bestBid: fmtUsd(m.bestBid || 0),
    bestAsk: fmtUsd(m.bestAsk || 0),
    midPrice: fmtUsd(m.midPrice || 0),
    lastPrice: fmtUsd(m.lastPrice || 0),
    twap: fmtUsd(m.twap || 0),
    openOrders: m.openOrders ?? 0,
  };
}

function buildTargetGrid(marketId, spot, net) {
  if (marketId === "GNOT-kUSD") {
    const tick = 1_000;
    const mid = roundToTick(Math.round(spot.gnotUsd * 1e6), tick);
    const lower = Math.max(tick, mid - 3 * tick);
    const upper = Math.max(lower + 5 * tick, mid + 3 * tick);
    return { lower, upper, levels: 6, qty: net.gnotQty, tick };
  }
  if (marketId === "kBTC-kUSD") {
    const tick = 1_000_000;
    const mid = roundToTick(Math.round(spot.btcUsd * 1e6), tick);
    const lower = roundToTick(Math.round(mid * 0.975), tick);
    const upper = roundToTick(Math.round(mid * 1.025), tick);
    return { lower, upper, levels: 6, qty: net.btcQty, tick };
  }
  return null;
}

function buildFallbackGrid(market, net) {
  if (market.id === "GNOT-kUSD") {
    const anchor = market.twap || market.midPrice || 2_000_000;
    const tick = market.tickSize || 1_000;
    const lower = roundToTick(Math.round(anchor * 0.96), tick);
    const upper = roundToTick(Math.round(anchor * 1.04), tick);
    return { lower, upper, levels: 6, qty: net.gnotQty };
  }
  const anchor = market.twap || market.midPrice || 46_000_000_000;
  const tick = market.tickSize || 1_000_000;
  const lower = roundToTick(Math.round(anchor * 0.975), tick);
  const upper = roundToTick(Math.round(anchor * 1.025), tick);
  return { lower, upper, levels: 6, qty: net.btcQty };
}

function buildSplitLevels(grid, spotMid) {
  const halfLevels = Math.floor(grid.levels / 2);
  const bids = [];
  const asks = [];
  const lowSpan = Math.max(grid.tick, spotMid - grid.lower);
  const highSpan = Math.max(grid.tick, grid.upper - spotMid);
  for (let i = 0; i < halfLevels; i++) {
    const bidPrice = roundToTick(
      grid.lower + Math.round((lowSpan * i) / Math.max(1, halfLevels)),
      grid.tick
    );
    const askPrice = roundToTick(
      spotMid + Math.round((highSpan * (i + 1)) / Math.max(1, halfLevels)),
      grid.tick
    );
    if (!bids.includes(bidPrice)) bids.push(bidPrice);
    if (askPrice > spotMid && !asks.includes(askPrice)) asks.push(askPrice);
  }
  return { bids, asks };
}

function placeExplicitTwoSided(net, marketId, grid, spotMid, opts = {}) {
  const { bidsOnly = false, asksOnly = false } = opts;
  const { bids, asks } = buildSplitLevels(grid, spotMid);
  console.log(
    `  Placing explicit 2-sided quotes on ${marketId} (${asksOnly ? 0 : bids.length} bids <= ${fmtUsd(spotMid)}, ${bidsOnly ? 0 : asks.length} asks > ${fmtUsd(spotMid)})...`
  );
  if (!asksOnly) {
    for (const p of bids) {
      const tx = callDex(net, "PlaceLimitOrder", [marketId, 0, p, grid.qty, 3], {
        gasFee: net.singleGasFee || net.gasFee,
        gasWanted: net.singleGasWanted || "20000000",
        maxDeposit: "4000000ugnot",
      });
      console.log(`    Bid @ ${fmtUsd(p)} (height #${tx.height})`);
    }
  }
  if (!bidsOnly) {
    for (const p of asks) {
      const tx = callDex(net, "PlaceLimitOrder", [marketId, 1, p, grid.qty, 3], {
        gasFee: net.singleGasFee || net.gasFee,
        gasWanted: net.singleGasWanted || "20000000",
        maxDeposit: "4000000ugnot",
      });
      console.log(`    Ask @ ${fmtUsd(p)} (height #${tx.height})`);
    }
  }
}

async function main() {
  const { network, onlyMarket } = parseArgs(process.argv.slice(2));
  const net = NETWORKS[network];

  console.log(`=== Kestrel Spot Sync: ${net.label} ===`);
  console.log(`RPC: ${net.rpcUrl}`);
  console.log(`DEX: ${net.dexPkg}`);
  console.log(`Native balance (before): ${queryCoins(net, DEPLOYER)}`);

  const spot = await fetchCoinGeckoSpot();
  console.log(
    `CoinGecko Spot -> GNOT: $${spot.gnotUsd.toFixed(6)}, BTC: $${spot.btcUsd.toLocaleString("en-US")}`
  );

  const beforeMarkets = qeval(net, "GetMarketsJSON()");
  const userState = qeval(net, `GetUserStateJSON("${DEPLOYER}")`);
  console.log("\nMarkets (before):");
  for (const m of beforeMarkets) {
    console.log(" ", JSON.stringify(summarizeMarket(m)));
  }

  const targetIds = onlyMarket ? [onlyMarket] : ["GNOT-kUSD", "kBTC-kUSD"];
  for (const marketId of targetIds) {
    const market = beforeMarkets.find((m) => m.id === marketId);
    if (!market) {
      console.log(`\nSkipping ${marketId}: not bootstrapped on ${network}.`);
      continue;
    }

    const grid = buildTargetGrid(marketId, spot, net);
    if (!grid) {
      console.log(`\nSkipping ${marketId}: no spot feed mapping.`);
      continue;
    }

    const targetMid = Math.round((grid.lower + grid.upper) / 2);
    const twap = market.twap || 0;
    const twapDeviation = twap > 0 ? Math.abs(targetMid - twap) / twap : 0;

    console.log(
      `\n[${marketId}] Target 6-level grid: ${fmtUsd(grid.lower)} - ${fmtUsd(grid.upper)} (qty=${grid.qty})`
    );
    if (twap > 0 && twapDeviation > 0.24) {
      console.log(
        `  Note: target mid ${fmtUsd(targetMid)} deviates ${(twapDeviation * 100).toFixed(1)}% from on-chain TWAP ${fmtUsd(twap)} (VolGuard ±25% circuit breaker may block).`
      );
    }

    const openForMarket = (userState.openOrders || []).filter(
      (o) => o.marketId === marketId
    );

    const hasBidsOnlyNearSpot =
      market.bestAsk === 0 &&
      market.bestBid > 0 &&
      openForMarket.length >= 4 &&
      openForMarket.some((o) => o.side === 0 && o.price < targetMid) &&
      openForMarket.every(
        (o) => o.price >= grid.lower * 0.95 && o.price <= grid.upper * 1.05
      );

    if (hasBidsOnlyNearSpot) {
      const upperBids = openForMarket.filter((o) => o.price >= targetMid);
      console.log(
        `  Book already has lower spot bids; cancelling ${upperBids.length} upper bid(s) >= ${fmtUsd(targetMid)} and placing asks...`
      );
      for (const o of upperBids) {
        const tx = callDex(net, "CancelOrder", [marketId, o.id], {
          gasFee: net.singleGasFee || net.gasFee,
          gasWanted: net.singleGasWanted || "20000000",
          maxDeposit: "2000000ugnot",
        });
        console.log(`    Cancelled #${o.id} (height #${tx.height})`);
      }
      placeExplicitTwoSided(net, marketId, grid, targetMid, { asksOnly: true });
      continue;
    }

    console.log(`  Cancelling ${openForMarket.length} open deployer order(s)...`);
    for (const o of openForMarket) {
      try {
        const tx = callDex(net, "CancelOrder", [marketId, o.id], {
          gasWanted: "20000000",
          maxDeposit: "2000000ugnot",
        });
        console.log(`    Cancelled #${o.id} (height #${tx.height})`);
      } catch (err) {
        const msg =
          err?.stderr?.toString() || err?.stdout?.toString() || err.message;
        console.warn(`    Cancel #${o.id} skipped/failed: ${msg.trim()}`);
      }
    }

    try {
      const tx = callDex(
        net,
        "PlaceGridOrders",
        [marketId, grid.lower, grid.upper, grid.levels, grid.qty],
        {
          gasWanted: "55000000",
          maxDeposit: "8000000ugnot",
        }
      );
      console.log(
        `  Placed live spot grid on ${marketId} (height #${tx.height}, tx ${tx.hash})`
      );
      const checkMarkets = qeval(net, "GetMarketsJSON()");
      const updated = checkMarkets.find((m) => m.id === marketId);
      if (updated && (updated.bestBid === 0 || updated.bestAsk === 0)) {
        console.log(
          `  ${marketId} ended up one-sided (bestBid=${fmtUsd(updated.bestBid || 0)}, bestAsk=${fmtUsd(updated.bestAsk || 0)}); rebalancing to explicit 2-sided quotes around ${fmtUsd(targetMid)}...`
        );
        const curState = qeval(net, `GetUserStateJSON("${DEPLOYER}")`);
        const curOpen = (curState.openOrders || []).filter(
          (o) => o.marketId === marketId
        );
        for (const o of curOpen) {
          try {
            const ctx = callDex(net, "CancelOrder", [marketId, o.id], {
              gasWanted: "20000000",
              maxDeposit: "2000000ugnot",
            });
            console.log(`    Cancelled 1-sided #${o.id} (height #${ctx.height})`);
          } catch (cerr) {
            console.warn(`    Cancel #${o.id} skipped: ${cerr.message}`);
          }
        }
        placeExplicitTwoSided(net, marketId, grid, targetMid);
      }
    } catch (err) {
      const msg = err?.stderr?.toString() || err?.stdout?.toString() || err.message;
      console.warn(`  PlaceGridOrders rejected on ${marketId}: ${msg.trim()}`);
      if (openForMarket.length > 0) {
        const fb = buildFallbackGrid(market, net);
        console.log(
          `  Restoring fallback grid near on-chain TWAP: ${fmtUsd(fb.lower)} - ${fmtUsd(fb.upper)}...`
        );
        const tx = callDex(
          net,
          "PlaceGridOrders",
          [marketId, fb.lower, fb.upper, fb.levels, fb.qty],
          {
            gasWanted: "55000000",
            maxDeposit: "8000000ugnot",
          }
        );
        console.log(`  Restored fallback grid on ${marketId} (height #${tx.height})`);
      }
    }
  }

  const afterMarkets = qeval(net, "GetMarketsJSON()");
  console.log("\nMarkets (after):");
  for (const m of afterMarkets) {
    console.log(" ", JSON.stringify(summarizeMarket(m)));
  }
  console.log(`Native balance (after): ${queryCoins(net, DEPLOYER)}`);
}

main().catch((err) => {
  console.error("FATAL:", err?.stderr?.toString() || err.message);
  process.exit(1);
});
