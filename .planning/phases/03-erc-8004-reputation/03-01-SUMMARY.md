---
phase: 03-erc-8004-reputation
plan: 01
subsystem: testing
tags: [vitest, erc-8004, reputation, feedbackHash, realizedPnlBps, idempotency, viem, keccak256, reconciler, RED-scaffold]

# Dependency graph
requires:
  - phase: 02-mirror-execution
    provides: "classifyFollowerSwaps (the per-follower reconciler classifier + FollowerReport/SettledSwap surfaces this plan's D-80 spec extends) + scaleBuyAmount (the pure BUY scaler the realized-records fixtures size their entry leg with)"
  - phase: 01-source-signals
    provides: "the lazy-import RED discipline (cursor.test.ts tmpdir pattern, reconcile.test.ts sig()/swap() fixtures) these specs mirror"
provides:
  - "RED spec for realizedPnlBps (signed exit-vs-entry bps incl. D-78 negative + D-79 prorated partial close) + positionKey idempotency-key derivation (agent/src/engine/feedback.test.ts)"
  - "RED spec for feedbackGuard hasFedBack/markFedBack per-(follower, position) idempotency over os.tmpdir() (agent/src/store/feedbackGuard.test.ts)"
  - "RED spec for the reproducible feedbackHash with an INDEPENDENT viem keccak256(encodeAbiParameters(SCHEMA,...)) recompute over a pinned fixture (agent/src/chain/reputation.test.ts)"
  - "EXTENDED reconcile.test.ts asserting the D-80 per-position realized-records bucket (report.realized) on a scaled BUY->SELL round-trip, with the 21 existing buckets unchanged"
affects: [03-02, 03-03, 03-04, 03-05, erc-8004-reputation, feedback, reputation, reconciler-extension]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Wave-0 RED-only scaffold via lazy `await import('./module')` inside each `it` — a static top-level import of a not-yet-written module crashes collection and reds pre-existing green tests (the 02-02 Rule-3 discipline); the lazy import scopes the RED to exactly the new specs"
    - "Verifier-discipline hashing test: the spec RECOMPUTES the expected hash independently with viem keccak256(encodeAbiParameters(SCHEMA,...)) from a locally-declared canonical schema, then asserts the impl equals it — proving the impl uses the same encoding any judge would (not merely that it equals itself)"
    - "Locally-declared widened fixture/return types (RealizedSettledSwap, FollowerReportWithRealized) in the test keep the tsc RED surface to exactly the genuine Cannot-find-module errors — no spurious type/cast noise when extending a not-yet-widened interface"

key-files:
  created:
    - agent/src/engine/feedback.test.ts
    - agent/src/store/feedbackGuard.test.ts
    - agent/src/chain/reputation.test.ts
  modified:
    - agent/test/reconcile.test.ts

key-decisions:
  - "positionKey signature pinned to (follower, closeSellSignalId) per RESEARCH Open-Q1 recommendation (one giveFeedback per realized close-SELL, keyed by (follower, closeSellSignalId)) — resolves the D-79/D-73 partial-close idempotency interaction"
  - "feedbackHash test recomputes the hash inline with viem rather than asserting against a baked constant — the impl (03-04) must match a verifier's independent recompute, not a magic value"
  - "reconcile.test.ts D-80 fixtures size the follower's entry BUY leg with the SCALED amount (scaleBuyAmount(1000,5000,10000)=500 USDC), not the source amount — so realizedPnlBps is computed from the follower's ACTUAL settled prices (D-77) and the existing matched/orphan buckets stay byte-identical"

patterns-established:
  - "Lazy-import RED discipline keeps the full suite collectible: 151 pre-existing tests stay green while the new scaffolds are RED only on module-not-found"
  - "Independent-recompute hashing assertion (verifier discipline) for any reproducible on-chain commitment"

requirements-completed: []  # REQ-04 stays Pending — RED specs do not deliver the requirement; it completes when 03-03/03-04/03-05 turn them GREEN.

# Metrics
duration: ~14min
completed: 2026-06-14
---

# Phase 3 Plan 01: Wave-0 reputation RED scaffolds Summary

**3 RED vitest specs (realizedPnlBps + positionKey, feedbackGuard idempotency, reproducible feedbackHash) plus a D-80 realized-records extension to reconcile.test.ts — all RED by design against unwritten 03-03/03-04/03-05 modules, with the 151-test prior suite fully green.**

## Performance

- **Duration:** ~14 min
- **Started:** 2026-06-14T04:56Z (approx, session start)
- **Completed:** 2026-06-14T05:10Z
- **Tasks:** 2
- **Files modified:** 4 (3 created, 1 extended)

## Accomplishments

- **feedback.test.ts (D-77/D-78/D-79/D-73):** pins `realizedPnlBps` as signed exit-vs-entry bps — `+1000` (win), `-500` (D-78 NEGATIVE — an "up-only" clamp at 0 fails it, T-03-01), `0` (break-even), and a `+1000` PRORATED partial-close (D-79, the caller prorates the weighted entry; feedback.ts does only the signed-bps arithmetic). Pins `positionKey(follower, closeSellSignalId)` as stable + distinct across signalId and follower.
- **feedbackGuard.test.ts (D-73):** pins `hasFedBack`/`markFedBack` over `os.tmpdir()` — fresh=false, marked=true, re-marked idempotent (no throw, no dup slot), different-position=false (per-(follower, position), not per-follower). Never touches the real `feedback-guard.json` (T-03-03).
- **reputation.test.ts (D-88):** pins `feedbackHash` reproducibility AND matches an INDEPENDENT viem `keccak256(encodeAbiParameters(SCHEMA,...))` recompute over a pinned fixture (the D-89 verifier discipline, T-03-02), plus collision (signalId flip) + sign-flip (int256) smoke. Schema field order is verbatim from 03-RESEARCH Pattern 2.
- **reconcile.test.ts EXTENDED (D-80):** new `describe('extended classifier realized records (D-80)')` asserting one per-position realized record `{ follower, signalId(close SELL), realizedPnlBps, buyTx, sellTx }` on a scaled BUY→SELL round-trip (+1000 / -500 bps), and NO record for an unclosed BUY (D-81). The 21 pre-existing buckets stay byte-identical (additive extension).
- **Clean RED verified:** full `npx vitest run` → 151 passed / 18 failed; the 18 are exactly the new scaffolds. `tsc --noEmit` RED surface = exactly 3 `Cannot find module` errors (`./feedback`, `./feedbackGuard`, `./reputation`) — no spurious type noise, no pre-existing regression.

## Task Commits

Each task was committed atomically:

1. **Task 1: RED specs for feedback.ts (realizedPnlBps) + feedbackGuard.ts (idempotency)** — `b5b1d78` (test)
2. **Task 2: RED spec for reputation.ts (feedbackHash) + extend reconcile.test.ts (D-80 realized records)** — `1a10900` (test)

**Plan metadata:** committed with SUMMARY.md (docs: complete plan)

## Files Created/Modified

- `agent/src/engine/feedback.test.ts` (created) — RED spec for `realizedPnlBps` (signed bps incl. D-78 negative + D-79 prorated partial close) and `positionKey` idempotency-key derivation. Lazy `await import('./feedback')` (03-03 target).
- `agent/src/store/feedbackGuard.test.ts` (created) — RED spec for the `(follower, positionId)` idempotency guard over `os.tmpdir()`. Lazy `await import('./feedbackGuard')` (03-03 target).
- `agent/src/chain/reputation.test.ts` (created) — RED spec for the reproducible `feedbackHash`, asserting against an independent viem recompute. Lazy `await import('./reputation')` (03-04 target).
- `agent/test/reconcile.test.ts` (extended) — added the D-80 `realized records` bucket; reuses the file's `sig()`/`swap()`/`follower()` helpers + the lazy-import discipline; locally widens `SettledSwap`/`FollowerReport` so the spec parses before 03-05 widens the real interfaces.

## Decisions Made

- **positionKey = (follower, closeSellSignalId).** RESEARCH Open-Q1 flagged the D-79/D-73 partial-close interaction (one position may close across several SELLs). The plan's `<interfaces>` block fixes the signature to `positionKey(follower, closeSellSignalId)` — one `giveFeedback` per realized close-SELL — which the spec encodes. This is the natural fit for the reconciler's per-signal SELL matching and keeps each partial close honest.
- **feedbackHash test recomputes inline, not against a baked constant.** The assertion is `feedbackHash(FIXTURE) === keccak256(encodeAbiParameters(SCHEMA, ...))` computed in-test. This is the load-bearing D-88/D-89 verifier discipline: the impl must match what any judge recomputes from on-chain data, not a magic hex literal.
- **D-80 fixtures size the entry BUY with the SCALED amount.** The follower's mirrored BUY is scaled (`scaleBuyAmount(1000, 5000, 10000) = 500` USDC), so the realized record's `realizedPnlBps` is computed from the follower's ACTUAL settled amounts (entry 500 → exit 550 USDC = +1000 bps), per D-77 ("follower's actual mirrored execution prices, not the source's"). This also keeps the existing matched/orphan buckets byte-identical.

## Deviations from Plan

None — plan executed exactly as written.

The only mid-task correction was internal to Task 2 and was caught before commit, not a deviation from plan intent: the first draft of the D-80 round-trip fixture used the SOURCE BUY amount (1000 USDC) as the follower's settled entry leg, which the current scaled classifier correctly orphans (the follower's mirror is scaled to 500 USDC). Tracing the live classifier output showed `matched:1, orphan:1` instead of the intended `matched:2`. Corrected the fixture to the scaled 500-USDC entry leg so (a) the existing-bucket assertions pass against today's code, proving the D-80 extension is additive, and (b) `realizedPnlBps` is computed from the follower's actual settled amounts (D-77). The committed spec reflects the corrected, scaled fixture; the existing 21 buckets stay green and only `report.realized` is RED.

## Issues Encountered

- A tsx trace harness placed in `/tmp` could not resolve the `./scripts/reconcile` relative import (cwd reset between bash calls). Re-ran the trace from inside `agent/` with a temp file and cleaned it up — confirmed the current `classifyFollowerSwaps` output and corrected the D-80 fixture accordingly. No source change.

## User Setup Required

None — no external service configuration required. These are offline unit-test scaffolds (no chain I/O, no API key, no follower keys).

## Next Phase Readiness

- **Wave-1 GREEN plans are unblocked and have fixed contracts to build against:**
  - **03-03** implements `agent/src/engine/feedback.ts` (`realizedPnlBps`, `positionKey`) + `agent/src/store/feedbackGuard.ts` (`hasFedBack`, `markFedBack`) → turns `feedback.test.ts` (7) + `feedbackGuard.test.ts` (4) GREEN.
  - **03-04** implements `agent/src/chain/reputation.ts` (`feedbackHash` with the pinned FEEDBACK_HASH_SCHEMA) → turns `reputation.test.ts` (4) GREEN.
  - **03-05** extends `classifyFollowerSwaps` to widen `SettledSwap` (`amountOut` + `txHash`) and `FollowerReport` (`realized[]`), accumulating weighted entry cost-basis on the BUY and computing `realizedPnlBps` on the close → turns the 3 `reconcile.test.ts` D-80 cases GREEN.
- **REQ-04 stays Pending** — RED specs do not deliver the requirement; it completes when the Wave-1/2 GREEN plans + the live `giveFeedback` accrual loop land.
- No blockers. The full suite is collectible (no crashed collection); the RED set is exactly the 18 intended scaffolds.

## Self-Check: PASSED

- All 4 created/modified test files verified present on disk.
- Both task commits verified present in git history (`b5b1d78`, `1a10900`).
- Full suite: 151 pre-existing GREEN, 18 new RED (the intended Wave-0 scaffolds); zero pre-existing regression. tsc RED surface = exactly the 3 `Cannot find module` errors for `./feedback`/`./feedbackGuard`/`./reputation`.

---
*Phase: 03-erc-8004-reputation*
*Completed: 2026-06-14*
