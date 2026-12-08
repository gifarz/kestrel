#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { getConfig, qeval } from "./gnoRpc.js";

const server = new McpServer({
  name: "kestrel-clob-mcp",
  version: "1.0.0",
});

function dexPath(): string {
  return `gno.land/r/${getConfig().namespace}/dex`;
}

function volhookPath(): string {
  return `gno.land/r/${getConfig().namespace}/volhook`;
}

// 1. List live markets
server.tool(
  "kestrel_get_markets",
  "List all active Kestrel CLOB markets on Gno.land with best bid/ask, spread bps, TWAP oracle, volume, and attached Hook Realm.",
  {},
  async () => {
    const raw = await qeval(dexPath(), "GetMarketsJSON()");
    return { content: [{ type: "text", text: raw }] };
  }
);

// 2. Inspect L2 orderbook + imbalance analytics
server.tool(
  "kestrel_get_orderbook",
  "Fetch L2 orderbook depth for a Kestrel market and compute bid/ask liquidity imbalance.",
  {
    marketId: z.string().default("GNOT-kUSD").describe("Market ID, e.g. GNOT-kUSD or kBTC-kUSD"),
    depth: z.number().int().min(1).max(50).default(12).describe("Number of price levels per side"),
  },
  async ({ marketId, depth }) => {
    const raw = await qeval(dexPath(), `GetOrderbookJSON(${JSON.stringify(marketId)}, ${depth})`);
    try {
      const parsed = JSON.parse(raw) as {
        bids: { price: number; qty: number }[];
        asks: { price: number; qty: number }[];
        midPrice: number;
        spreadBps: number;
      };
      const bidVol = parsed.bids.reduce((acc, l) => acc + l.qty, 0);
      const askVol = parsed.asks.reduce((acc, l) => acc + l.qty, 0);
      const imbalance = bidVol + askVol > 0 ? Number(((bidVol - askVol) / (bidVol + askVol)).toFixed(4)) : 0;
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({ ...parsed, analytics: { bidDepthQty: bidVol, askDepthQty: askVol, orderbookImbalance: imbalance } }, null, 2),
          },
        ],
      };
    } catch {
      return { content: [{ type: "text", text: raw }] };
    }
  }
);

// 3. Recent fills
server.tool(
  "kestrel_get_trades",
  "Fetch recent matched trades for a Kestrel market (newest first).",
  {
    marketId: z.string().default("GNOT-kUSD"),
    limit: z.number().int().min(1).max(128).default(20),
  },
  async ({ marketId, limit }) => {
    const raw = await qeval(dexPath(), `GetTradesJSON(${JSON.stringify(marketId)}, ${limit})`);
    return { content: [{ type: "text", text: raw }] };
  }
);

// 4. Trader vault & open orders
server.tool(
  "kestrel_get_user_state",
  "Inspect a trader's available/locked Kestrel vault balances and open resting orders.",
  {
    address: z.string().describe("Gno bech32 address (g1...)"),
  },
  async ({ address }) => {
    const raw = await qeval(dexPath(), `GetUserStateJSON(${JSON.stringify(address)})`);
    return { content: [{ type: "text", text: raw }] };
  }
);

// 5. VolGuard Hook dynamic fee & volatility regime
server.tool(
  "kestrel_get_volhook_regime",
  "Query the attached VolGuard Hook Realm for EWMA volatility, active dynamic fee tier, and circuit-breaker stats.",
  {
    marketId: z.string().default("GNOT-kUSD"),
  },
  async ({ marketId }) => {
    const raw = await qeval(volhookPath(), `GetRegimeJSON(${JSON.stringify(marketId)})`);
    return { content: [{ type: "text", text: raw }] };
  }
);

// 6. Compute inventory-skewed Avellaneda-Stoikov-inspired grid strategy + ready-to-sign tx
server.tool(
  "kestrel_compute_grid_strategy",
  "Compute an inventory-skewed single-tx market-making grid for Kestrel PlaceGridOrders and generate a ready-to-broadcast gnokey command.",
  {
    marketId: z.string().default("GNOT-kUSD"),
    midPriceScaled: z.number().int().positive().describe("Current mid price scaled by 1e6 (e.g. 2000000 = $2.00)"),
    halfSpreadBps: z.number().int().min(10).max(2000).default(500).describe("Half-width of grid in bps (500 = +/- 5%)"),
    inventorySkewBps: z.number().int().min(-500).max(500).default(0).describe("Positive skew lowers quotes to shed long inventory"),
    levels: z.number().int().min(2).max(20).default(6),
    qtyPerLevelScaled: z.number().int().positive().default(2_000_000),
    keyName: z.string().default("mykey"),
  },
  async ({ marketId, midPriceScaled, halfSpreadBps, inventorySkewBps, levels, qtyPerLevelScaled, keyName }) => {
    const cfg = getConfig();
    const reservationPrice = Math.round(midPriceScaled * (1 - inventorySkewBps / 10_000));
    const lowerPrice = Math.max(1_000, Math.round((reservationPrice * (10_000 - halfSpreadBps)) / 10_000));
    const upperPrice = Math.round((reservationPrice * (10_000 + halfSpreadBps)) / 10_000);

    const gnokeyCmd = [
      `gnokey maketx call`,
      `-pkgpath ${dexPath()}`,
      `-func PlaceGridOrders`,
      `-args ${marketId}`,
      `-args ${lowerPrice}`,
      `-args ${upperPrice}`,
      `-args ${levels}`,
      `-args ${qtyPerLevelScaled}`,
      `-gas-fee 1000000ugnot -gas-wanted 15000000`,
      `-chainid ${cfg.chainId} -remote ${cfg.rpcUrl}`,
      `-broadcast ${keyName}`,
    ].join(" ");

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              strategy: "Kestrel Single-TX Inventory-Skewed Grid",
              marketId,
              reservationPrice,
              lowerPrice,
              upperPrice,
              levels,
              qtyPerLevelScaled,
              gnokeyCommand: gnokeyCmd,
            },
            null,
            2
          ),
        },
      ],
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("kestrel-mcp-server fatal:", err);
  process.exit(1);
});
