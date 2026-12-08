package tickmath

import "testing"

func TestTickAlignment(t *testing.T) {
	if !ValidateTick(1_500_000, 1_000) {
		t.Fatal("expected valid tick")
	}
	if ValidateTick(1_500_123, 1_000) {
		t.Fatal("expected invalid tick")
	}

	down, err := AlignPriceToTick(1_500_750, 1_000, false)
	if err != nil || down != 1_500_000 {
		t.Fatalf("expected 1_500_000, got %d (err=%v)", down, err)
	}
	up, err := AlignPriceToTick(1_500_001, 1_000, true)
	if err != nil || up != 1_501_000 {
		t.Fatalf("expected 1_501_000, got %d (err=%v)", up, err)
	}
}

func TestQuoteCostOverflowSafeAndCeil(t *testing.T) {
	// 2.500000 * 4.000000 = 10.000000
	cost, err := CalcQuoteCost(2_500_000, 4_000_000)
	if err != nil || cost != 10_000_000 {
		t.Fatalf("expected 10_000_000, got %d (err=%v)", cost, err)
	}

	// Fractional remainder: 1.000001 * 1 = floor 1, ceil 2
	fl, err := CalcQuoteCost(1_000_001, 1)
	if err != nil || fl != 1 {
		t.Fatalf("expected floor 1, got %d (err=%v)", fl, err)
	}
	cl, err := CalcQuoteCostCeil(1_000_001, 1)
	if err != nil || cl != 2 {
		t.Fatalf("expected ceil 2, got %d (err=%v)", cl, err)
	}

	// Large values where naive price*qty would overflow int64 (> 9.22e18):
	// price = 50_000_000_000 ($50,000), baseQty = 500_000_000 (500 BTC) -> naive product = 2.5e19 (overflows!)
	// Exact result = 25_000_000_000_000 ($25,000,000)
	large, err := CalcQuoteCost(50_000_000_000, 500_000_000)
	if err != nil || large != 25_000_000_000_000 {
		t.Fatalf("expected 25_000_000_000_000, got %d (err=%v)", large, err)
	}
}

func TestFeeBpsAndRebates(t *testing.T) {
	fee, err := CalcFeeBps(10_000_000, 15) // 15 bps of 10M = 15,000
	if err != nil || fee != 15_000 {
		t.Fatalf("expected 15000, got %d (err=%v)", fee, err)
	}
	rebate, err := CalcFeeBps(10_000_000, -2) // -2 bps = -2,000
	if err != nil || rebate != -2_000 {
		t.Fatalf("expected -2000, got %d (err=%v)", rebate, err)
	}
	if _, err := CalcFeeBps(1000, 5000); err == nil {
		t.Fatal("expected out-of-bounds fee error")
	}
}

func TestPriceKeysAndFormatting(t *testing.T) {
	k1 := PadPriceKey(99_000)
	k2 := PadPriceKey(1_000_000)
	if !(k1 < k2) {
		t.Fatalf("expected lexicographical order %s < %s", k1, k2)
	}

	s := FormatFixed(1_250_500, PriceScale, 4)
	if s != "1.2505" {
		t.Fatalf("expected 1.2505, got %s", s)
	}

	spread := CalcSpreadBps(1_000_000, 1_010_000)
	if spread < 98 || spread > 100 {
		t.Fatalf("expected ~99 bps spread, got %d", spread)
	}
}
