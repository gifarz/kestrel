import {
  PRICE_SCALE,
  type BookLevel,
  type MarketInfo,
  type OpenOrder,
  type OrderSide,
  type OrderTIF,
  type OrderbookData,
  type TradeFill,
  type UserState,
  type VolHookRegime,
} from "./types";

interface SimOrder extends OpenOrder {
  trader: string;
}

interface SimMarket {
  id: string;
  baseAsset: string;
  quoteAsset: string;
  tickSize: number;
  minQty: number;
  orders: SimOrder[];
  trades: TradeFill[];
  lastPrice: number;
  twap: number;
  volumeBase: number;
  volumeQuote: number;
  volState: VolHookRegime;
}

const DEMO_TRADER = "g1kestrel0demo0trader0onyx0testnet0000001";
const MM_BOT = "g1volguard0marketmaker0realm0onyx0000009";

function calcQuote(price: number, qty: number): number {
  return Math.floor((price * qty) / PRICE_SCALE);
}

function calcQuoteCeil(price: number, qty: number): number {
  return Math.ceil((price * qty) / PRICE_SCALE);
}

/**
 * Faithful in-browser mirror of Kestrel's Gno CLOB + VolGuard Hook so judges and users
 * can test every order type, grid MM, STP, and dynamic volatility fee instantaneously.
 */
export class KestrelSimEngine {
  private markets: Record<string, SimMarket> = {};
  private balances: Record<string, { available: number; locked: number }> = {
    ugnot: { available: 250_000_000, locked: 0 }, // 250 GNOT
    kUSD: { available: 25_000_000_000, locked: 0 }, // 25,000 kUSD
    kBTC: { available: 2_500_000, locked: 0 }, // 2.5 kBTC
  };
  private nextOrderId = 100;
  private nextTradeId = 1;
  private blockHeight = 148_200;

  constructor() {
    this.seedMarket("GNOT-kUSD", "ugnot", "kUSD", 1_000, 100_000, 2_000_000, 12_000, 18_000_000);
    this.seedMarket("kBTC-kUSD", "kBTC", "kUSD", 1_000_000, 1_000, 46_000_000_000, 65_000_000, 80_000);
    this.seedMarket("GNOT-kBTC", "ugnot", "kBTC", 1, 1_000_000, 43, 1, 12_000_000);
  }

  get traderAddress(): string {
    return DEMO_TRADER;
  }

  private seedMarket(
    id: string,
    baseAsset: string,
    quoteAsset: string,
    tickSize: number,
    minQty: number,
    mid: number,
    step: number,
    baseUnit: number
  ) {
    const orders: SimOrder[] = [];
    for (let i = 1; i <= 8; i++) {
      const bidPx = mid - i * step;
      const askPx = mid + i * step;
      const qty = Math.round(baseUnit * (0.8 + i * 0.35));
      orders.push({
        marketId: id,
        id: this.nextOrderId++,
        trader: MM_BOT,
        side: 0,
        price: bidPx,
        origQty: qty,
        remaining: qty,
        lockedQuote: calcQuoteCeil(bidPx, qty),
        height: this.blockHeight - (10 - i),
      });
      orders.push({
        marketId: id,
        id: this.nextOrderId++,
        trader: MM_BOT,
        side: 1,
        price: askPx,
        origQty: qty,
        remaining: qty,
        lockedQuote: 0,
        height: this.blockHeight - (10 - i),
      });
    }

    const trades: TradeFill[] = [];
    let px = mid - step;
    for (let i = 0; i < 6; i++) {
      px = mid + ((i % 3) - 1) * Math.round(step / 2);
      const qty = Math.round(baseUnit * (0.4 + (i % 3) * 0.25));
      trades.unshift({
        tradeId: this.nextTradeId++,
        price: px,
        baseQty: qty,
        quoteQty: calcQuote(px, qty),
        takerSide: (i % 2) as OrderSide,
        maker: MM_BOT,
        taker: DEMO_TRADER,
        height: this.blockHeight - (6 - i),
      });
    }

    this.markets[id] = {
      id,
      baseAsset,
      quoteAsset,
      tickSize,
      minQty,
      orders,
      trades,
      lastPrice: mid,
      twap: mid,
      volumeBase: trades.reduce((s, t) => s + t.baseQty, 0),
      volumeQuote: trades.reduce((s, t) => s + t.quoteQty, 0),
      volState: {
        marketId: id,
        regime: "CALM",
        ewmaVolBps: 18,
        peakVolBps: 32,
        makerFeeBps: -2,
        takerFeeBps: 5,
        circuitBreakerBps: 2500,
        tradesSeen: trades.length,
        ordersChecked: 16,
        ordersBlocked: 0,
      },
    };
  }

  private getFeeTier(volBps: number): { regime: "CALM" | "ACTIVE" | "VOLATILE"; makerFeeBps: number; takerFeeBps: number } {
    if (volBps >= 150) return { regime: "VOLATILE", makerFeeBps: -5, takerFeeBps: 35 };
    if (volBps >= 50) return { regime: "ACTIVE", makerFeeBps: 0, takerFeeBps: 15 };
    return { regime: "CALM", makerFeeBps: -2, takerFeeBps: 5 };
  }

  getMarkets(): MarketInfo[] {
    return Object.values(this.markets).map((m) => {
      const ob = this.getOrderbook(m.id, 1);
      return {
        id: m.id,
        baseAsset: m.baseAsset,
        quoteAsset: m.quoteAsset,
        tickSize: m.tickSize,
        minQty: m.minQty,
        makerFeeBps: m.id === "GNOT-kBTC" ? -2 : m.volState.makerFeeBps,
        takerFeeBps: m.id === "GNOT-kBTC" ? 7 : m.volState.takerFeeBps,
        hookName:
          m.id === "GNOT-kBTC"
            ? "LoyaltyVIP Volume-Tier Fee & Band Guard Hook (v1)"
            : "VolGuard Dynamic-Fee & Circuit-Breaker Hook (v1)",
        bestBid: ob.bestBid,
        bestAsk: ob.bestAsk,
        midPrice: ob.midPrice,
        spreadBps: ob.spreadBps,
        lastPrice: m.lastPrice,
        twap: m.twap,
        volumeBase: m.volumeBase,
        volumeQuote: m.volumeQuote,
        tradeCount: m.trades.length,
        openOrders: m.orders.length,
      };
    });
  }

  getOrderbook(marketId: string, depth = 12): OrderbookData {
    const m = this.markets[marketId];
    const bidMap = new Map<number, BookLevel>();
    const askMap = new Map<number, BookLevel>();
    for (const o of m.orders) {
      const target = o.side === 0 ? bidMap : askMap;
      const cur = target.get(o.price) || { price: o.price, qty: 0, orders: 0 };
      cur.qty += o.remaining;
      cur.orders += 1;
      target.set(o.price, cur);
    }
    const bids = Array.from(bidMap.values())
      .sort((a, b) => b.price - a.price)
      .slice(0, depth);
    const asks = Array.from(askMap.values())
      .sort((a, b) => a.price - b.price)
      .slice(0, depth);
    const bestBid = bids[0]?.price || 0;
    const bestAsk = asks[0]?.price || 0;
    const midPrice = bestBid > 0 && bestAsk > 0 ? Math.floor((bestBid + bestAsk) / 2) : m.lastPrice;
    const spreadBps = bestBid > 0 && bestAsk > bestBid ? Math.floor(((bestAsk - bestBid) * 10_000) / midPrice) : 0;
    return { marketId, bestBid, bestAsk, midPrice, spreadBps, twap: m.twap, bids, asks };
  }

  getTrades(marketId: string, limit = 24): TradeFill[] {
    return this.markets[marketId].trades.slice(0, limit);
  }

  getVolRegime(marketId: string): VolHookRegime {
    return { ...this.markets[marketId].volState };
  }

  getUserState(): UserState {
    const openOrders: OpenOrder[] = [];
    for (const m of Object.values(this.markets)) {
      for (const o of m.orders) {
        if (o.trader === DEMO_TRADER) {
          openOrders.push({ ...o });
        }
      }
    }
    return {
      address: DEMO_TRADER,
      balances: JSON.parse(JSON.stringify(this.balances)),
      openOrders,
    };
  }

  faucet(symbol: "kUSD" | "kBTC" | "ugnot") {
    const drip = symbol === "kUSD" ? 10_000_000_000 : symbol === "kBTC" ? 1_000_000 : 100_000_000;
    this.balances[symbol].available += drip;
  }

  deposit(asset: string, amount: number) {
    if (amount <= 0) throw new Error("Amount must be positive");
    this.balances[asset].available += amount;
  }

  withdraw(asset: string, amount: number) {
    if (amount <= 0) throw new Error("Amount must be positive");
    if (this.balances[asset].available < amount) throw new Error(`Insufficient available ${asset}`);
    this.balances[asset].available -= amount;
  }

  placeLimit(marketId: string, side: OrderSide, price: number, qty: number, tif: OrderTIF): string {
    const m = this.markets[marketId];
    if (price <= 0 || price % m.tickSize !== 0) {
      throw new Error(`Price must align to tick size (${m.tickSize / PRICE_SCALE})`);
    }
    if (qty < m.minQty) {
      throw new Error(`Quantity below minimum lot size`);
    }

    // VolGuard Hook BeforeOrder check
    m.volState.ordersChecked += 1;
    if (m.lastPrice > 0) {
      const devBps = Math.floor((Math.abs(price - m.lastPrice) * 10_000) / m.lastPrice);
      if (devBps > m.volState.circuitBreakerBps) {
        m.volState.ordersBlocked += 1;
        throw new Error(`VolGuard Hook rejected: price deviates >${m.volState.circuitBreakerBps / 100}% from last price`);
      }
    }

    const ob = this.getOrderbook(marketId, 1);
    if (tif === 3) {
      if ((side === 0 && ob.bestAsk > 0 && price >= ob.bestAsk) || (side === 1 && ob.bestBid > 0 && price <= ob.bestBid)) {
        throw new Error("Post-Only order rejected: would cross spread");
      }
    }

    if (tif === 2) {
      const opposing = m.orders.filter(
        (o) =>
          o.side !== side &&
          o.trader !== DEMO_TRADER &&
          (side === 0 ? o.price <= price : o.price >= price)
      );
      const fillable = opposing.reduce((s, o) => s + o.remaining, 0);
      if (fillable < qty) {
        throw new Error("FOK order rejected: insufficient liquidity for full fill");
      }
    }

    this.blockHeight += 1;
    const feeTier = this.getFeeTier(m.volState.ewmaVolBps);
    const lockQuoteTotal = side === 0 ? Math.ceil(calcQuoteCeil(price, qty) * (1 + feeTier.takerFeeBps / 10_000)) : 0;

    if (side === 0) {
      if (this.balances[m.quoteAsset].available < lockQuoteTotal) {
        throw new Error(`Insufficient available ${m.quoteAsset} in vault`);
      }
      this.balances[m.quoteAsset].available -= lockQuoteTotal;
      this.balances[m.quoteAsset].locked += lockQuoteTotal;
    } else {
      if (this.balances[m.baseAsset].available < qty) {
        throw new Error(`Insufficient available ${m.baseAsset} in vault`);
      }
      this.balances[m.baseAsset].available -= qty;
      this.balances[m.baseAsset].locked += qty;
    }

    let rem = qty;
    let usedQuote = 0;
    let filledBase = 0;

    if (tif !== 3) {
      const opposing = m.orders
        .filter((o) => o.side !== side && (side === 0 ? o.price <= price : o.price >= price))
        .sort((a, b) => (side === 0 ? a.price - b.price || a.id - b.id : b.price - a.price || a.id - b.id));

      for (const makerOrd of opposing) {
        if (rem <= 0) break;
        // Self-Trade Prevention
        if (makerOrd.trader === DEMO_TRADER) {
          this.cancelOrder(marketId, makerOrd.id);
          continue;
        }
        const fillQty = Math.min(rem, makerOrd.remaining);
        const quoteQty = calcQuote(makerOrd.price, fillQty);
        const takerFee = Math.floor((quoteQty * feeTier.takerFeeBps) / 10_000);

        makerOrd.remaining -= fillQty;
        rem -= fillQty;
        filledBase += fillQty;

        if (side === 0) {
          usedQuote += quoteQty + takerFee;
          this.balances[m.quoteAsset].locked -= quoteQty + takerFee;
          this.balances[m.baseAsset].available += fillQty;
        } else {
          this.balances[m.baseAsset].locked -= fillQty;
          this.balances[m.quoteAsset].available += Math.max(0, quoteQty - takerFee);
        }

        // VolGuard AfterTrade update
        const moveBps = m.lastPrice > 0 ? Math.floor((Math.abs(makerOrd.price - m.lastPrice) * 10_000) / m.lastPrice) : 0;
        m.volState.ewmaVolBps = Math.floor((3 * m.volState.ewmaVolBps + moveBps) / 4);
        m.volState.peakVolBps = Math.max(m.volState.peakVolBps, m.volState.ewmaVolBps);
        const nextTier = this.getFeeTier(m.volState.ewmaVolBps);
        m.volState.regime = nextTier.regime;
        m.volState.makerFeeBps = nextTier.makerFeeBps;
        m.volState.takerFeeBps = nextTier.takerFeeBps;
        m.volState.tradesSeen += 1;

        m.lastPrice = makerOrd.price;
        m.twap = Math.floor((m.twap * 7 + makerOrd.price) / 8);
        m.volumeBase += fillQty;
        m.volumeQuote += quoteQty;

        m.trades.unshift({
          tradeId: this.nextTradeId++,
          price: makerOrd.price,
          baseQty: fillQty,
          quoteQty,
          takerSide: side,
          maker: makerOrd.trader,
          taker: DEMO_TRADER,
          height: this.blockHeight,
        });
      }
      m.orders = m.orders.filter((o) => o.remaining > 0);
    }

    const orderId = this.nextOrderId++;
    if (rem > 0 && (tif === 0 || tif === 3)) {
      const restQuote = side === 0 ? calcQuoteCeil(price, rem) : 0;
      m.orders.push({
        marketId,
        id: orderId,
        trader: DEMO_TRADER,
        side,
        price,
        origQty: qty,
        remaining: rem,
        lockedQuote: restQuote,
        height: this.blockHeight,
      });
      if (side === 0) {
        const excess = lockQuoteTotal - usedQuote - restQuote;
        if (excess > 0) {
          this.balances[m.quoteAsset].locked -= excess;
          this.balances[m.quoteAsset].available += excess;
        }
      }
    } else {
      // Refund unused lock for filled or IOC orders
      if (side === 0) {
        const excess = lockQuoteTotal - usedQuote;
        if (excess > 0) {
          this.balances[m.quoteAsset].locked -= excess;
          this.balances[m.quoteAsset].available += excess;
        }
      } else if (rem > 0) {
        this.balances[m.baseAsset].locked -= rem;
        this.balances[m.baseAsset].available += rem;
      }
    }

    return filledBase > 0
      ? `Order #${orderId}: filled ${(filledBase / PRICE_SCALE).toFixed(3)} ${m.baseAsset === "ugnot" ? "GNOT" : m.baseAsset}`
      : `Order #${orderId} resting on book`;
  }

  placeMarket(marketId: string, side: OrderSide, qty: number): string {
    const m = this.markets[marketId];
    const extremePrice = side === 0 ? Math.floor(m.lastPrice * 1.24 / m.tickSize) * m.tickSize : Math.max(m.tickSize, Math.floor(m.lastPrice * 0.76 / m.tickSize) * m.tickSize);
    return this.placeLimit(marketId, side, extremePrice, qty, 1);
  }

  placeGrid(marketId: string, lower: number, upper: number, levels: number, qtyPerLevel: number): string {
    const m = this.markets[marketId];
    const ob = this.getOrderbook(marketId, 1);
    const mid = ob.midPrice || Math.floor((lower + upper) / 2);
    const step = Math.max(m.tickSize, Math.floor((upper - lower) / Math.max(1, levels - 1)));
    let placed = 0;
    for (let i = 0; i < levels; i++) {
      const raw = lower + i * step;
      const aligned = Math.floor(raw / m.tickSize) * m.tickSize;
      if (aligned === mid) continue;
      const side: OrderSide = aligned < mid ? 0 : 1;
      try {
        this.placeLimit(marketId, side, aligned, qtyPerLevel, 3);
        placed += 1;
      } catch {
        // skip crossing or out-of-band level
      }
    }
    return `Single-TX Grid deployed: ${placed} Post-Only orders live on ${marketId}`;
  }

  cancelOrder(marketId: string, orderId: number) {
    const m = this.markets[marketId];
    const idx = m.orders.findIndex((o) => o.id === orderId);
    if (idx === -1) return;
    const ord = m.orders[idx];
    m.orders.splice(idx, 1);
    if (ord.trader === DEMO_TRADER) {
      if (ord.side === 0) {
        this.balances[m.quoteAsset].locked -= ord.lockedQuote;
        this.balances[m.quoteAsset].available += ord.lockedQuote;
      } else {
        this.balances[m.baseAsset].locked -= ord.remaining;
        this.balances[m.baseAsset].available += ord.remaining;
      }
    }
  }

  /**
   * Simulates an external taker order hitting the top of the book so traders can watch
   * their resting Limit / 1-TX Grid orders fill and earn VolGuard maker rebates live.
   */
  simulateExternalFlow(marketId: string): { summary: string; filledUser: boolean } | null {
    const m = this.markets[marketId];
    if (!m || m.orders.length === 0) return null;

    const bids = m.orders.filter((o) => o.side === 0).sort((a, b) => b.price - a.price || a.id - b.id);
    const asks = m.orders.filter((o) => o.side === 1).sort((a, b) => a.price - b.price || a.id - b.id);
    if (bids.length === 0 && asks.length === 0) return null;

    // Prefer side with resting user orders slightly so Sandbox demo feels alive
    const userHasBid = bids.some((o) => o.trader === DEMO_TRADER);
    const userHasAsk = asks.some((o) => o.trader === DEMO_TRADER);
    let takerSide: OrderSide = Math.random() < 0.5 ? 0 : 1;
    if (takerSide === 0 && asks.length === 0) takerSide = 1;
    if (takerSide === 1 && bids.length === 0) takerSide = 0;
    if (userHasAsk && !userHasBid && Math.random() < 0.65) takerSide = 0;
    if (userHasBid && !userHasAsk && Math.random() < 0.65) takerSide = 1;

    const target = takerSide === 0 ? asks[0] : bids[0];
    if (!target) return null;

    const fillQty = Math.max(m.minQty, Math.min(target.remaining, Math.round(target.remaining * (0.35 + Math.random() * 0.55))));
    const quoteQty = calcQuote(target.price, fillQty);
    const makerFee = Math.floor((quoteQty * m.volState.makerFeeBps) / 10_000);
    const rebate = makerFee < 0 ? -makerFee : 0;

    this.blockHeight += 1;
    target.remaining -= fillQty;
    let filledUser = false;

    if (target.trader === DEMO_TRADER) {
      filledUser = true;
      if (target.side === 0) {
        // User was bidding (buying base)
        const quoteUsed = calcQuote(target.price, fillQty);
        target.lockedQuote = Math.max(0, target.lockedQuote - quoteUsed);
        this.balances[m.quoteAsset].locked = Math.max(0, this.balances[m.quoteAsset].locked - quoteUsed);
        this.balances[m.baseAsset].available += fillQty;
        if (rebate > 0) this.balances[m.quoteAsset].available += rebate;
      } else {
        // User was asking (selling base)
        this.balances[m.baseAsset].locked = Math.max(0, this.balances[m.baseAsset].locked - fillQty);
        this.balances[m.quoteAsset].available += quoteQty + rebate;
      }
    }

    if (target.remaining <= 0) {
      const idx = m.orders.findIndex((o) => o.id === target.id);
      if (idx !== -1) {
        if (target.trader === DEMO_TRADER && target.side === 0 && target.lockedQuote > 0) {
          this.balances[m.quoteAsset].locked = Math.max(0, this.balances[m.quoteAsset].locked - target.lockedQuote);
          this.balances[m.quoteAsset].available += target.lockedQuote;
        }
        m.orders.splice(idx, 1);
      }
    }

    // Update EWMA volatility + market stats
    const prevPx = m.lastPrice || target.price;
    const retBps = Math.floor((Math.abs(target.price - prevPx) * 10_000) / Math.max(1, prevPx));
    m.volState.ewmaVolBps = Math.floor((m.volState.ewmaVolBps * 7 + retBps * 3) / 10);
    const tier = this.getFeeTier(m.volState.ewmaVolBps);
    m.volState.regime = tier.regime;
    m.volState.makerFeeBps = tier.makerFeeBps;
    m.volState.takerFeeBps = tier.takerFeeBps;

    m.lastPrice = target.price;
    m.twap = Math.round((m.twap * 15 + target.price) / 16);
    m.volumeBase += fillQty;
    m.volumeQuote += quoteQty;
    m.trades.unshift({
      tradeId: this.nextTradeId++,
      price: target.price,
      baseQty: fillQty,
      quoteQty,
      takerSide,
      maker: target.trader,
      taker: MM_BOT,
      height: this.blockHeight,
    });
    if (m.trades.length > 64) m.trades.pop();

    const baseSym = m.baseAsset === "ugnot" ? "GNOT" : m.baseAsset;
    const dec = marketId === "kBTC-kUSD" ? 2 : 4;
    const summary = filledUser
      ? `Your #${target.id} ${target.side === 0 ? "Buy" : "Sell"} filled ${(fillQty / PRICE_SCALE).toFixed(3)} ${baseSym} @ ${(target.price / PRICE_SCALE).toFixed(dec)}${rebate > 0 ? ` (+${(rebate / PRICE_SCALE).toFixed(4)} kUSD rebate)` : ""}`
      : `Bot ${takerSide === 0 ? "bought" : "sold"} ${(fillQty / PRICE_SCALE).toFixed(2)} ${baseSym} @ ${(target.price / PRICE_SCALE).toFixed(dec)}`;
    return { summary, filledUser };
  }
}
