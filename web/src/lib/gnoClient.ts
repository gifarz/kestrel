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
  explorerBase: string;
  namespace: string;
  dexPathSuffix?: string;
  dexAddress?: string;
  chainId: string;
  chainName: string;
}

export interface WalletBalances {
  ugnot: number;
  kUSD: number;
  kBTC: number;
}

export const LIVE_DEX_ADDRESS = "g12w4ave48n0z6ge00fm64jvdjah5365rznvns2a";
export const MAINNET_DEX_ADDRESS = "g1x48qyy4pa80p4c5x0fyzzk3m8kk96kmemxszsp";
export const LIVE_DEFAULT_VIEW_ADDR = "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4";
export const ONYX_FAUCET_URL = "https://faucet.gno.land";
export const GNO_EXPLORER_URL = "https://gno.land";

export const MAINNET_CONFIG: LiveConfig = {
  rpcUrl: "https://rpc.gno.land",
  explorerBase: "https://gno.land",
  namespace: "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel",
  dexPathSuffix: "v1/dex",
  dexAddress: MAINNET_DEX_ADDRESS,
  chainId: "gnoland-1",
  chainName: "Gno.land Mainnet",
};

export const TESTNET_CONFIG: LiveConfig = {
  rpcUrl: "https://rpc.onyx.testnets.gno.land",
  explorerBase: "https://onyx.testnets.gno.land",
  namespace: "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel",
  dexPathSuffix: "dex",
  dexAddress: LIVE_DEX_ADDRESS,
  chainId: "onyx-1",
  chainName: "Gno.land Onyx Testnet",
};

export const DEFAULT_LIVE_CONFIG: LiveConfig = MAINNET_CONFIG;

export interface AdenaMessage {
  type: "/vm.m_call";
  value: {
    caller: string;
    send: string;
    pkg_path: string;
    func: string;
    args: string[];
    max_deposit?: string;
  };
}

interface AdenaApi {
  AddEstablish: (name: string) => Promise<{ status: string; message?: string; code?: number }>;
  GetAccount: () => Promise<{
    status: string;
    message?: string;
    data?: {
      address: string;
      coins: string;
      chainId?: string;
      status?: string;
      publicKey?: unknown;
    };
  }>;
  SwitchNetwork?: (chainId: string) => Promise<{ status: string; message?: string; code?: number }>;
  AddNetwork?: (params: {
    chainId: string;
    chainName: string;
    rpcUrl: string;
  }) => Promise<{ status: string; message?: string; code?: number }>;
  On?: (eventName: string, callback: (arg: string) => void) => void;
  DoContract: (params: {
    messages: AdenaMessage[];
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

export function parseUgnotBalance(coins?: string): number {
  if (!coins) return 0;
  for (const part of coins.split(",")) {
    const m = part.trim().match(/^(\d+)\s*ugnot$/i);
    if (m) {
      return parseInt(m[1], 10) || 0;
    }
  }
  return 0;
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
    return `gno.land/r/${this.cfg.namespace}/${this.cfg.dexPathSuffix || "dex"}`;
  }
  get dexAddr() {
    return this.cfg.dexAddress || LIVE_DEX_ADDRESS;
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

  async getTokenBalance(symbol: "kUSD" | "kBTC", addr: string): Promise<number> {
    const raw = await qeval(
      this.cfg,
      this.tokensPkg,
      `BalanceOf(${JSON.stringify(symbol)}, address(${JSON.stringify(addr)}))`
    );
    const match = raw.trim().match(/^\((-?\d+)\s+int64\)$/);
    if (match) return parseInt(match[1], 10) || 0;
    const num = parseInt(raw.trim(), 10);
    return Number.isFinite(num) ? num : 0;
  }

  async getNativeUgnotRPC(addr: string): Promise<number> {
    try {
      const url = `${this.cfg.rpcUrl.replace(/\/$/, "")}/abci_query?path=%22auth/accounts/${encodeURIComponent(addr)}%22`;
      const res = await fetch(url);
      if (!res.ok) return 0;
      const json = await res.json();
      const b64: string | undefined = json?.result?.response?.ResponseBase?.Data;
      if (!b64) return 0;
      const decoded = atob(b64);
      const parsed = JSON.parse(decoded);
      const coins: string | undefined = parsed?.BaseAccount?.coins || parsed?.coins;
      return parseUgnotBalance(coins);
    } catch {
      return 0;
    }
  }

  async getWalletBalances(addr: string, ugnotFromAdena?: number): Promise<WalletBalances> {
    const [kUSD, kBTC, rpcUgnot] = await Promise.all([
      this.getTokenBalance("kUSD", addr).catch(() => 0),
      this.getTokenBalance("kBTC", addr).catch(() => 0),
      ugnotFromAdena !== undefined && ugnotFromAdena > 0
        ? Promise.resolve(ugnotFromAdena)
        : this.getNativeUgnotRPC(addr),
    ]);
    return { ugnot: rpcUgnot, kUSD, kBTC };
  }

  async restoreAdenaSession(): Promise<{ address: string; ugnotBalance: number } | null> {
    if (!window.adena) return null;
    try {
      const acc = await window.adena.GetAccount();
      if (acc.status === "success" && acc.data?.address) {
        return {
          address: acc.data.address,
          ugnotBalance: parseUgnotBalance(acc.data.coins),
        };
      }
    } catch {
      // Wallet locked or not established yet
    }
    return null;
  }

  async ensureTargetNetwork(): Promise<void> {
    if (!window.adena?.SwitchNetwork) return;
    try {
      const switched = await window.adena.SwitchNetwork(this.cfg.chainId);
      if (switched.status !== "success" && window.adena.AddNetwork) {
        const added = await window.adena.AddNetwork({
          chainId: this.cfg.chainId,
          chainName: this.cfg.chainName,
          rpcUrl: this.cfg.rpcUrl,
        });
        if (added.status === "success") {
          await window.adena.SwitchNetwork(this.cfg.chainId);
        }
      }
    } catch {
      // Ignore redundant switch/network errors if Adena is already on the target chain
    }
  }

  async connectAdena(): Promise<{ address: string; ugnotBalance: number }> {
    if (!window.adena) {
      throw new Error("Adena wallet extension not detected. Install from adena.app or use Simulation Mode.");
    }
    await window.adena.AddEstablish("Kestrel CLOB DEX");
    await this.ensureTargetNetwork();
    const acc = await window.adena.GetAccount();
    if (!acc.data?.address) {
      throw new Error("Could not read address from Adena wallet.");
    }
    return {
      address: acc.data.address,
      ugnotBalance: parseUgnotBalance(acc.data.coins),
    };
  }

  async callMessages(
    caller: string,
    messages: Array<{ pkgPath: string; func: string; args: string[]; send?: string; maxDeposit?: string }>,
    gasWanted = 15_000_000
  ): Promise<string> {
    if (!window.adena) {
      throw new Error(`Adena wallet is required to sign live ${this.cfg.chainId} transactions.`);
    }
    await this.ensureTargetNetwork();
    let acc = await window.adena.GetAccount();
    if (!acc.data?.address) {
      // Browser may have restarted with Adena locked or un-established; prompt unlock/establish seamlessly
      await window.adena.AddEstablish("Kestrel CLOB DEX");
      await this.ensureTargetNetwork();
      acc = await window.adena.GetAccount();
    }
    const activeCaller = acc.data?.address || caller;
    const ugnot = parseUgnotBalance(acc.data?.coins);
    if (ugnot <= 0 && (acc.data?.status !== "ACTIVE" || !acc.data?.coins || ugnot === 0)) {
      if (this.cfg.chainId === "gnoland-1") {
        throw new Error(
          "Your Adena wallet has 0 GNOT on gnoland-1. Fund your wallet with native GNOT for gas & refundable storage deposit, or switch to Sandbox Mode."
        );
      }
      throw new Error(
        `Your Adena wallet has 0 GNOT on ${this.cfg.chainId}. An unfunded account has no on-chain pubkey yet (causing /std.InvalidPubKeyError). Claim free testnet GNOT at ${ONYX_FAUCET_URL} first, or switch to Sandbox Mode.`
      );
    }

    const resp = await window.adena.DoContract({
      messages: messages.map((m) => ({
        type: "/vm.m_call",
        value: {
          caller: activeCaller,
          send: m.send ?? "",
          max_deposit: m.maxDeposit ?? "5000000ugnot",
          pkg_path: m.pkgPath,
          func: m.func,
          args: m.args,
        },
      })),
      gasFee: 1_000_000,
      gasWanted,
      memo: "Kestrel CLOB",
    });
    if (resp.status !== "success") {
      throw new Error(resp.message || "Adena transaction rejected");
    }
    return resp.data?.hash || "submitted";
  }

  async callContract(caller: string, pkgPath: string, func: string, args: string[], send = "", gasWanted = 15_000_000) {
    return this.callMessages(caller, [{ pkgPath, func, args, send }], gasWanted);
  }

  faucet(caller: string, symbol: "kUSD" | "kBTC") {
    const amount = symbol === "kUSD" ? 10_000_000_000 : 1_000_000;
    return this.callMessages(
      caller,
      [
        { pkgPath: this.tokensPkg, func: "Faucet", args: [symbol] },
        { pkgPath: this.tokensPkg, func: "Approve", args: [symbol, this.dexAddr, String(amount)] },
        { pkgPath: this.dexPkg, func: "DepositToken", args: [symbol, String(amount)] },
      ],
      25_000_000
    );
  }

  depositGNOT(caller: string, ugnotAmt: number) {
    return this.callContract(caller, this.dexPkg, "DepositGNOT", [], `${ugnotAmt}ugnot`);
  }

  withdrawGNOT(caller: string, ugnotAmt: number) {
    return this.callContract(caller, this.dexPkg, "WithdrawGNOT", [String(ugnotAmt)]);
  }

  depositToken(caller: string, symbol: string, amount: number) {
    return this.callMessages(caller, [
      {
        pkgPath: this.tokensPkg,
        func: "Approve",
        args: [symbol, this.dexAddr, String(amount)],
      },
      {
        pkgPath: this.dexPkg,
        func: "DepositToken",
        args: [symbol, String(amount)],
      },
    ]);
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
    // Each resting order in the AVL book uses ~0.73 GNOT refundable storage deposit (~7.2 KB)
    const maxDepositUgnot = Math.max(5_000_000, levels * 1_000_000);
    const gasWanted = Math.min(80_000_000, Math.max(25_000_000, levels * 5_000_000));
    return this.callMessages(
      caller,
      [
        {
          pkgPath: this.dexPkg,
          func: "PlaceGridOrders",
          args: [marketId, String(lower), String(upper), String(levels), String(qtyPerLevel)],
          maxDeposit: `${maxDepositUgnot}ugnot`,
        },
      ],
      gasWanted
    );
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
    const pkgPath = this.dexPkg;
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
