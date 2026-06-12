// src/engine/scaling.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the PURE proportional-scaling function (D-50). The function under test
//  (`scaleBuyAmount`) lands in `src/engine/scaling.ts` in Plan 02-04, which turns this spec GREEN.
//  Until then this file is RED ONLY because the import cannot resolve — the correct Wave-0 state.
//
//  D-50 invariants this spec pins BEFORE the implementation exists (T-02-27):
//    - Deterministic: integer (BigInt) math only — NO float drift. Identical inputs → byte-identical
//      bigints, across repeated calls. The scaled amount feeds an on-chain call AND the verifiability
//      record, so non-determinism would silently mis-size every mirrored BUY.
//    - Floor: BigInt division floors automatically (no rounding up).
//    - Clamp: a mirrored BUY must NEVER exceed the follower's committed capital → `capped = true`.
//
//  amountIn = floor(sourceAmountIn * followerCapital / sourceBaseline); clamp to followerCapital.
//  All amounts are raw on-chain base units (USDC 6-dec for the BUY ratio, D-64). NO parseUnits,
//  NO floats — bigint literals only (the determinism premise).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest';
import { scaleBuyAmount } from './scaling';

// The pinned source reference baseline (D-50/D-11): 10,000 USDC, 6-dec. Mirrors SOURCE_BASELINE
// in engineConfig.ts (02-04). Kept as a local literal here so the spec asserts the ratio shape
// independently of the config constant.
const BASELINE = 10_000_000000n; // 10,000 USDC (6-dec)

describe('scaleBuyAmount — proportional BUY scaling (D-50, pure)', () => {
  it('is identity at the 1:1 baseline (capital === baseline): mirrors the source size exactly', () => {
    // follower committed the full baseline capital → mirror the source amount one-for-one.
    expect(scaleBuyAmount(3000_000000n, 10_000_000000n, BASELINE)).toEqual({
      amountIn: 3000_000000n,
      capped: false,
    });
  });

  it('scales DOWN by the capital ratio: half the capital → half the size', () => {
    // followerCapital = 5,000 USDC = half the baseline → 3,000 → 1,500 (floor of 3000*5000/10000).
    expect(scaleBuyAmount(3000_000000n, 5_000_000000n, BASELINE)).toEqual({
      amountIn: 1500_000000n,
      capped: false,
    });
  });

  it('is DETERMINISTIC: calling twice with identical inputs returns byte-identical bigints (no float drift)', () => {
    const a = scaleBuyAmount(2718_281828n, 3_141_592653n, BASELINE);
    const b = scaleBuyAmount(2718_281828n, 3_141_592653n, BASELINE);
    expect(a).toEqual(b);
    // the amount is an exact bigint, never a float or a rounded value:
    expect(typeof a.amountIn).toBe('bigint');
    expect(a.amountIn).toBe((2718_281828n * 3_141_592653n) / BASELINE);
  });

  it('FLOORS via BigInt division (never rounds up): scaleBuyAmount(1, 1, 3) === 0', () => {
    // 1 * 1 / 3 = 0.333… → floors to 0n; capital (1n) is not exceeded → not capped.
    expect(scaleBuyAmount(1n, 1n, 3n)).toEqual({ amountIn: 0n, capped: false });
  });

  it('CLAMPS to committed capital and sets capped=true: a mirrored BUY never exceeds the follower capital', () => {
    // sourceAmountIn=20,000 USDC at 5,000 capital → raw 10,000 USDC > capital → clamp to 5,000, capped.
    const r = scaleBuyAmount(20_000_000000n, 5_000_000000n, BASELINE);
    expect(r.amountIn).toBe(5_000_000000n); // exactly the committed capital, never more
    expect(r.capped).toBe(true);
  });

  it('does NOT clamp when the scaled amount equals capital exactly (boundary: == is not >)', () => {
    // raw = baseline*capital/baseline = capital exactly → at the cap, but not over it → not capped.
    const r = scaleBuyAmount(BASELINE, 4_000_000000n, BASELINE);
    expect(r.amountIn).toBe(4_000_000000n);
    expect(r.capped).toBe(false);
  });
});
