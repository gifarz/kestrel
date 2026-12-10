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

func TestInvalidInputsRejected(t *testing.T) {
	if ValidateTick(0, 1_000) || ValidateTick(-500, 1_000) || ValidateTick(1_000, 0) {
		t.Fatal("expected non-positive tick or price to fail validation")
	}
	if _, err := AlignPriceToTick(0, 1_000, false); err == nil {
		t.Fatal("expected error for zero price alignment")
	}
	if _, err := AlignPriceToTick(1_000, -10, true); err == nil {
		t.Fatal("expected error for negative tick alignment")
	}
	if _, err := CalcQuoteCost(0, 1_000_000); err == nil {
		t.Fatal("expected error for zero price quote cost")
	}
	if _, err := CalcQuoteCost(1_000_000, -1); err == nil {
		t.Fatal("expected error for negative qty quote cost")
	}
	if _, err := CalcFeeBps(1_000_000, MinMakerRebateBps-1); err == nil {
		t.Fatal("expected error for rebate below MinMakerRebateBps")
	}
}

func TestCalcQuoteCostCeilInvariantAcrossGrid(t *testing.T) {
	// Property check: CalcQuoteCostCeil >= CalcQuoteCost and diff <= 1 across 200 pairs
	for i := int64(1); i <= 20; i++ {
		for j := int64(1); j <= 10; j++ {
			px := i*137_113 + 7
			qty := j*91_331 + 13
			fl, err1 := CalcQuoteCost(px, qty)
			cl, err2 := CalcQuoteCostCeil(px, qty)
			if err1 != nil || err2 != nil {
				t.Fatalf("unexpected error for px=%d qty=%d: %v %v", px, qty, err1, err2)
			}
			if cl < fl || cl-fl > 1 {
				t.Fatalf("ceil invariant violated: px=%d qty=%d fl=%d cl=%d", px, qty, fl, cl)
			}
		}
	}
}

func TestZeroQtyAndSpreadEdgeCases(t *testing.T) {
	c, err := CalcQuoteCost(46_000_000_000, 0)
	if err != nil || c != 0 {
		t.Fatalf("expected 0 cost for 0 qty, got %d err=%v", c, err)
	}
	cc, err := CalcQuoteCostCeil(46_000_000_000, 0)
	if err != nil || cc != 0 {
		t.Fatalf("expected 0 ceil cost for 0 qty, got %d err=%v", cc, err)
	}
	if sp := CalcSpreadBps(0, 1_000_000); sp != 0 {
		t.Fatalf("expected 0 spread when bid is 0, got %d", sp)
	}
	if sp := CalcSpreadBps(2_000_000, 1_000_000); sp != 0 {
		t.Fatalf("expected 0 spread when crossed, got %d", sp)
	}
}
