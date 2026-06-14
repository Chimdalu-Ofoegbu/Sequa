---
phase: 03-erc-8004-reputation
plan: 05
subsystem: testing
tags: [reconciler, cost-basis, realized-pnl, erc-8004, reputation, vitest, viem]

# Dependency graph
requires:
  - phase: 03-01
    provides: the RED `report.realized` reconcile.test.ts spec (the byte-for-byte shape this plan turns GREEN)
  - phase: 03-03
    provides: the pure `realizedPnlBps` signed-bps function (imported, never reimplemented — D-80)
  - phase: 02-07
    provides: the `classifyFollowerSwaps` per-follower classifier this plan extends IN PLACE
provides:
  - "FollowerReport.realized: RealizedRecord[] — one weighted-entry realized record per matched close SELL (D-79/D-80)"
  - "SettledSwap.amountOut + txHash — the exit/entry proceeds + the D-88 buyTx/sellTx provenance"
  - "the data 03-06's giveFeedback runbook consumes to fire feedback ONLY on realized closes (D-72/D-81)"
affects: [03-06, phase-04-frontend]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Slot-remembers-its-swap: the swap-index slot value widened from { used } to { used, swap } so the matched BUY/SELL branch reads the follower's REAL settled amounts (D-77), consumption logic unchanged"
    - "Per-base weighted cost-basis Map accumulated over BUYs, prorated + decremented on each close SELL (D-79 partial-close)"
    - "Optional widening fields (amountOut?/txHash?) keep the un-widened swap() test fixtures type-valid + the pure buckets untouched"

key-files:
  created: []
  modified:
    - agent/scripts/reconcile.ts

key-decisions:
  - "amountOut/txHash made OPTIONAL on SettledSwap (not required) — keeps the test's un-widened swap() helper type-valid + tsc clean WITHOUT editing the owned test file; only the realized branch reads them, and only when present"
  - "realizedPnlBps IMPORTED from src/engine/feedback (D-80 same-code); the acceptance grep `function realizedPnlBps` = 0 in reconcile.ts"
  - "Capped BUYs STILL accrue cost-basis (the follower really holds that clamped base) — the realized close prorates against the real settled entry, not the expected scale"
  - "The realized array is surfaced (a count in the follower JSON line + the --assert pass log) but NEVER affects the orphan-only D-40/D-65 gate"

patterns-established:
  - "Pattern: extend-in-place over parallel-ledger — the cost-basis reuses the existing matched/capped BUY + matched close SELL slots, no second pairing pass (D-80 forbids a parallel ledger)"
  - "Pattern: BUY-only position → empty realized (D-81 unrealized → no feedback); a close with no prior basis emits nothing"

requirements-completed: [REQ-04]

# Metrics
duration: 9min
completed: 2026-06-14
---

# Phase 3 Plan 05: Reconciler Realized-Records Extension Summary

**Extended `classifyFollowerSwaps` in place to track per-follower per-base weighted entry cost-basis and emit one signed `realizedPnlBps` record per matched close SELL (D-79/D-80), turning the final 3 RED `report.realized` cases GREEN → full agent suite 169/0.**

## Performance

- **Duration:** ~9 min
- **Started:** 2026-06-14T05:52:49Z
- **Completed:** 2026-06-14T06:02:05Z
- **Tasks:** 2 (plus one additive CLI-surfacing commit)
- **Files modified:** 1 (`agent/scripts/reconcile.ts`)

## Accomplishments

- `SettledSwap` widened with optional `amountOut` (the |negative Swap leg| = exit/entry proceeds) + `txHash`; `fetchOperatorSwaps` now captures the negative leg as `amountOut` and `log.transactionHash` as `txHash` (the ONLY chain-I/O change — the pure classifier consumes the richer struct).
- `classifyFollowerSwaps` extended IN PLACE: a per-base-token weighted cost-basis `Map` accrues over matched/capped BUYs (using the follower's REAL settled amountIn/amountOut, D-77), and each matched close SELL prorates the weighted entry to the base qty sold (D-79), computes the SIGNED `realizedPnlBps` via the IMPORTED `src/engine/feedback` function (D-80), emits one `RealizedRecord { follower, signalId, realizedPnlBps, buyTx, sellTx, entryUsdc, exitUsdc }`, then decrements the basis.
- `FollowerReport` gained `realized: RealizedRecord[]`; a BUY-only position emits NONE (D-81 unrealized → no feedback); a close with no prior basis emits NONE.
- All prior buckets (matched/capped/zero-noop/skip/orphan/**mirrored-invalidated**) + the D-40/D-65 orphan-only `--assert` gate are byte-identical; the realized count is surfaced but never gated.
- Full agent suite **169/169 GREEN** (was 166/3), `tsc --noEmit` EXIT 0, zero regression.

## Task Commits

1. **Task 1: Extend SettledSwap + fetchOperatorSwaps (amountOut + txHash)** — `5e9e970` (feat)
2. **Task 2: Extend classifyFollowerSwaps + FollowerReport (weighted-entry realized records)** — `5e874e6` (feat)
3. **CLI surfacing: realized count in follower JSON line + --assert pass log** — `a75135e` (feat, additive)

**Plan metadata:** _(final docs commit — SUMMARY + STATE + ROADMAP)_

## Files Created/Modified

- `agent/scripts/reconcile.ts` — widened `SettledSwap` (+amountOut/txHash), `fetchOperatorSwaps` (capture negative leg + tx hash), added `RealizedRecord` interface + `FollowerReport.realized`, instrumented the matched/capped BUY branch (accrue basis) + the matched close SELL branch (prorate → import realizedPnlBps → emit → decrement), imported `realizedPnlBps` from `../src/engine/feedback`, and surfaced the realized count in the CLI render.

## Decisions Made

- **Optional widening fields.** `amountOut`/`txHash` are OPTIONAL on `SettledSwap` rather than required. Making them required broke the test's un-widened `swap()` helper (`error TS2739: missing amountOut, txHash`) — and the constraint was to touch ONLY `reconcile.ts`. Optional fields keep the helper type-valid, keep `tsc` clean without editing the owned test file, and are read only on the realized branch (and only when present). The test's local `RealizedSettledSwap extends SettledSwap { amountOut: bigint; txHash: Hex }` narrows them to required, which is valid TS over an optional base.
- **Capped BUYs accrue basis.** A clamped-to-capital BUY still represents base the follower really holds, so it accrues cost-basis; the close prorates against the follower's actual settled entry (D-77), not the expected scale.
- **Surfaced, never gated.** The realized count appears in the follower JSON line + the `reconcile_assert_passed` log, but the `--assert` gate keys on `orphan` only — exactly as the D-40/D-65 gate did.

## Deviations from Plan

None requiring a deviation rule. The plan's cited line numbers were stale (post-hardening shift, flagged in the prompt); I located the real anchors by reading the current `reconcile.ts` and preserved the committed `mirrored-invalidated` class + `mirroredInvalidated` counter + `followerMirrored` split intact. The two in-scope, non-behavioral adjustments below were the plan's own intent:

1. **Optional vs required widening fields** (decision above) — the type-honest way to keep the owned test file untouched and `tsc` green; the realized branch guards on presence.
2. **Comment reword to satisfy the AC grep** — my D-80 import comment originally contained the literal phrase `function realizedPnlBps` (describing the rule), which would have made the acceptance grep (`function realizedPnlBps` must be 0) a false positive. Reworded the comment; the grep is now genuinely 0 (same discipline as 02-03/02-04/03-03's cosmetic AC-grep rewords). No code changed.

## Issues Encountered

- One tsc breakage when the widening fields were first made required (the test's `swap()` helper returned only 4 fields). Resolved by making the two new fields optional (decision above) — `tsc` EXIT 0, all 21 prior buckets stay green, the 3 realized cases go green.

## User Setup Required

None — no external service configuration required.

## Next Phase Readiness

- `report.realized` is now the live data source 03-06's `giveFeedback` runbook consumes: each record carries the close SELL `signalId`, the signed `realizedPnlBps` (the int128 `value` @ valueDecimals=4), and the `buyTx`/`sellTx` pair the D-88 `feedbackHash` binds. The full reputation accrual loop (feedbackGuard check-before-send → `giveFeedback` → `markFedBack` record-after-receipt → D-89 once-through verify) is unblocked for 03-06, which completes REQ-04.
- Phase 4's leaderboard "Verify" reuses the same classifier; the realized records give it the per-follower realized P&L behind `getReputationSummary`'s mean.

## Self-Check: PASSED

- FOUND: `.planning/phases/03-erc-8004-reputation/03-05-SUMMARY.md`
- FOUND: `agent/scripts/reconcile.ts`
- FOUND commit `5e9e970` (Task 1: SettledSwap amountOut + txHash)
- FOUND commit `5e874e6` (Task 2: weighted-entry realized records)
- FOUND commit `a75135e` (CLI realized-count surfacing)
- Full agent suite 169/169 GREEN; `tsc --noEmit` EXIT 0; `function realizedPnlBps` grep in reconcile.ts = 0 (imported, not reimplemented).

---
*Phase: 03-erc-8004-reputation*
*Completed: 2026-06-14*
