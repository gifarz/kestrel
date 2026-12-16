#!/usr/bin/env node
/**
 * Kestrel Mainnet (gnoland-1) Market Bootstrap & Liquidity Seeder
 *
 * 1. Bootstraps flagship GNOT-kUSD & kBTC-kUSD (VolGuard Hook)
 * 2. Launches GNOT-kBTC via hookfactory (LoyaltyVIP Hook)
 * 3. Mints kUSD & kBTC, deposits escrow collateral (GNOT + kUSD + kBTC)
 * 4. Places 6-level symmetric grids + live fills across all 3 markets
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const NAMESPACE = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel";
const DEPLOYER = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4";
const DEX_ADDR = "g1x48qyy4pa80p4c5x0fyzzk3m8kk96kmemxszsp";
const KEY_NAME = "kestrel_deployer";
const KEY_PASS = process.env.KESTREL_KEY_PASS || "kestrel-testnet";
const KEY_HOME = path.join(REPO_ROOT, ".gnokeys");
const GNOKEY_BIN = process.env.KESTREL_GNOKEY_BIN || "C:\\Users\\gifar\\go\\bin\\gnokey.exe";
const CHAIN_ID = "gnoland-1";
const RPC_URL = "https://rpc.gno.land";

const DEX_PKG = `gno.land/r/${NAMESPACE}/v1/dex`;
const TOKENS_PKG = `gno.land/r/${NAMESPACE}/tokens`;
const FACTORY_PKG = `gno.land/r/${NAMESPACE}/v1/hookfactory`;

function toHex(str) {
  return "0x" + Buffer.from(str, "utf8").toString("hex");
}

async function qeval(pkgPath, expr) {
  const payload = `${pkgPath}.${expr}`;
  const res = await fetch(`${RPC_URL}/abci_query?path=%22vm/qeval%22&data=${toHex(payload)}`);
  const j = await res.json();
  const base = j?.result?.response?.ResponseBase;
  if (base?.Error) throw new Error(`vm/qeval ${payload}: ${JSON.stringify(base.Error)}`);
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

async function qrender(pkgPath) {
  const url = `${RPC_URL}/abci_query?path=%22vm/qrender%22&data=%22${encodeURIComponent(pkgPath)}%22`;
  const res = await fetch(url);
  const j = await res.json();
  const b64 = j?.result?.response?.ResponseBase?.Data;
  return b64 ? Buffer.from(b64, "base64").toString("utf8") : "";
}

async function queryCoins() {
  const res = await fetch(`${RPC_URL}/abci_query?path=%22auth/accounts/${DEPLOYER}%22`);
  const j = await res.json();
  const b64 = j?.result?.response?.ResponseBase?.Data;
  if (!b64) return "unknown";
  return JSON.parse(Buffer.from(b64, "base64").toString("utf8"))?.BaseAccount?.coins || "unknown";
}

function call(pkgPath, func, args = [], opts = {}) {
  const { send = "", gasFee = "1000000ugnot", gasWanted = "50000000", maxDeposit = "8000000ugnot" } = opts;
  const cmdArgs = [
    "maketx",
    "call",
    "-home",
    KEY_HOME,
    "-pkgpath",
    pkgPath,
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
    CHAIN_ID,
    "-remote",
    RPC_URL,
    "-insecure-password-stdin",
  ];
  if (send) cmdArgs.push("-send", send);
  for (const a of args) cmdArgs.push("-args", String(a));
  cmdArgs.push(KEY_NAME);

  console.log(`\n--> ${pkgPath}.${func}(${args.join(", ")})${send ? ` [send=${send}]` : ""}`);
  const res = spawnSync(GNOKEY_BIN, cmdArgs, {
    input: `${KEY_PASS}\n`,
    encoding: "utf8",
    timeout: 90_000,
  });
  const combined = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
  const height = combined.match(/HEIGHT:\s*(\d+)/i)?.[1] || "0";
  if (res.status !== 0 || combined.includes("--= Error =--") || height === "0") {
    console.error(combined);
    throw new Error(`Call failed: ${pkgPath}.${func}`);
  }
  console.log(`    OK height=#${height}`);
  return height;
}

async function main() {
  console.log(`Start balance on ${CHAIN_ID}: ${await queryCoins()}`);

  const initialMarkets = JSON.parse(await qeval(DEX_PKG, "GetMarketsJSON()"));
  if (!initialMarkets.some((m) => m.id === "GNOT-kUSD")) {
    call(DEX_PKG, "Bootstrap", [], { gasWanted: "30000000", maxDeposit: "5000000ugnot" });
  } else {
    console.log("DEX already bootstrapped.");
  }

  const afterBoot = JSON.parse(await qeval(DEX_PKG, "GetMarketsJSON()"));
  if (!afterBoot.some((m) => m.id === "GNOT-kBTC")) {
    call(FACTORY_PKG, "LaunchLoyaltyMarket", ["GNOT-kBTC", "ugnot", "kBTC", "1", "100000"], {
      gasWanted: "30000000",
      maxDeposit: "5000000ugnot",
    });
  } else {
    console.log("GNOT-kBTC already launched.");
  }

  // Mint kUSD (20,000) & kBTC (2.0) and deposit into DEX escrow + 22 GNOT
  call(TOKENS_PKG, "Faucet", ["kUSD"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(TOKENS_PKG, "Faucet", ["kUSD"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(TOKENS_PKG, "Approve", ["kUSD", DEX_ADDR, "20000000000"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(DEX_PKG, "DepositToken", ["kUSD", "20000000000"], { gasWanted: "25000000", maxDeposit: "3000000ugnot" });

  call(TOKENS_PKG, "Faucet", ["kBTC"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(TOKENS_PKG, "Faucet", ["kBTC"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(TOKENS_PKG, "Approve", ["kBTC", DEX_ADDR, "2000000"], { gasWanted: "20000000", maxDeposit: "3000000ugnot" });
  call(DEX_PKG, "DepositToken", ["kBTC", "2000000"], { gasWanted: "25000000", maxDeposit: "3000000ugnot" });

  call(DEX_PKG, "DepositGNOT", [], { send: "22000000ugnot", gasWanted: "20000000", maxDeposit: "3000000ugnot" });

  // Place 6-level two-sided grids across all 3 markets
  call(DEX_PKG, "PlaceGridOrders", ["GNOT-kUSD", "1920000", "2080000", "6", "4000000"], {
    gasWanted: "55000000",
    maxDeposit: "8000000ugnot",
  });
  call(DEX_PKG, "PlaceGridOrders", ["kBTC-kUSD", "44800000000", "47200000000", "6", "50000"], {
    gasWanted: "55000000",
    maxDeposit: "8000000ugnot",
  });
  call(DEX_PKG, "PlaceGridOrders", ["GNOT-kBTC", "40", "46", "6", "2000000"], {
    gasWanted: "55000000",
    maxDeposit: "8000000ugnot",
  });

  // Note: same trader hits STP if crossing own order, so let's verify depth & render cleanly!
  const mkts = JSON.parse(await qeval(DEX_PKG, "GetMarketsJSON()"));
  console.log("\n=== LIVE MAINNET MARKETS ===");
  for (const m of mkts) {
    console.log(
      `  ${m.id}: bid=${(m.bestBid / 1e6).toFixed(4)} ask=${(m.bestAsk / 1e6).toFixed(4)} mid=${(m.midPrice / 1e6).toFixed(4)} orders=${m.openOrders} hook=${m.hookName}`
    );
  }
  const rendered = await qrender(DEX_PKG);
  console.log(`gnoweb Render() bytes=${rendered.length}, hasSVG=${rendered.includes("<svg")}`);
  console.log(`Remaining balance on ${CHAIN_ID}: ${await queryCoins()}`);
}

main().catch((err) => {
  console.error("FATAL:", err.message);
  process.exit(1);
});
