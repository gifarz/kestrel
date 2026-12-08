import type {
  MarketInfo,
  OrderSide,
  OrderTIF,
  OrderbookData,
  TradeFill,
  UserState,
  VolHookRegime,
} from "./types";

export interface LiveConfig {
  rpcUrl: string;
  namespace: string;
  chainId: string;
}

export const LIVE_DEX_ADDRESS = "g12w4ave48n0z6ge00fm64jvdjah5365rznvns2a";
export const LIVE_DEFAULT_VIEW_ADDR = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4";

export const DEFAULT_LIVE_CONFIG: LiveConfig = {
  rpcUrl: "https://rpc.onyx.testnets.gno.land",
  namespace: "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel",
  chainId: "onyx-1",
};

interface AdenaApi {
  AddEstablish: (name: string) => Promise<{ status: string; message?: string }>;
  GetAccount: () => Promise<{ status: string; data?: { address: string; coins: string } }>;
  DoContract: (params: {
    messages: Array<{
      type: "/vm.m_call";
      value: {
        caller: string;
        send: string;
        pkg_path: string;
        func: string;
        args: string[];
      };
    }>;
    gasFee: number;
    gasWanted: number;
    memo?: string;
  }) => Promise<{ status: string; message?: string; data?: { hash?: string } }>;
}

declare global {
  interface Window {
    adena?: AdenaApi;
  }
}

function toHex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return (
    "0x" +
    Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("")
  );
}

export async function qeval(cfg: LiveConfig, pkgPath: string, expr: string): Promise<string> {
  const payload = `${pkgPath}.${expr}`;
  const url = `${cfg.rpcUrl.replace(/\/$/, "")}/abci_query?path=%22vm/qeval%22&data=${toHex(payload)}`;
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`RPC HTTP ${res.status}`);
  }
  const json = await res.json();
  const base = json?.result?.response?.ResponseBase;
  if (base?.Error) {
    throw new Error(`vm/qeval error: ${JSON.stringify(base.Error)}`);
  }
  if (!base?.Data) return "";
  const decoded = atob(base.Data).trim();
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

export class KestrelLiveClient {
  cfg: LiveConfig;
  constructor(cfg: LiveConfig) {
    this.cfg = cfg;
  }

  get dexPkg() {
    return `gno.land/r/${this.cfg.namespace}/dex`;
  }
  get tokensPkg() {
    return `gno.land/r/${this.cfg.namespace}/tokens`;
  }
  get volhookPkg() {
    return `gno.land/r/${this.cfg.namespace}/volhook`;
  }

  async getMarkets(): Promise<MarketInfo[]> {
    const raw = await qeval(this.cfg, this.dexPkg, "GetMarketsJSON()");
    return JSON.parse(raw);
  }

  async getOrderbook(marketId: string, depth = 12): Promise<OrderbookData> {
    const raw = await qeval(this.cfg, this.dexPkg, `GetOrderbookJSON(${JSON.stringify(marketId)}, ${depth})`);
    return JSON.parse(raw);
  }

  async getTrades(marketId: string, limit = 24): Promise<TradeFill[]> {
    const raw = await qeval(this.cfg, this.dexPkg, `GetTradesJSON(${JSON.stringify(marketId)}, ${limit})`);
    return JSON.parse(raw);
  }

  async getUserState(addr: string): Promise<UserState> {
    const raw = await qeval(this.cfg, this.dexPkg, `GetUserStateJSON(${JSON.stringify(addr)})`);
    return JSON.parse(raw);
  }

  async getVolRegime(marketId: string): Promise<VolHookRegime> {
    const raw = await qeval(this.cfg, this.volhookPkg, `GetRegimeJSON(${JSON.stringify(marketId)})`);
    return JSON.parse(raw);
  }

  async connectAdena(): Promise<string> {
    if (!window.adena) {
      throw new Error("Adena wallet extension not detected. Install from adena.app or use Simulation Mode.");
    }
    await window.adena.AddEstablish("Kestrel CLOB DEX");
    const acc = await window.adena.GetAccount();
    if (!acc.data?.address) {
      throw new Error("Could not read address from Adena wallet.");
    }
    return acc.data.address;
  }

  async callContract(caller: string, pkgPath: string, func: string, args: string[], send = "", gasWanted = 15_000_000) {
    if (!window.adena) {
      throw new Error("Adena wallet is required to sign live onyx-1 transactions.");
    }
    const resp = await window.adena.DoContract({
      messages: [
        {
          type: "/vm.m_call",
          value: { caller, send, pkg_path: pkgPath, func, args },
        },
      ],
      gasFee: 1_000_000,
      gasWanted,
      memo: "Kestrel CLOB",
    });
    if (resp.status !== "success") {
      throw new Error(resp.message || "Adena transaction rejected");
    }
    return resp.data?.hash || "submitted";
  }

  faucet(caller: string, symbol: "kUSD" | "kBTC") {
    return this.callContract(caller, this.tokensPkg, "Faucet", [symbol]);
  }

  depositGNOT(caller: string, ugnotAmt: number) {
    return this.callContract(caller, this.dexPkg, "DepositGNOT", [], `${ugnotAmt}ugnot`);
  }

  withdrawGNOT(caller: string, ugnotAmt: number) {
    return this.callContract(caller, this.dexPkg, "WithdrawGNOT", [String(ugnotAmt)]);
  }

  depositToken(caller: string, symbol: string, amount: number) {
    return this.callContract(caller, this.dexPkg, "DepositToken", [symbol, String(amount)]);
  }

  withdrawToken(caller: string, symbol: string, amount: number) {
    return this.callContract(caller, this.dexPkg, "WithdrawToken", [symbol, String(amount)]);
  }

  placeLimit(caller: string, marketId: string, side: OrderSide, price: number, qty: number, tif: OrderTIF) {
    return this.callContract(caller, this.dexPkg, "PlaceLimitOrder", [
      marketId,
      String(side),
      String(price),
      String(qty),
      String(tif),
    ]);
  }

  placeMarket(caller: string, marketId: string, side: OrderSide, qty: number) {
    return this.callContract(caller, this.dexPkg, "PlaceMarketOrder", [marketId, String(side), String(qty)]);
  }

  placeGrid(caller: string, marketId: string, lower: number, upper: number, levels: number, qtyPerLevel: number) {
    return this.callContract(caller, this.dexPkg, "PlaceGridOrders", [
      marketId,
      String(lower),
      String(upper),
      String(levels),
      String(qtyPerLevel),
    ]);
  }

  cancelOrder(caller: string, marketId: string, orderId: number) {
    return this.callContract(caller, this.dexPkg, "CancelOrder", [marketId, String(orderId)]);
  }

  async getRpcStatus(): Promise<{ height: number; latencyMs: number }> {
    const start = performance.now();
    const res = await fetch(`${this.cfg.rpcUrl}/status`);
    if (!res.ok) throw new Error(`RPC status HTTP ${res.status}`);
    const json = await res.json();
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    const height = parseInt(json?.result?.sync_info?.latest_block_height || "0", 10) || 0;
    return { height, latencyMs };
  }

  async getOnChainRender(subpath = ""): Promise<string> {
    const pkgPath = `gno.land/r/${this.cfg.namespace}/dex`;
    const queryData = subpath ? `${pkgPath}:${subpath}` : pkgPath;
    const url = `${this.cfg.rpcUrl}/abci_query?path=%22vm/qrender%22&data=%22${encodeURIComponent(queryData)}%22`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`RPC HTTP ${res.status}`);
    const json = await res.json();
    const b64: string | undefined = json?.result?.response?.ResponseBase?.Data;
    if (!b64) return "";
    return atob(b64);
  }
}
