export const PRICE_SCALE = 1_000_000;

export type OrderSide = 0 | 1; // 0 = BID (Buy), 1 = ASK (Sell)
export type OrderTIF = 0 | 1 | 2 | 3; // 0=GTC, 1=IOC, 2=FOK, 3=PostOnly
export type ConnectionMode = "sim" | "live";
export type LiveNetwork = "mainnet" | "testnet";

export interface MarketInfo {
  id: string;
  baseAsset: string;
  quoteAsset: string;
  tickSize: number;
  minQty: number;
  makerFeeBps: number;
  takerFeeBps: number;
  hookName: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  lastPrice: number;
  twap: number;
  volumeBase: number;
  volumeQuote: number;
  tradeCount: number;
  openOrders: number;
}

export interface BookLevel {
  price: number;
  qty: number;
  orders: number;
}

export interface OrderbookData {
  marketId: string;
  bestBid: number;
  bestAsk: number;
  midPrice: number;
  spreadBps: number;
  twap: number;
  bids: BookLevel[];
  asks: BookLevel[];
}

export interface TradeFill {
  tradeId: number;
  price: number;
  baseQty: number;
  quoteQty: number;
  takerSide: OrderSide;
  maker: string;
  taker: string;
  height: number;
}

export interface OpenOrder {
  marketId: string;
  id: number;
  side: OrderSide;
  price: number;
  origQty: number;
  remaining: number;
  lockedQuote: number;
  height: number;
}

export interface AssetBalance {
  available: number;
  locked: number;
}

export interface UserState {
  address: string;
  balances: Record<string, AssetBalance>;
  openOrders: OpenOrder[];
}

export interface VolHookRegime {
  marketId: string;
  regime: "CALM" | "ACTIVE" | "VOLATILE";
  ewmaVolBps: number;
  peakVolBps: number;
  makerFeeBps: number;
  takerFeeBps: number;
  circuitBreakerBps: number;
  tradesSeen: number;
  ordersChecked: number;
  ordersBlocked: number;
}

export function fmtScaled(val: number, decimals = 4): string {
  if (!Number.isFinite(val)) return "0";
  return (val / PRICE_SCALE).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function assetLabel(asset: string): string {
  return asset === "ugnot" ? "GNOT" : asset;
}
