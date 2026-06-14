// src/chain/reputation.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Wave-0 RED spec for the reproducible feedbackHash (Plan 03-04 → src/chain/reputation.ts).
//  D-88: feedbackHash = keccak256(encodeAbiParameters(SCHEMA, values)) over the canonical round-trip
//  tuple with FIXED field ordering/types, so ANY verifier recomputing it from the on-chain data gets the
//  IDENTICAL hash (the Touchstone reasoningHash discipline). The hash binds a reputation point to a
//  specific, un-alterable on-chain trade.
//
//  THE D-89 VERIFIER DISCIPLINE (T-03-02): this test does NOT import a pre-baked hash constant from the
//  implementation — it RECOMPUTES the expected hash INDEPENDENTLY with viem
//  `keccak256(encodeAbiParameters(SCHEMA, ...))` from the same FEEDBACK_HASH_SCHEMA, then asserts the
//  imported `feedbackHash(...)` equals it. That proves the impl uses the SAME canonical encoding any
//  verifier (a judge recomputing from on-chain data) would — not merely that it equals itself.
//
//  WHY LAZY IMPORT: `./reputation` does NOT exist yet (lands in 03-04). A STATIC top-level import of the
//  unwritten module crashes this file's collection at load; resolving it LAZILY inside each `it`
//  (`await import('./reputation')`) keeps the file collectible so the 119+ existing tests stay green —
//  the ONLY failure is module resolution (`Failed to load url ./reputation`), the correct Wave-0 RED.
//  NOTE: viem (keccak256/encodeAbiParameters) IS a real installed dependency, so importing it statically
//  at top level is fine — only the not-yet-written ./reputation module is lazy-loaded.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect } from 'vitest';
import { keccak256, encodeAbiParameters, type Hex } from 'viem';

/**
 * The canonical feedbackHash schema (D-88) — field order + types VERBATIM from 03-RESEARCH Pattern 2.
 * The test declares it INLINE (not imported from the impl) so the assertion is an INDEPENDENT recompute,
 * the verifier discipline: writer and verifier must agree on this exact encoding or the drill-down proof
 * (D-89) fails. The implementation in 03-04 MUST use this identical schema.
 */
const FEEDBACK_HASH_SCHEMA = [
  { name: 'follower', type: 'address' },
  { name: 'sourceId', type: 'uint256' },
  { name: 'signalId', type: 'uint256' },
  { name: 'realizedPnlBps', type: 'int256' },
  { name: 'buyTx', type: 'bytes32' },
  { name: 'sellTx', type: 'bytes32' },
] as const;

interface FeedbackHashInput {
  follower: `0x${string}`;
  sourceId: bigint;
  signalId: bigint;
  realizedPnlBps: bigint;
  buyTx: `0x${string}`;
  sellTx: `0x${string}`;
}

/** The INDEPENDENT recompute (what any verifier runs). Mirrors the 03-04 impl byte-for-byte by schema. */
function expectedHash(p: FeedbackHashInput): Hex {
  return keccak256(
    encodeAbiParameters(FEEDBACK_HASH_SCHEMA, [
      p.follower,
      p.sourceId,
      p.signalId,
      p.realizedPnlBps,
      p.buyTx,
      p.sellTx,
    ]),
  );
}

/**
 * Lazily load the not-yet-written 03-04 module. Dynamic import (rather than a static top-level import of
 * the unwritten `./reputation` MODULE) keeps this file collectible so the existing 119+ tests stay green;
 * each `it` awaiting this loader is RED until 03-04 lands (the Wave-0 state).
 */
async function loadReputation(): Promise<{ feedbackHash: (p: FeedbackHashInput) => `0x${string}` }> {
  const mod = await import('./reputation');
  return { feedbackHash: (mod as Record<string, unknown>).feedbackHash as never };
}

// The pinned fixture: a real demo-follower EOA, sourceId 147 (agentId), a NEGATIVE realized return
// (-325 bps = -3.25%, exercising D-78 inside the hash), and two DISTINCT 32-byte tx-hash literals.
const FIXTURE: FeedbackHashInput = {
  follower: '0x28071D753010D01E1E4F1b9b98585520fD316675',
  sourceId: 147n,
  signalId: 42n,
  realizedPnlBps: -325n,
  buyTx: ('0x' + 'ab'.repeat(32)) as `0x${string}`,
  sellTx: ('0x' + 'cd'.repeat(32)) as `0x${string}`,
};

describe('feedbackHash — reproducible canonical commitment (D-88)', () => {
  it('is REPRODUCIBLE: identical inputs yield the identical hash', async () => {
    const { feedbackHash } = await loadReputation(); // RED until 03-04
    expect(feedbackHash(FIXTURE)).toBe(feedbackHash(FIXTURE));
  });

  it('matches an INDEPENDENT viem recompute over the pinned fixture (verifier discipline, D-88/D-89)', async () => {
    const { feedbackHash } = await loadReputation(); // RED until 03-04
    // The impl's hash MUST equal what a judge recomputes from (follower, 147, signalId, pnlBps, buyTx, sellTx)
    // using keccak256(encodeAbiParameters(SCHEMA, ...)) — proving the same canonical encoding (T-03-02).
    expect(feedbackHash(FIXTURE)).toBe(expectedHash(FIXTURE));
  });

  it('is COLLISION-resistant: changing a SINGLE field (signalId 42 → 43) changes the hash', async () => {
    const { feedbackHash } = await loadReputation(); // RED until 03-04
    const mutated: FeedbackHashInput = { ...FIXTURE, signalId: 43n };
    expect(feedbackHash(mutated)).not.toBe(feedbackHash(FIXTURE));
    // and the mutated hash still tracks the independent recompute (no schema drift on the changed field):
    expect(feedbackHash(mutated)).toBe(expectedHash(mutated));
  });

  it('a SIGN flip on realizedPnlBps (-325 → +325) changes the hash (signed int256 encoding, D-78)', async () => {
    const { feedbackHash } = await loadReputation(); // RED until 03-04
    const flipped: FeedbackHashInput = { ...FIXTURE, realizedPnlBps: 325n };
    expect(feedbackHash(flipped)).not.toBe(feedbackHash(FIXTURE));
    expect(feedbackHash(flipped)).toBe(expectedHash(flipped));
  });
});
