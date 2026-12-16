export interface SpotFeed {
  btcUsd: number;
  btcChange24h: number;
  gnotUsd: number;
  gnotChange24h: number;
  updatedAt: number;
}

/**
 * Fetches live real-world GNOT & BTC USD spot prices via CoinGecko (CORS-enabled, no key)
 * with a Coinbase BTC fallback so Kestrel's ticker shows real-time market reference prices.
 */
export async function fetchLiveSpotPrices(): Promise<SpotFeed | null> {
  try {
    const res = await fetch(
      "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,gno-land&vs_currencies=usd&include_24hr_change=true"
    );
    if (res.ok) {
      const json = await res.json();
      const btcUsd = Number(json?.bitcoin?.usd || 0);
      const gnotUsd = Number(json?.["gno-land"]?.usd || 0);
      if (btcUsd > 0 && gnotUsd > 0) {
        return {
          btcUsd,
          btcChange24h: Number(json?.bitcoin?.usd_24h_change || 0),
          gnotUsd,
          gnotChange24h: Number(json?.["gno-land"]?.usd_24h_change || 0),
          updatedAt: Date.now(),
        };
      }
    }
  } catch {
    // fallback below
  }

  try {
    const cb = await fetch("https://api.coinbase.com/v2/prices/BTC-USD/spot");
    if (cb.ok) {
      const json = await cb.json();
      const btcUsd = Number(json?.data?.amount || 0);
      if (btcUsd > 0) {
        return {
          btcUsd,
          btcChange24h: 0,
          gnotUsd: 0,
          gnotChange24h: 0,
          updatedAt: Date.now(),
        };
      }
    }
  } catch {
    // ignore network failure
  }

  return null;
}
