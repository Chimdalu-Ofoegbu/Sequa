// src/engine/feedback.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the PURE realized-PnL primitive (Plan 03-03 → src/engine/feedback.ts).
//  This pins the OBSERVABLE behavior the GREEN implementation must satisfy BEFORE it is written:
//    - D-77/D-79 : realizedPnlBps over a CLOSED portion against the WEIGHTED entry cost-basis.
//    - D-78      : NEGATIVE pnlBps for a losing round-trip (signed — losers drag the mean down).
//    - D-73      : a stable, per-(follower, closeSellSignalId) idempotency key (positionKey).
//
//  WHY LAZY IMPORT (load-bearing — the 02-02 Rule-3 discipline, see STATE.md):
//    `src/engine/feedback.ts` does NOT exist yet (it lands in Plan 03-03). A STATIC top-level
//    `import { realizedPnlBps } from './feedback'` of a not-yet-created MODULE crashes the ENTIRE
//    file's collection at load — which, with vitest's shared collection, can red sibling files and
//    take the 119+ pre-existing green tests down. Resolving it LAZILY with `await import('./feedback')`
//    INSIDE each `it` keeps this file collectible: the ONLY failure is module resolution
//    (`Failed to load url ./feedback`), scoping the RED to exactly this Wave-0 scaffold.
//
//  ENCODING NOTE (03-RESEARCH §"valueDecimals encoding"): with valueDecimals=4, the raw signed bps
//  integer IS the on-chain `value` (bps and 1e-4 fixed-point coincide numerically). USDC is 6-dec, so
//  whole-USDC fixtures multiply by 1_000000n. realizedPnlBps does ONLY the signed-bps arithmetic over
//  the (entryUsdc, exitUsdc) it is HANDED — the reconciler (03-05) is the caller that prorates the
//  weighted entry to the base quantity sold for a partial close (D-79); see the partial-close case.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest';

/**
 * Lazily load the not-yet-written 03-03 module. Resolving it via dynamic import (rather than a static
 * top-level import of the unwritten `./feedback` MODULE) keeps this file collectible so the existing
 * 119+ tests stay green; each `it` awaiting this loader is RED until 03-03 lands (the Wave-0 state).
 */
async function loadFeedback(): Promise<{
  realizedPnlBps: (p: { entryUsdc: bigint; exitUsdc: bigint }) => bigint;
  positionKey: (follower: `0x${string}`, closeSellSignalId: bigint) => string;
}> {
  const mod = await import('./feedback');
  return {
    realizedPnlBps: (mod as Record<string, unknown>).realizedPnlBps as never,
    positionKey: (mod as Record<string, unknown>).positionKey as never,
  };
}

// A real demo-follower EOA literal (the impl checksums via viem getAddress; the test may pass plain hex).
const FOLLOWER = '0x28071D753010D01E1E4F1b9b98585520fD316675' as const;
const OTHER_FOLLOWER = '0x000000000000000000000000000000000000A001' as const;

describe('realizedPnlBps — signed realized return over a closed portion (D-77/D-78/D-79)', () => {
  it('returns +1000 bps (+10.00%) on a winning round-trip (entry 1000 USDC → exit 1100 USDC)', async () => {
    const { realizedPnlBps } = await loadFeedback(); // RED until 03-03
    // ((1_100_000000 - 1_000_000000) * 10000) / 1_000_000000 = 1000n bps = +10.00%.
    expect(realizedPnlBps({ entryUsdc: 1_000_000000n, exitUsdc: 1_100_000000n })).toBe(1000n);
  });

  it('returns -500 bps (-5.00%) on a LOSING round-trip — negatives are allowed and required (D-78)', async () => {
    const { realizedPnlBps } = await loadFeedback(); // RED until 03-03
    // ((950_000000 - 1_000_000000) * 10000) / 1_000_000000 = -500n bps. Losers drag the mean down:
    // an implementation that clamps at 0 ("up-only" dishonest score) MUST fail this assertion (T-03-01).
    expect(realizedPnlBps({ entryUsdc: 1_000_000000n, exitUsdc: 950_000000n })).toBe(-500n);
  });

  it('computes pnlBps against the PRORATED weighted entry for a PARTIAL multi-sell close (D-79)', async () => {
    const { realizedPnlBps } = await loadFeedback(); // RED until 03-03
    // A position with a WEIGHTED entry over two BUY legs — 600 USDC @ legA + 400 USDC @ legB = 1000 USDC
    // for the full base qty — is closed for HALF the base. The CALLER (the reconciler, 03-05) prorates
    // the weighted entry to the base quantity sold and passes entryUsdc FOR THE PORTION = 500 USDC.
    // feedback.ts only does the signed-bps arithmetic over the (entryUsdc, exitUsdc) it is handed:
    // exit 550 USDC on a 500-USDC prorated entry → ((550 - 500) * 10000) / 500 = +1000n bps (+10.00%).
    const proratedEntryUsdc = 500_000000n; // half of the weighted 1000-USDC entry (the closed portion)
    const exitUsdc = 550_000000n;
    expect(realizedPnlBps({ entryUsdc: proratedEntryUsdc, exitUsdc })).toBe(1000n);
  });

  it('a flat (break-even) close yields 0 bps', async () => {
    const { realizedPnlBps } = await loadFeedback(); // RED until 03-03
    expect(realizedPnlBps({ entryUsdc: 1_000_000000n, exitUsdc: 1_000_000000n })).toBe(0n);
  });
});

describe('positionKey — stable per-(follower, closeSellSignalId) idempotency key (D-73)', () => {
  it('is STABLE: identical (follower, closeSellSignalId) yields the identical key', async () => {
    const { positionKey } = await loadFeedback(); // RED until 03-03
    expect(positionKey(FOLLOWER, 42n)).toBe(positionKey(FOLLOWER, 42n));
  });

  it('is DISTINCT for a different signalId (same follower)', async () => {
    const { positionKey } = await loadFeedback(); // RED until 03-03
    expect(positionKey(FOLLOWER, 42n)).not.toBe(positionKey(FOLLOWER, 43n));
  });

  it('is DISTINCT for a different follower (same signalId)', async () => {
    const { positionKey } = await loadFeedback(); // RED until 03-03
    expect(positionKey(FOLLOWER, 42n)).not.toBe(positionKey(OTHER_FOLLOWER, 42n));
  });
});
