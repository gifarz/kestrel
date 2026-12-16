#!/usr/bin/env node
/**
 * Kestrel Mainnet (gnoland-1) v1 Deployment Script
 *
 * Reuses the 6 already-live gnoland-1 packages & realms
 * (tickmath, hook, orderbook, tokens, volhook, loyaltyhook)
 * and deploys v1/dex + v1/hookfactory verified under gno v1.9.0.
 */

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

const NAMESPACE = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4";
const KEY_NAME = "kestrel_deployer";
const KEY_PASS = process.env.KESTREL_KEY_PASS || "kestrel-testnet";
const KEY_HOME = path.join(REPO_ROOT, ".gnokeys");
const GNOKEY_BIN = process.env.KESTREL_GNOKEY_BIN || "C:\\Users\\gifar\\go\\bin\\gnokey.exe";
const CHAIN_ID = "gnoland-1";
const RPC_URL = "https://rpc.gno.land";

const GAS_FEE = "1000000ugnot";
const GAS_WANTED = "60000000";
const MAX_DEPOSIT = "15000000ugnot";

const SRC_ROOT = path.join(REPO_ROOT, "contracts", "gno.land");
const STAGE_ROOT = path.join(REPO_ROOT, ".deploy-stage-mainnet-v1", "gno.land");

const REALMS = [
  { rel: "r/kestrel/dex", pkg: `gno.land/r/${NAMESPACE}/kestrel/v1/dex` },
  { rel: "r/kestrel/hookfactory", pkg: `gno.land/r/${NAMESPACE}/kestrel/v1/hookfactory` },
];

function stageContracts() {
  if (fs.existsSync(STAGE_ROOT)) {
    fs.rmSync(STAGE_ROOT, { recursive: true, force: true });
  }

  for (const item of REALMS) {
    const srcDir = path.join(SRC_ROOT, item.rel);
    const dstDir = path.join(STAGE_ROOT, item.rel);
    fs.mkdirSync(dstDir, { recursive: true });

    for (const file of fs.readdirSync(srcDir)) {
      if (file.endsWith("_test.gno")) continue;
      const fullSrc = path.join(srcDir, file);
      if (!fs.statSync(fullSrc).isFile()) continue;

      if (file === "gnomod.toml") {
        fs.writeFileSync(path.join(dstDir, file), `module = "${item.pkg}"\ngno = "0.9"\n`, "utf8");
        continue;
      }

      let content = fs.readFileSync(fullSrc, "utf8");
      content = content.replaceAll("gno.land/p/kestrel/", `gno.land/p/${NAMESPACE}/kestrel/`);
      content = content.replaceAll("gno.land/r/kestrel/dex", `gno.land/r/${NAMESPACE}/kestrel/v1/dex`);
      content = content.replaceAll("gno.land/r/kestrel/hookfactory", `gno.land/r/${NAMESPACE}/kestrel/v1/hookfactory`);
      content = content.replaceAll("gno.land/r/kestrel/", `gno.land/r/${NAMESPACE}/kestrel/`);
      content = content.replaceAll("/r/kestrel/dex", `/r/${NAMESPACE}/kestrel/v1/dex`);
      fs.writeFileSync(path.join(dstDir, file), content, "utf8");
    }
  }
}

async function queryAccountCoins() {
  const res = await fetch(`${RPC_URL}/abci_query?path=%22auth/accounts/${NAMESPACE}%22`);
  const j = await res.json();
  const b64 = j?.result?.response?.ResponseBase?.Data;
  if (!b64) return "unknown";
  const parsed = JSON.parse(Buffer.from(b64, "base64").toString("utf8"));
  return parsed?.BaseAccount?.coins || "unknown";
}

function deployPkg(item) {
  const dstDir = path.join(STAGE_ROOT, item.rel);
  const args = [
    "maketx",
    "addpkg",
    "-home",
    KEY_HOME,
    "-pkgpath",
    item.pkg,
    "-pkgdir",
    dstDir,
    "-chainid",
    CHAIN_ID,
    "-remote",
    RPC_URL,
    "-gas-fee",
    GAS_FEE,
    "-gas-wanted",
    GAS_WANTED,
    "-max-deposit",
    MAX_DEPOSIT,
    "-broadcast",
    "-insecure-password-stdin",
    KEY_NAME,
  ];

  console.log(`\n==> Deploying ${item.pkg} to ${CHAIN_ID}...`);
  const res = spawnSync(GNOKEY_BIN, args, {
    input: `${KEY_PASS}\n`,
    encoding: "utf8",
    timeout: 120_000,
  });

  const combined = `${res.stdout || ""}\n${res.stderr || ""}`.trim();
  console.log(combined);

  if (res.status !== 0 || combined.includes("--= Error =--")) {
    throw new Error(`Failed deploying ${item.pkg}`);
  }
  const height = combined.match(/HEIGHT:\s*(\d+)/i)?.[1] || "?";
  const hash = combined.match(/TX HASH:\s*([^\s]+)/i)?.[1] || "";
  return { pkg: item.pkg, height, hash };
}

async function main() {
  console.log(`Initial balance: ${await queryAccountCoins()}`);
  stageContracts();
  console.log(`Staged ${REALMS.length} v1 realms cleanly.`);

  const results = [];
  for (const item of REALMS) {
    results.push(deployPkg(item));
  }

  console.log("\n=== MAINNET V1 DEPLOYMENT SUMMARY ===");
  for (const r of results) {
    console.log(`  ${r.pkg} -> block #${r.height} (hash=${r.hash})`);
  }
  console.log(`Remaining balance: ${await queryAccountCoins()}`);

  const stageParent = path.join(REPO_ROOT, ".deploy-stage-mainnet-v1");
  fs.rmSync(stageParent, { recursive: true, force: true });
}

main().catch((err) => {
  console.error("FATAL:", err.message);
  process.exit(1);
});
