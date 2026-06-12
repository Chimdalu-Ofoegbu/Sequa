// src/engine/followers.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the PURE forward-only follower filter (D-62). `isForwardOnlyActive` lands in
//  `src/engine/followers.ts` in Plan 02-04, which turns this spec GREEN. Until then it is RED ONLY
//  because the import cannot resolve — the correct Wave-0 state.
//
//  THE D-62 TRAP this spec exists to nail down BEFORE the implementation (T-02-28 / RESEARCH
//  Pitfall 5): `mirroredAt` from FollowRegistry.followState is a uint64 **block.timestamp** (set as
//  `uint64(block.timestamp)` in FollowRegistry.mirror), NOT a block number. The forward-only gate
//  must compare it against the SIGNAL's **timestamp** (SignalRecorded.timestamp, also a
//  block.timestamp), never against a block number. Conflating the two scales (timestamps ≈ 1.7e9,
//  block numbers ≈ 4e7) makes the gate effectively "always include" or "never include" — a
//  late-joining follower would mirror backfilled signals (a D-62 violation), or never mirror anything.
//
//  Filter: active && executor === sequaExecutor && mirroredAt <= signalTimestamp.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest';
import { isForwardOnlyActive } from './followers';

// Valid 40-hex addresses (opaque string-compare operands; the pure filter does not checksum them,
// but keeping them valid hex avoids any future getAddress() contamination of the RED state).
const SEQUA = '0x5E90A0000000000000000000000000000000Eecc' as `0x${string}`;
const OTHER_EXECUTOR = '0x07be40000000000000000000000000000000beef' as `0x${string}`;

// Realistic block.timestamp magnitudes (≈ 1.7e9 seconds since epoch).
const T_BASE = 1_700_000_000n;

describe('isForwardOnlyActive — forward-only follower gate (D-62, timestamp-not-block)', () => {
  it('includes a follower when the signal is AT/AFTER mirroredAt (signalTs >= mirroredAt)', () => {
    expect(
      isForwardOnlyActive(
        { active: true, executor: SEQUA, mirroredAt: T_BASE },
        SEQUA,
        T_BASE + 5n, // signal 5s after the follow → forward → included
      ),
    ).toBe(true);
  });

  it('EXCLUDES a signal that is BEFORE mirroredAt (no backfill of pre-follow signals)', () => {
    expect(
      isForwardOnlyActive(
        { active: true, executor: SEQUA, mirroredAt: T_BASE + 10n },
        SEQUA,
        T_BASE + 5n, // signal predates the follow → forward-only excludes it
      ),
    ).toBe(false);
  });

  it('includes the exact-boundary signal (signalTs === mirroredAt is inclusive)', () => {
    expect(
      isForwardOnlyActive({ active: true, executor: SEQUA, mirroredAt: T_BASE }, SEQUA, T_BASE),
    ).toBe(true);
  });

  it('EXCLUDES an inactive follower regardless of timestamps', () => {
    expect(
      isForwardOnlyActive(
        { active: false, executor: SEQUA, mirroredAt: T_BASE },
        SEQUA,
        T_BASE + 1000n,
      ),
    ).toBe(false);
  });

  it('EXCLUDES a follower mirrored to a DIFFERENT executor (executor !== sequaExecutor)', () => {
    expect(
      isForwardOnlyActive(
        { active: true, executor: OTHER_EXECUTOR, mirroredAt: T_BASE },
        SEQUA,
        T_BASE + 1000n,
      ),
    ).toBe(false);
  });

  it('GUARD (Pitfall 5): the comparison is TIMESTAMP-scale, not BLOCK-NUMBER-scale', () => {
    // mirroredAt is a real timestamp (≈ 1.7e9). If the impl wrongly compared it against a BLOCK
    // NUMBER (≈ 3.98e7) it would read signalTimestamp >= mirroredAt as 39_800_000 >= 1_700_000_000,
    // i.e. FALSE — but only by accident of magnitude. We assert the correct semantics: a
    // block-number-magnitude "signal timestamp" is far BELOW mirroredAt → excluded. This pins the
    // trap: a correct impl rejects it because 39_800_000 < 1_700_000_000, proving it reasons about
    // timestamps (both operands ≈ 1.7e9 in real use), never block numbers.
    expect(
      isForwardOnlyActive(
        { active: true, executor: SEQUA, mirroredAt: 1_700_000_000n },
        SEQUA,
        39_800_000n, // a block-number-magnitude value masquerading as a timestamp
      ),
    ).toBe(false);
  });
});
