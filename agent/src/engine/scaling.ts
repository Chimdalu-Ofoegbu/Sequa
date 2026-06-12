// engine/scaling.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  PURE proportional BUY scaling (D-50). The ONE place the engine sizes a mirrored BUY for a
//  follower. Turns the Plan 02-02 spec (src/engine/scaling.test.ts) GREEN.
//
//  D-50 invariants (T-02-27):
//    - Deterministic: integer (BigInt) math ONLY — NO float drift. The scaled amount feeds both the
//      on-chain executeTrade call AND the verifiability record, so a non-deterministic value would
//      silently mis-size every mirrored BUY. No float coercion, no decimal parsing — bigints only.
//    - Floor: BigInt division floors automatically (never rounds up).
//    - Clamp: a mirrored BUY must NEVER exceed the follower's committed capital → capped = true.
//
//  SELL has NO scaling (D-51) — this module is BUY-only. The reconciler's classifier (02-07) reuses
//  this function VERBATIM (it imports `../src/engine/scaling`), so it stays pure + dependency-free.
// ════════════════════════════════════════════════════════════════════════════════════════════════

/**
 * Scale a source BUY's `amountIn` down to a follower's committed capital, proportional to the
 * source's reference baseline. All amounts are raw on-chain base units (bigint); the BUY ratio is
 * computed in USDC 6-dec (D-64), so `sourceAmountIn`, `followerCapital`, and `sourceBaseline` are
 * all USDC-denominated raw units.
 *
 *   amountIn = floor(sourceAmountIn × followerCapital / sourceBaseline)   // BigInt division = floor (D-50)
 *
 * then clamped to `followerCapital` (capped = true) so a mirrored BUY never exceeds the committed
 * capital. The clamp is strict ( > , not >= ): a scaled amount that EQUALS the capital is at the cap
 * but not over it → NOT capped.
 */
export function scaleBuyAmount(
  sourceAmountIn: bigint,
  followerCapital: bigint,
  sourceBaseline: bigint,
): { amountIn: bigint; capped: boolean } {
  let amountIn = (sourceAmountIn * followerCapital) / sourceBaseline; // BigInt division = floor (D-50 round-down)
  let capped = false;
  if (amountIn > followerCapital) {
    amountIn = followerCapital; // clamp to committed capital — a mirrored BUY never exceeds it
    capped = true;
  }
  return { amountIn, capped };
}
