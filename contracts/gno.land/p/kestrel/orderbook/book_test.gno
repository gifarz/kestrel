package orderbook

import (
	"strings"
	"testing"
)

const (
	alice = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	bob   = address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")
	carol = address("g125em6arxsnj49vx3egfu0hak5cmfjrag53f8n3")
)

func TestPriceTimePriorityAndPartialFill(t *testing.T) {
	book := NewBook(1_000, 100_000)

	// Alice and Carol both place asks at 2.000; Alice arrives first (FIFO priority).
	r1, err := book.PlaceLimit(alice, SideAsk, 2_000_000, 1_000_000, TIFGTC, 10)
	if err != nil || !r1.Resting {
		t.Fatalf("expected alice ask to rest: %v", err)
	}
	r2, err := book.PlaceLimit(carol, SideAsk, 2_000_000, 1_000_000, TIFGTC, 11)
	if err != nil || !r2.Resting {
		t.Fatalf("expected carol ask to rest: %v", err)
	}

	// Bob buys 1.5 at 2.000 -> must fill Alice (1.0) first, then Carol (0.5).
	r3, err := book.PlaceLimit(bob, SideBid, 2_000_000, 1_500_000, TIFGTC, 12)
	if err != nil {
		t.Fatalf("unexpected err: %v", err)
	}
	if len(r3.Fills) != 2 {
		t.Fatalf("expected 2 fills, got %d", len(r3.Fills))
	}
	if r3.Fills[0].Maker != alice || r3.Fills[0].BaseQty != 1_000_000 {
		t.Fatalf("expected alice filled first for 1.0, got %+v", r3.Fills[0])
	}
	if r3.Fills[1].Maker != carol || r3.Fills[1].BaseQty != 500_000 {
		t.Fatalf("expected carol filled second for 0.5, got %+v", r3.Fills[1])
	}
	if r3.Resting {
		t.Fatal("expected bob fully filled, not resting")
	}

	// Carol should still have 0.5 resting on book.
	if ord := book.GetOrder(r2.OrderID); ord == nil || ord.Remaining != 500_000 {
		t.Fatalf("expected carol remaining 500_000, got %+v", ord)
	}
}

func TestPostOnlyIOCFOKAndSTP(t *testing.T) {
	book := NewBook(1_000, 100_000)

	// Resting ask by Alice at 1.500 (1.0 base)
	_, err := book.PlaceLimit(alice, SideAsk, 1_500_000, 1_000_000, TIFGTC, 1)
	if err != nil {
		t.Fatal(err)
	}

	// Post-Only bid crossing 1.500 must fail
	if _, err := book.PlaceLimit(bob, SideBid, 1_500_000, 500_000, TIFPostOnly, 2); err != ErrPostOnlyWouldCross {
		t.Fatalf("expected ErrPostOnlyWouldCross, got %v", err)
	}

	// FOK bid for 2.0 base when only 1.0 is available must fail atomically
	if _, err := book.PlaceLimit(bob, SideBid, 1_500_000, 2_000_000, TIFFOK, 3); err != ErrFOKInsufficientLiquidity {
		t.Fatalf("expected ErrFOKInsufficientLiquidity, got %v", err)
	}

	// Self-Trade Prevention: Alice places crossing bid at 1.500 -> cancels her own resting ask, zero fills!
	stpRes, err := book.PlaceLimit(alice, SideBid, 1_500_000, 500_000, TIFGTC, 4)
	if err != nil {
		t.Fatalf("STP failed: %v", err)
	}
	if len(stpRes.Fills) != 0 {
		t.Fatalf("expected 0 fills on self-trade, got %d", len(stpRes.Fills))
	}
	if len(stpRes.SelfTradeCancelled) != 1 {
		t.Fatalf("expected 1 resting order cancelled by STP, got %d", len(stpRes.SelfTradeCancelled))
	}
	if !stpRes.Resting || book.BestBid() != 1_500_000 || book.BestAsk() != 0 {
		t.Fatalf("expected alice bid to rest after STP cancelled ask")
	}

	// IOC sell by Bob for 1.0 against Alice's 0.5 bid -> fills 0.5, discards 0.5 (does not rest)
	iocRes, err := book.PlaceLimit(bob, SideAsk, 1_500_000, 1_000_000, TIFIOC, 5)
	if err != nil {
		t.Fatal(err)
	}
	if iocRes.FilledBase != 500_000 || iocRes.Resting || book.Stats().OpenOrders != 0 {
		t.Fatalf("unexpected IOC result: %+v", iocRes)
	}
}

func TestTWAPAndSVGDepthRender(t *testing.T) {
	book := NewBook(1_000, 100_000)
	_, _ = book.PlaceLimit(alice, SideBid, 1_000_000, 2_000_000, TIFGTC, 100)
	_, _ = book.PlaceLimit(bob, SideAsk, 1_020_000, 3_000_000, TIFGTC, 100)

	// Advance 50 blocks at mid = 1_010_000
	book.UpdateTWAP(150)
	if twap := book.GetTWAP(); twap != 1_010_000 {
		t.Fatalf("expected TWAP 1_010_000, got %d", twap)
	}

	bids, asks := book.GetDepth(5)
	st := book.Stats()
	svgOut := RenderDepthSVG("GNOT-kUSD", bids, asks, st.MidPrice, st.SpreadBps)
	if !strings.HasPrefix(svgOut, "![GNOT-kUSD Orderbook Depth](data:image/svg+xml;base64,") {
		t.Fatalf("unexpected SVG markdown prefix: %s", svgOut[:40])
	}
}

func TestMultiLevelSweepAndPriceImprovement(t *testing.T) {
	book := NewBook(1_000, 100_000)
	_, _ = book.PlaceLimit(alice, SideAsk, 2_010_000, 1_000_000, TIFGTC, 1)
	_, _ = book.PlaceLimit(carol, SideAsk, 2_020_000, 1_000_000, TIFGTC, 2)
	_, _ = book.PlaceLimit(alice, SideAsk, 2_050_000, 2_000_000, TIFGTC, 3)

	// Bob bids 2.5 at 2.050 -> must fill 2.010, 2.020, then 0.5 @ 2.050 (strict price improvement)
	res, err := book.PlaceLimit(bob, SideBid, 2_050_000, 2_500_000, TIFGTC, 4)
	if err != nil {
		t.Fatalf("sweep failed: %v", err)
	}
	if len(res.Fills) != 3 {
		t.Fatalf("expected 3 fills across 3 levels, got %d", len(res.Fills))
	}
	if res.Fills[0].Price != 2_010_000 || res.Fills[1].Price != 2_020_000 || res.Fills[2].Price != 2_050_000 {
		t.Fatalf("unexpected sweep fill prices: %+v", res.Fills)
	}
	if book.BestAsk() != 2_050_000 {
		t.Fatalf("expected remaining best ask 2_050_000, got %d", book.BestAsk())
	}
}

func TestCancelMiddlePreservesFIFOQueue(t *testing.T) {
	book := NewBook(1_000, 100_000)
	r1, _ := book.PlaceLimit(alice, SideBid, 1_900_000, 1_000_000, TIFGTC, 1)
	r2, _ := book.PlaceLimit(bob, SideBid, 1_900_000, 1_000_000, TIFGTC, 2)
	r3, _ := book.PlaceLimit(carol, SideBid, 1_900_000, 1_000_000, TIFGTC, 3)

	// Cancel middle order (Bob); Alice must remain ahead of Carol
	if _, err := book.Cancel(bob, r2.OrderID, 3); err != nil {
		t.Fatalf("cancel middle failed: %v", err)
	}
	if book.GetOrder(r2.OrderID) != nil {
		t.Fatal("cancelled order still present")
	}

	// External sell of 1.2 against 1.900 -> fills Alice (1.0) first, then Carol (0.2)
	sellRes, err := book.PlaceLimit(bob, SideAsk, 1_900_000, 1_200_000, TIFIOC, 4)
	if err != nil {
		t.Fatalf("sell failed: %v", err)
	}
	if len(sellRes.Fills) != 2 || sellRes.Fills[0].Maker != alice || sellRes.Fills[1].Maker != carol {
		t.Fatalf("FIFO order broken after middle cancel: %+v", sellRes.Fills)
	}
	if book.GetOrder(r1.OrderID) != nil {
		t.Fatal("expected alice order fully filled")
	}
	if rem := book.GetOrder(r3.OrderID); rem == nil || rem.Remaining != 800_000 {
		t.Fatalf("expected carol remaining 800_000, got %+v", rem)
	}
}

func TestFOKExactFillAndValidationErrors(t *testing.T) {
	book := NewBook(1_000, 100_000)
	if _, err := book.PlaceLimit(alice, SideBid, 1_000_500, 1_000_000, TIFGTC, 1); err == nil {
		t.Fatal("expected invalid tick error")
	}
	if _, err := book.PlaceLimit(alice, SideBid, 1_000_000, 50_000, TIFGTC, 1); err == nil {
		t.Fatal("expected below minQty error")
	}

	_, _ = book.PlaceLimit(alice, SideAsk, 2_000_000, 1_000_000, TIFGTC, 2)
	_, _ = book.PlaceLimit(carol, SideAsk, 2_005_000, 1_000_000, TIFGTC, 3)

	// FOK for exact 2.0 across 2 levels must succeed completely
	res, err := book.PlaceLimit(bob, SideBid, 2_005_000, 2_000_000, TIFFOK, 4)
	if err != nil {
		t.Fatalf("expected FOK exact fill to succeed, got %v", err)
	}
	if res.FilledBase != 2_000_000 || res.Resting || book.Stats().OpenOrders != 0 {
		t.Fatalf("unexpected FOK exact fill state: %+v", res)
	}
}

func TestRecentTradesRingBufferBound(t *testing.T) {
	book := NewBook(1_000, 100_000)
	for i := int64(0); i < 140; i++ {
		px := 2_000_000 + (i%5)*1_000
		_, _ = book.PlaceLimit(alice, SideAsk, px, 200_000, TIFGTC, i+1)
		_, _ = book.PlaceLimit(bob, SideBid, px, 200_000, TIFIOC, i+1)
	}
	recent := book.GetRecentTrades(200)
	if len(recent) != MaxRecentTrades {
		t.Fatalf("expected ring buffer capped at %d, got %d", MaxRecentTrades, len(recent))
	}
}
