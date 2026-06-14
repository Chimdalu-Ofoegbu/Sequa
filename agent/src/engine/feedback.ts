// engine/feedback.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  PURE realized-PnL primitive + the off-chain idempotency KEY for the ERC-8004 feedback loop.
//  The ONE place the engine computes the honest signed return on a CLOSED round-trip and the ONE place
//  the (follower, close-SELL) key is shaped — imported VERBATIM by the reconciler's SELL-close branch
//  (Plan 03-05) and the D-89 verifier (Plan 03-06), the "same code, not reimplemented" discipline (D-80).
//
//  House style (match scaling.ts): BigInt-only — NO floating-point, NO decimal-string conversion, NO fs,
//  NO network, NO clock. Identical inputs → identical output. Turns the Plan 03-01 RED spec
//  (src/engine/feedback.test.ts) GREEN, including the NEGATIVE-pnl and partial-close cases.
//
//  ENCODING (03-RESEARCH §"valueDecimals encoding", D-77): the ReputationRegistry stores `value` as an
//  int128 at valueDecimals=4 — so the raw SIGNED bps integer IS the on-chain `value` verbatim (bps and
//  1e-4 fixed-point coincide numerically: -3.25% = -325 bps = value -325). No scaling games; the bps
//  integer (±~10000 ≪ 1e38) fits int128 trivially. realizedPnlBps returns that integer directly.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { getAddress } from 'viem';

/**
 * realizedPnlBps — the honest SIGNED realized return on a CLOSED portion, in basis points (D-77/D-78).
 *
 *   bps = ((exitUsdc - entryUsdc) * 10000) / entryUsdc      // signed BigInt division (truncates toward 0)
 *
 *   - profit (+10%):     entry 1000 USDC, exit 1100 USDC → +1000n bps.
 *   - loss   (-5%, D-78): entry 1000 USDC, exit  950 USDC →  -500n bps. NEGATIVES are REQUIRED — losers
 *     drag the mean down; an "up-only" implementation that clamps at 0 fails the 03-01 -500n assertion.
 *   - flat (break-even):  entry == exit → 0n bps.
 *
 *  Both amounts are the follower's ACTUAL settled USDC legs (net of fees/slippage, USDC 6-dec raw units),
 *  NOT source quotes — using quotes instead would misreport the honest return.
 *
 *  PARTIAL / MULTI-SELL CLOSE (D-79): this function does ONLY the (entryUsdc, exitUsdc) arithmetic. For a
 *  position closed in part, the CALLER (the reconciler, Plan 03-05) prorates the WEIGHTED entry cost-basis
 *  to the base quantity sold and passes that portion's entryUsdc — e.g. a 1000-USDC weighted entry closed
 *  for half passes entryUsdc=500 USDC, exit 550 USDC → +1000n bps. This module never sees the raw legs.
 *
 *  entryUsdc must be > 0 — a close with zero cost-basis is meaningless (division-by-zero / nonsense bps).
 */
export function realizedPnlBps(p: { entryUsdc: bigint; exitUsdc: bigint }): bigint {
  if (p.entryUsdc <= 0n) {
    throw new Error('realizedPnlBps: entryUsdc must be > 0 (a close needs a real cost-basis)');
  }
  return ((p.exitUsdc - p.entryUsdc) * 10000n) / p.entryUsdc; // signed bps == int128 giveFeedback `value` @ valueDecimals=4 (D-77)
}

/**
 * positionKey — the D-73 off-chain idempotency key: one giveFeedback per realized close-SELL, keyed by
 * `${checksummed(follower)}:${closeSellSignalId}`. giveFeedback has NO on-chain dedup (every call mints a
 * new feedbackIndex, VERIFIED in 03-RESEARCH), so this stable key is what the persisted feedbackGuard
 * checks before submitting. getAddress checksums the follower so the key is canonical regardless of the
 * input casing. A multi-sell partial close keys PER CLOSE EVENT (per close-SELL signalId), never collapsing
 * two distinct partials of the same position — resolves RESEARCH Open-Q1's D-79/D-73 interaction.
 *
 *   stable:   positionKey(f, 42n) === positionKey(f, 42n)
 *   distinct: positionKey(f, 42n) !== positionKey(f, 43n) (signalId) and !== positionKey(other, 42n).
 */
export function positionKey(follower: `0x${string}`, closeSellSignalId: bigint): string {
  return `${getAddress(follower)}:${closeSellSignalId.toString()}`;
}
