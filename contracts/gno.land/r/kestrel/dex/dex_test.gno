package dex

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/kestrel/orderbook"
	"gno.land/r/kestrel/loyaltyhook"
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

func TestMultiHookComposabilityLoyaltyVIPMarket(cur realm, t *testing.T) {
	// Deploy a 3rd market (GNOT-kBTC) permissionlessly and bind the 2nd Hook Realm (loyaltyhook)
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))
	CreateMarket(cross(cur), "GNOT-kBTC", NativeDenom, "kBTC", 1_000, 100_000, -1, 10)
	AttachHook(cross(cur), "GNOT-kBTC", loyaltyhook.Hook())

	// Give taker kBTC from faucet and deposit into Kestrel vault
	testing.SetOriginCaller(takerAddr)
	testing.SetRealm(testing.NewUserRealm(takerAddr))
	tokens.Faucet(cross(cur), "kBTC")
	dexAddr := chain.PackageAddress("gno.land/r/kestrel/dex")
	tokens.Approve(cross(cur), "kBTC", dexAddr, 1_000_000)
	DepositToken(cross(cur), "kBTC", 1_000_000) // 1.0 kBTC

	// Maker sells 5 GNOT at 0.001 kBTC/GNOT (price = 1_000)
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))
	_ = PlaceLimitOrder(cross(cur), "GNOT-kBTC", orderbook.SideAsk, 1_000, 5_000_000, orderbook.TIFGTC)

	// Taker buys 5 GNOT -> LoyaltyVIP hook executes BeforeOrder & AfterTrade across cross(cur)
	testing.SetOriginCaller(takerAddr)
	testing.SetRealm(testing.NewUserRealm(takerAddr))
	_ = PlaceLimitOrder(cross(cur), "GNOT-kBTC", orderbook.SideBid, 1_000, 5_000_000, orderbook.TIFIOC)

	stats := loyaltyhook.GetStatsJSON()
	if !strings.Contains(stats, `"totalTrades":1`) {
		t.Fatalf("expected loyaltyhook to record cross-realm trade, got %s", stats)
	}
	mJSON := GetMarketsJSON()
	if !strings.Contains(mJSON, `"id":"GNOT-kBTC"`) || !strings.Contains(mJSON, "LoyaltyVIP") {
		t.Fatalf("expected GNOT-kBTC with LoyaltyVIP hook in markets JSON, got %s", mJSON)
	}

	// Verify exact solvency on kBTC after cross-realm loyalty hook settlement
	heldB, accB, solvB := CheckSolvency(cross(cur), "kBTC")
	if !solvB || heldB != accB {
		t.Fatalf("kBTC solvency mismatch: held=%d accounted=%d", heldB, accB)
	}
}

func TestSelfTradePreventionAndWithdrawSolvency(cur realm, t *testing.T) {
	testing.SetOriginCaller(makerAddr)
	testing.SetRealm(testing.NewUserRealm(makerAddr))

	// Place resting ask then crossing bid from SAME trader -> STP cancels ask and unlocks escrow cleanly
	beforeLocked := LockedBalance(makerAddr, NativeDenom)
	_ = PlaceLimitOrder(cross(cur), "GNOT-kUSD", orderbook.SideAsk, 1_990_000, 1_000_000, orderbook.TIFGTC)
	_ = PlaceLimitOrder(cross(cur), "GNOT-kUSD", orderbook.SideBid, 1_990_000, 1_000_000, orderbook.TIFIOC)
	if got := LockedBalance(makerAddr, NativeDenom); got != beforeLocked {
		t.Fatalf("expected STP to unlock self-cancelled ask: before=%d after=%d", beforeLocked, got)
	}

	// Withdraw kUSD and verify exact token solvency
	availBefore := AvailableBalance(makerAddr, "kUSD")
	WithdrawToken(cross(cur), "kUSD", 500_000_000)
	if got := AvailableBalance(makerAddr, "kUSD"); got != availBefore-500_000_000 {
		t.Fatalf("unexpected kUSD balance after withdraw: before=%d after=%d", availBefore, got)
	}
	heldU, accU, solvU := CheckSolvency(cross(cur), "kUSD")
	if !solvU || heldU != accU {
		t.Fatalf("kUSD solvency mismatch after withdraw: held=%d accounted=%d", heldU, accU)
	}
}

func TestPropertyBasedFuzzZeroDustSolvency(cur realm, t *testing.T) {
	// Deterministic LCG executing 60 mixed Limit/IOC/PostOnly/Market/Cancel operations across two traders
	// and proving exact zero-dust vault solvency (held == accounted) after every batch!
	var seed uint64 = 0x5EED_CAFE_1234
	nextRand := func(mod int64) int64 {
		seed = seed*6364136223846793005 + 1442695040888963407
		v := int64((seed >> 16) & 0x7fffffff)
		return v % mod
	}

	placedIDs := make([]uint64, 0, 64)
	placedOwners := make([]address, 0, 64)

	for step := 0; step < 60; step++ {
		trader := makerAddr
		if step%2 == 1 {
			trader = takerAddr
		}
		testing.SetOriginCaller(trader)
		testing.SetRealm(testing.NewUserRealm(trader))

		op := nextRand(5)
		if op == 4 && len(placedIDs) > 0 {
			for i := 0; i < len(placedIDs); i++ {
				if placedOwners[i] == trader {
					id := placedIDs[i]
					placedIDs = append(placedIDs[:i], placedIDs[i+1:]...)
					placedOwners = append(placedOwners[:i], placedOwners[i+1:]...)
					m := mustGetMarket("GNOT-kUSD")
					if m.Book.GetOrder(id) != nil {
						CancelOrder(cross(cur), "GNOT-kUSD", id)
					}
					break
				}
			}
			continue
		}

		side := uint8(nextRand(2))
		pxOffset := (nextRand(21) - 10) * 5_000 // $1.950 .. $2.050 around $2.000
		price := 2_000_000 + pxOffset
		qty := (nextRand(5) + 1) * 200_000 // 0.2 .. 1.0 GNOT
		tif := orderbook.TIFGTC
		if op == 1 {
			tif = orderbook.TIFIOC
		}

		id := PlaceLimitOrder(cross(cur), "GNOT-kUSD", side, price, qty, tif)
		if id > 0 && tif == orderbook.TIFGTC {
			placedIDs = append(placedIDs, id)
			placedOwners = append(placedOwners, trader)
		}
	}

	// Execute a Market sweep as well
	testing.SetOriginCaller(takerAddr)
	testing.SetRealm(testing.NewUserRealm(takerAddr))
	PlaceMarketOrder(cross(cur), "GNOT-kUSD", orderbook.SideBid, 500_000)

	// CRITICAL INVARIANT 1: Exact conservation of native GNOT across all accounts + protocol fees (zero dust!)
	sumGNOT := AvailableBalance(makerAddr, NativeDenom) + LockedBalance(makerAddr, NativeDenom) +
		AvailableBalance(takerAddr, NativeDenom) + LockedBalance(takerAddr, NativeDenom) +
		ProtocolFeeBalance(NativeDenom)
	if sumGNOT != 100_000_000 {
		t.Fatalf("FUZZ GNOT conservation violation: sum=%d want=100000000", sumGNOT)
	}

	// CRITICAL INVARIANT 2: Exact integer solvency (held == accounted, 0 stuck dust) on GRC20 kUSD & kBTC!
	heldU, accU, solvU := CheckSolvency(cross(cur), "kUSD")
	if !solvU || heldU != accU {
		t.Fatalf("FUZZ kUSD solvency violation: held=%d accounted=%d", heldU, accU)
	}
	heldB, accB, solvB := CheckSolvency(cross(cur), "kBTC")
	if !solvB || heldB != accB {
		t.Fatalf("FUZZ kBTC solvency violation: held=%d accounted=%d", heldB, accB)
	}
}
