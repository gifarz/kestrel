import { ONYX_FAUCET_URL } from "./gnoClient";
import { PRICE_SCALE, assetLabel } from "./types";

export interface GridRequirementEstimate {
  bidLevels: number;
  askLevels: number;
  totalOrders: number;
  reqQuote: number;
  reqBase: number;
  estStorageUgnot: number;
}

/**
 * Mirrors dex.PlaceGridOrders level placement so the UI shows exact
 * Bid/Ask inventory and Gno storage deposit requirements before signing.
 */
export function estimateGridRequirements(
  lowerScaled: number,
  upperScaled: number,
  levels: number,
  qtyScaled: number,
  midScaled: number,
  tickSize: number
): GridRequirementEstimate {
  const safeLevels = Math.min(20, Math.max(2, Math.floor(levels) || 2));
  const tick = Math.max(1, tickSize || 1_000);
  if (lowerScaled <= 0 || upperScaled <= lowerScaled || qtyScaled <= 0) {
    return {
      bidLevels: 0,
      askLevels: 0,
      totalOrders: 0,
      reqQuote: 0,
      reqBase: 0,
      estStorageUgnot: 0,
    };
  }

  const effectiveMid = midScaled > 0 ? midScaled : Math.floor((lowerScaled + upperScaled) / 2);
  let step = Math.floor((upperScaled - lowerScaled) / (safeLevels - 1));
  if (step < tick) step = tick;

  let bidLevels = 0;
  let askLevels = 0;
  let reqQuote = 0;
  let reqBase = 0;

  for (let i = 0; i < safeLevels; i++) {
    const rawPrice = lowerScaled + i * step;
    const price = Math.floor(rawPrice / tick) * tick;
    if (price <= 0) continue;

    if (price < effectiveMid) {
      bidLevels += 1;
      reqQuote += Math.ceil((price * qtyScaled) / PRICE_SCALE);
    } else if (price > effectiveMid) {
      askLevels += 1;
      reqBase += qtyScaled;
    }
  }

  const totalOrders = bidLevels + askLevels;
  // Each resting order in the AVL orderbook uses ~7.2 KB (~0.72 GNOT storage deposit)
  const estStorageUgnot = totalOrders * 750_000;

  return {
    bidLevels,
    askLevels,
    totalOrders,
    reqQuote,
    reqBase,
    estStorageUgnot,
  };
}

/**
 * Translates raw GnoVM / Adena simulation errors into clear, actionable guidance.
 */
export function formatChainError(rawMsg: string, chainId = "gnoland-1"): string {
  const lower = rawMsg.toLowerCase();

  const availMatch = rawMsg.match(/insufficient available\s+([a-z0-9]+)\s+balance/i);
  if (availMatch) {
    const sym = assetLabel(availMatch[1]);
    return `Insufficient free ${sym} in Kestrel Escrow Vault. Click Deposit (or cancel resting orders to unlock balance) before placing this order.`;
  }

  if (lower.includes("not enough deposit to cover the storage usage")) {
    if (chainId === "gnoland-1") {
      return "Not enough native GNOT in your Adena wallet for Gno storage deposit (deposits are refunded when orders fill or cancel). Fund your wallet with GNOT or lower Grid levels.";
    }
    return `Not enough native GNOT in your Adena wallet for Gno storage deposit (deposits are refunded when orders fill or cancel). Claim free testnet GNOT at ${ONYX_FAUCET_URL} or lower Grid levels.`;
  }

  if (lower.includes("circuit breaker")) {
    return "Order price is outside VolGuard's ±25% circuit breaker band around TWAP.";
  }

  if (lower.includes("post-only") || lower.includes("would cross")) {
    return "Post-Only (ALO) order rejected because it would immediately match the book. Adjust price or switch Time-in-Force to GTC.";
  }

  if (lower.includes("invalidpubkeyerror")) {
    if (chainId === "gnoland-1") {
      return "Unfunded gnoland-1 address (0 GNOT). Fund your Adena wallet with native GNOT on gnoland-1 first, or switch to Sandbox Mode.";
    }
    return `Unfunded onyx-1 address (0 GNOT). Claim free testnet GNOT at ${ONYX_FAUCET_URL} first, or switch to Sandbox Mode.`;
  }

  return rawMsg;
}
