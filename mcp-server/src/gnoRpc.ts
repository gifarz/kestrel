/**
 * Lightweight ABCI vm/qeval client for Gno.land (onyx-1 testnet or local gnodev).
 */

export interface GnoRpcConfig {
  rpcUrl: string;
  namespace: string;
  chainId: string;
}

export function getConfig(): GnoRpcConfig {
  return {
    rpcUrl: process.env.KESTREL_RPC_URL || "https://rpc.onyx.testnets.gno.land:443",
    namespace: process.env.KESTREL_NAMESPACE || "g1uet8ku029y7m5u0zrpgt3lfm9rzgunwue9djp4/kestrel",
    chainId: process.env.KESTREL_CHAIN_ID || "onyx-1",
  };
}

/**
 * Evaluates a read-only Gno expression via Tendermint ABCI vm/qeval.
 * Example: qeval("gno.land/r/kestrel/dex", `GetOrderbookJSON("GNOT-kUSD", 10)`)
 */
export async function qeval(pkgPath: string, expr: string): Promise<string> {
  const cfg = getConfig();
  const payload = `${pkgPath}.${expr}`;
  const hexData = "0x" + Buffer.from(payload, "utf8").toString("hex");
  const url = `${cfg.rpcUrl.replace(/\/$/, "")}/abci_query?path=%22vm/qeval%22&data=${hexData}`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Gno RPC HTTP ${res.status}: ${await res.text()}`);
  }
  const json = (await res.json()) as {
    result?: {
      response?: {
        ResponseBase?: {
          Data?: string | null;
          Error?: { value?: string } | null;
        };
      };
    };
  };

  const base = json?.result?.response?.ResponseBase;
  if (base?.Error) {
    throw new Error(`Gno vm/qeval error: ${JSON.stringify(base.Error)}`);
  }
  if (!base?.Data) {
    return "";
  }
  const raw = Buffer.from(base.Data, "base64").toString("utf8").trim();
  // Gno qeval formats string returns as: ("<escaped>" string)
  const match = raw.match(/^\("([\s\S]*)"\s+string\)$/);
  if (match) {
    try {
      return JSON.parse(`"${match[1]}"`);
    } catch {
      return match[1];
    }
  }
  return raw;
}
