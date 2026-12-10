package loyaltyhook

import (
	"strings"
	"testing"

	"gno.land/p/kestrel/hook"
)

const (
	alice = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	bob   = address("g1us8428u2a5satrlxzagqqa5m6vmuze025anjlj")
)

func TestLoyaltyDefaultBronzeTier(cur realm, t *testing.T) {
	h := Hook()
	dec := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "GNOT-kBTC",
		Trader:    alice,
		Side:      hook.SideBid,
		Price:     2_000_000,
		Qty:       1_000_000,
		LastPrice: 2_000_000,
	})
	if !dec.Allow {
		t.Fatalf("expected order allowed, got reason=%s", dec.Reason)
	}
	if dec.Reason != "BRONZE" || dec.TakerFeeBps != BronzeTakerBps || dec.MakerFeeBps != BronzeMakerBps {
		t.Fatalf("unexpected bronze decision: %+v", dec)
	}
}

func TestLoyaltyTierProgressionToDiamond(cur realm, t *testing.T) {
	h := Hook()

	// Trade 1: $600 -> SILVER
	h.AfterTrade(cross(cur), hook.TradeContext{
		MarketID:    "GNOT-kBTC",
		TradeID:     1,
		Price:       2_000_000,
		BaseQty:     300_000_000,
		QuoteQty:    600_000_000,
		Maker:       alice,
		Taker:       bob,
		BlockHeight: 10,
	})
	decSilver := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID: "GNOT-kBTC", Trader: alice, Price: 2_000_000, LastPrice: 2_000_000,
	})
	if decSilver.Reason != "SILVER" || decSilver.TakerFeeBps != SilverTakerBps || decSilver.MakerFeeBps != SilverMakerBps {
		t.Fatalf("expected SILVER tier, got %+v", decSilver)
	}

	// Trade 2: +$5,000 -> GOLD
	h.AfterTrade(cross(cur), hook.TradeContext{
		MarketID: "GNOT-kBTC", TradeID: 2, Price: 2_000_000, BaseQty: 2_500_000_000, QuoteQty: 5_000_000_000,
		Maker: alice, Taker: bob, BlockHeight: 11,
	})
	decGold := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID: "GNOT-kBTC", Trader: alice, Price: 2_000_000, LastPrice: 2_000_000,
	})
	if decGold.Reason != "GOLD" || decGold.TakerFeeBps != GoldTakerBps || decGold.MakerFeeBps != GoldMakerBps {
		t.Fatalf("expected GOLD tier, got %+v", decGold)
	}

	// Trade 3: +$22,000 -> DIAMOND
	h.AfterTrade(cross(cur), hook.TradeContext{
		MarketID: "GNOT-kBTC", TradeID: 3, Price: 2_000_000, BaseQty: 11_000_000_000, QuoteQty: 22_000_000_000,
		Maker: alice, Taker: bob, BlockHeight: 12,
	})
	decDiamond := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID: "GNOT-kBTC", Trader: alice, Price: 2_000_000, LastPrice: 2_000_000,
	})
	if decDiamond.Reason != "DIAMOND" || decDiamond.TakerFeeBps != DiamondTakerBps || decDiamond.MakerFeeBps != DiamondMakerBps {
		t.Fatalf("expected DIAMOND tier, got %+v", decDiamond)
	}
}

func TestLoyaltyBandGuardRejectsFatFinger(cur realm, t *testing.T) {
	h := Hook()
	dec := h.BeforeOrder(cross(cur), hook.HookContext{
		MarketID:  "GNOT-kBTC",
		Trader:    bob,
		Price:     2_600_000, // +30% away from 2.00 (> 20% guard)
		LastPrice: 2_000_000,
	})
	if dec.Allow {
		t.Fatal("expected fat-finger order >20% from last price to be rejected")
	}
	if !strings.Contains(dec.Reason, "20%") {
		t.Fatalf("expected 20%% band reason, got %s", dec.Reason)
	}
}

func TestLoyaltyJSONAndRenderLeaderboard(cur realm, t *testing.T) {
	j := GetTraderTierJSON(alice.String())
	if !strings.Contains(j, `"tier":"DIAMOND"`) || !strings.Contains(j, `"makerFeeBps":-6`) {
		t.Fatalf("unexpected trader tier JSON: %s", j)
	}
	stats := GetStatsJSON()
	if !strings.Contains(stats, `"hook":"LoyaltyVIP"`) || !strings.Contains(stats, `"ordersBlocked":1`) {
		t.Fatalf("unexpected stats JSON: %s", stats)
	}
	md := Render("")
	if !strings.Contains(md, "Kestrel LoyaltyVIP Hook Realm") || !strings.Contains(md, "**DIAMOND**") {
		t.Fatalf("unexpected render markdown: %s", md)
	}
}
