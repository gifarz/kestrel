package volhook

import (
	"strings"
	"testing"

	"gno.land/p/kestrel/hook"
)

const testTrader = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")

func TestVolGuardDynamicFeesAndCircuitBreaker(cur realm, t *testing.T) {
	h := Hook()

	// Initial regime is CALM: taker 5 bps, maker -2 bps
	dec := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "TEST-kUSD",
		Trader:    testTrader,
		Side:      hook.SideBid,
		Price:     1_000_000,
		Qty:       1_000_000,
		LastPrice: 1_000_000,
	})
	if !dec.Allow || dec.TakerFeeBps != CalmTakerFeeBps || dec.MakerFeeBps != CalmMakerFeeBps {
		t.Fatalf("expected CALM fee tier, got %+v", dec)
	}

	// Outlier order +40% away from lastPrice must be blocked by 25% circuit breaker
	blocked := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "TEST-kUSD",
		Trader:    testTrader,
		Side:      hook.SideBid,
		Price:     1_400_000,
		Qty:       1_000_000,
		LastPrice: 1_000_000,
	})
	if blocked.Allow {
		t.Fatal("expected circuit breaker to reject +40% price outlier")
	}

	// Simulate sharp volatility trades (+10% swings) -> EWMA climbs into VOLATILE tier
	h.AfterTrade(cross(cur), hook.TradeContext{MarketID: "TEST-kUSD", TradeID: 1, Price: 1_000_000, BlockHeight: 1})
	h.AfterTrade(cross(cur), hook.TradeContext{MarketID: "TEST-kUSD", TradeID: 2, Price: 1_100_000, BlockHeight: 2})
	h.AfterTrade(cross(cur), hook.TradeContext{MarketID: "TEST-kUSD", TradeID: 3, Price: 1_210_000, BlockHeight: 3})

	volDec := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "TEST-kUSD",
		Trader:    testTrader,
		Side:      hook.SideBid,
		Price:     1_210_000,
		Qty:       1_000_000,
		LastPrice: 1_210_000,
	})
	if !volDec.Allow || volDec.TakerFeeBps != VolatileTakerFeeBps || volDec.MakerFeeBps != VolatileMakerFeeBps {
		t.Fatalf("expected VOLATILE fee tier (35 / -5 bps), got %+v", volDec)
	}

	j := GetRegimeJSON("TEST-kUSD")
	if !strings.Contains(j, `"regime":"VOLATILE"`) || !strings.Contains(j, `"ordersBlocked":1`) {
		t.Fatalf("unexpected regime JSON: %s", j)
	}
}

func TestVolGuardActiveRegimeAndCalmDecay(cur realm, t *testing.T) {
	h := Hook()
	mkt := "DECAY-kUSD"

	// Move ~3% -> EWMA = 300/4 = 75 bps -> ACTIVE regime (15 / 0 bps)
	h.AfterTrade(cross(cur), hook.TradeContext{MarketID: mkt, TradeID: 1, Price: 1_000_000, BlockHeight: 1})
	h.AfterTrade(cross(cur), hook.TradeContext{MarketID: mkt, TradeID: 2, Price: 1_030_000, BlockHeight: 2})

	act := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID: mkt, Trader: testTrader, Price: 1_030_000, LastPrice: 1_030_000,
	})
	if !act.Allow || act.TakerFeeBps != ActiveTakerFeeBps || act.MakerFeeBps != ActiveMakerFeeBps {
		t.Fatalf("expected ACTIVE fee tier (15 / 0 bps), got %+v", act)
	}

	// Flat trades decay EWMA back down into CALM (< 50 bps)
	for i := uint64(3); i <= 10; i++ {
		h.AfterTrade(cross(cur), hook.TradeContext{MarketID: mkt, TradeID: i, Price: 1_030_000, BlockHeight: int64(i)})
	}
	calm := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID: mkt, Trader: testTrader, Price: 1_030_000, LastPrice: 1_030_000,
	})
	if !calm.Allow || calm.TakerFeeBps != CalmTakerFeeBps || calm.MakerFeeBps != CalmMakerFeeBps {
		t.Fatalf("expected EWMA decay back to CALM (5 / -2 bps), got %+v", calm)
	}
}

func TestVolGuardDownsideCircuitBreakerAndRender(cur realm, t *testing.T) {
	h := Hook()
	// -30% below reference price must also be rejected
	blocked := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "DOWN-kUSD",
		Trader:    testTrader,
		Side:      hook.SideAsk,
		Price:     700_000,
		LastPrice: 1_000_000,
	})
	if blocked.Allow {
		t.Fatal("expected circuit breaker to reject -30% ask outlier")
	}
	md := Render("")
	if !strings.Contains(md, "Kestrel VolGuard Hook Realm") || !strings.Contains(md, "TEST-kUSD") {
		t.Fatalf("unexpected volhook Render markdown: %s", md)
	}
}
