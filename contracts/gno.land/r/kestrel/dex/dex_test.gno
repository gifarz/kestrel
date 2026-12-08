package dex

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/kestrel/orderbook"
	"gno.land/r/kestrel/tokens"
	"gno.land/r/kestrel/volhook"
)

const (
	makerAddr = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	takerAddr = address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")
)

func setupTrader(cur realm, t *testing.T, trader address, gnotAmt, kusdAmt int64) {
	t.Helper()
	testing.SetOriginCaller(trader)
	testing.SetRealm(testing.NewUserRealm(trader))
	tokens.Faucet(cross(cur), "kUSD")
	dexAddr := chain.PackageAddress("gno.land/r/kestrel/dex")
	tokens.Approve(cross(cur), "kUSD", dexAddr, kusdAmt)

	if kusdAmt > 0 {
		DepositToken(cross(cur), "kUSD", kusdAmt)
	}
	if gnotAmt > 0 {
		testing.IssueCoins(dexAddr, chain.Coins{chain.NewCoin(NativeDenom, gnotAmt)})
		testing.SetOriginSend(chain.Coins{chain.NewCoin(NativeDenom, gnotAmt)})
		DepositGNOT(cross(cur))
		testing.SetOriginSend(nil)
	}
}

func TestFullTradingLifecycleAndSolvency(cur realm, t *testing.T) {
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))
	Bootstrap(cross(cur))

	setupTrader(cur, t, makerAddr, 50_000_000, 5_000_000_000) // 50 GNOT, 5000 kUSD
	setupTrader(cur, t, takerAddr, 50_000_000, 5_000_000_000)

	// Maker places resting ASK: sell 10 GNOT at $2.000 kUSD
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))
	askID := PlaceLimitOrder(cross(cur), "GNOT-kUSD", orderbook.SideAsk, 2_000_000, 10_000_000, orderbook.TIFGTC)
	if askID == 0 {
		t.Fatal("expected non-zero askID")
	}
	if LockedBalance(makerAddr, NativeDenom) != 10_000_000 {
		t.Fatalf("expected 10 GNOT locked, got %d", LockedBalance(makerAddr, NativeDenom))
	}

	// Taker buys 4 GNOT at $2.000 -> partial fill, VolGuard CALM tier (taker 5 bps, maker -2 bps rebate)
	testing.SetOriginCaller(takerAddr)
	testing.SetRealm(testing.NewUserRealm(takerAddr))
	_ = PlaceLimitOrder(cross(cur), "GNOT-kUSD", orderbook.SideBid, 2_000_000, 4_000_000, orderbook.TIFGTC)

	// Quote cost = 4 * 2.0 = 8,000,000 kUSD; Taker fee (5 bps) = 4,000; Maker rebate (-2 bps) = -1,600; Protocol fee = 2,400.
	if got := AvailableBalance(takerAddr, NativeDenom); got != 54_000_000 {
		t.Fatalf("expected taker 54 GNOT available, got %d", got)
	}
	if got := LockedBalance(takerAddr, "kUSD"); got != 0 {
		t.Fatalf("expected 0 locked kUSD for fully filled taker, got %d", got)
	}
	if got := ProtocolFeeBalance("kUSD"); got != 2_400 {
		t.Fatalf("expected protocol fee 2400, got %d", got)
	}

	// Maker cancels remaining 6 GNOT ask -> must unlock cleanly to zero locked
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))
	CancelOrder(cross(cur), "GNOT-kUSD", askID)
	if got := LockedBalance(makerAddr, NativeDenom); got != 0 {
		t.Fatalf("expected 0 locked GNOT after cancel, got %d", got)
	}

	// Verify 100% exact solvency invariant on both assets
	heldG, accG, solvG := CheckSolvency(cross(cur), NativeDenom)
	if !solvG || heldG != accG {
		t.Fatalf("GNOT solvency mismatch: held=%d accounted=%d", heldG, accG)
	}
	heldU, accU, solvU := CheckSolvency(cross(cur), "kUSD")
	if !solvU || heldU != accU {
		t.Fatalf("kUSD solvency mismatch: held=%d accounted=%d", heldU, accU)
	}

	// Verify VolGuard Hook recorded the trade across cross-realm boundary
	regJSON := volhook.GetRegimeJSON("GNOT-kUSD")
	if !strings.Contains(regJSON, `"tradesSeen":1`) {
		t.Fatalf("expected volhook to record trade, got: %s", regJSON)
	}
}

func TestSingleTxGridAndRender(cur realm, t *testing.T) {
	// Maker already holds ~46 GNOT and ~5008 kUSD in Kestrel vault from TestFullTradingLifecycleAndSolvency.
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))

	// Place a 6-level symmetric grid around $2.00 ($1.80 -> $2.20), 2 GNOT per level
	placed := PlaceGridOrders(cross(cur), "GNOT-kUSD", 1_800_000, 2_200_000, 6, 2_000_000)
	if placed < 4 {
		t.Fatalf("expected at least 4 grid orders placed, got %d", placed)
	}

	// Verify JSON query endpoints & gnoweb SVG Render
	mJSON := GetMarketsJSON()
	if !strings.Contains(mJSON, `"id":"GNOT-kUSD"`) {
		t.Fatalf("unexpected markets JSON: %s", mJSON)
	}
	obJSON := GetOrderbookJSON("GNOT-kUSD", 10)
	if !strings.Contains(obJSON, `"bids":[`) || !strings.Contains(obJSON, `"asks":[`) {
		t.Fatalf("unexpected orderbook JSON: %s", obJSON)
	}
	home := Render("")
	if !strings.Contains(home, "data:image/svg+xml;base64,") {
		t.Fatal("expected base64 SVG depth chart in Render home")
	}
	mktPage := Render("GNOT-kUSD")
	if !strings.Contains(mktPage, "L2 Orderbook") {
		t.Fatal("expected L2 Orderbook section in market render")
	}
}
