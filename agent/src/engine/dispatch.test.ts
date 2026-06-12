// src/engine/dispatch.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the PURE SELL no-op guard (D-51). `sellAmountOrSkip` lands in
//  `src/engine/dispatch.ts` in Plan 02-05, which turns this spec GREEN. Until then it is RED ONLY
//  because the import cannot resolve — the correct Wave-0 state.
//
//  D-51 idempotent SELL no-op: a SELL flat-sells 100% of the follower's on-chain balance, but a
//  zero or DUST balance must return a graceful no-op skip (null), NOT attempt a swap. This makes a
//  SELL re-fire safe (re-selling a zero/dust balance is a no-op), which is what lets the engine be
//  conservative on the cursor for BUYs (D-61) while tolerating SELL replays.
//
//  dustFloor = 10n ** BigInt(baseDecimals) (one whole base token). held <= 0 || held < dustFloor → null.
//  All amounts are raw base units (bigint) — NO parseUnits, NO floats.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest';
import { sellAmountOrSkip } from './dispatch';

describe('sellAmountOrSkip — SELL zero/dust no-op guard (D-51, pure)', () => {
  it('returns null for a ZERO balance (no-op skip, not a swap)', () => {
    expect(sellAmountOrSkip(0n, 18)).toBeNull();
  });

  it('returns null for a DUST balance below the 1-whole-token floor (0.5 token at 18 dec)', () => {
    // 0.5 * 10^18 = 5e17 < dustFloor (10^18) → skip.
    expect(sellAmountOrSkip(5n * 10n ** 17n, 18)).toBeNull();
  });

  it('returns null at exactly one wei below the dust floor (boundary: < floor skips)', () => {
    const dustFloor = 10n ** 18n;
    expect(sellAmountOrSkip(dustFloor - 1n, 18)).toBeNull();
  });

  it('sells 100% of a balance AT the dust floor (boundary: == floor is sellable)', () => {
    const dustFloor = 10n ** 18n;
    expect(sellAmountOrSkip(dustFloor, 18)).toBe(dustFloor);
  });

  it('sells 100% of a comfortable balance (3 whole tokens at 18 dec)', () => {
    expect(sellAmountOrSkip(3n * 10n ** 18n, 18)).toBe(3n * 10n ** 18n);
  });

  it('respects the decimals argument: the dust floor scales with baseDecimals (6-dec token)', () => {
    // For a 6-dec token the floor is 10^6 (one whole token). 999_999 (0.999999) → skip; 10^6 → sell.
    expect(sellAmountOrSkip(999_999n, 6)).toBeNull();
    expect(sellAmountOrSkip(1_000_000n, 6)).toBe(1_000_000n);
  });
});
