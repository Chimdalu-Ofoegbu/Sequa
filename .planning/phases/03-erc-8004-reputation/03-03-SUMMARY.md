---
phase: 03-erc-8004-reputation
plan: 03
subsystem: reputation
tags: [erc-8004, realized-pnl, idempotency, bigint, viem, atomic-write, tdd]

# Dependency graph
requires:
  - phase: 03-01
    provides: "RED specs feedback.test.ts + feedbackGuard.test.ts (the exact +1000/-500/0/prorated + fresh/marked/idempotent/different-position expectations this plan turns GREEN)"
  - phase: 02-04
    provides: "scaling.ts PURE-BigInt house style + cursor.ts atomic temp-then-renameSync + module-relative path pattern mirrored here"
  - phase: 03-02
    provides: "follower signing triple + reputationRegistryAbi (the chain layer the realized-pnl value feeds into via giveFeedback in 03-04)"
provides:
  - "realizedPnlBps — PURE signed-bps realized return over a closed portion (D-77/D-78/D-79), the raw int128 giveFeedback `value` at valueDecimals=4"
  - "positionKey(follower, closeSellSignalId) — stable per-(follower, close-SELL) idempotency key (D-73)"
  - "feedbackGuard hasFedBack/markFedBack — persisted atomic off-chain dedup the registry does not provide (D-73)"
affects: [03-04, 03-05, 03-06]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Realized PnL = signed BigInt bps over the follower's ACTUAL settled USDC legs; caller prorates the weighted entry for partial closes (single computation, two callers — reconciler 03-05 + verifier 03-06, D-80)"
    - "Off-chain idempotency guard mirrors cursor.ts EXACTLY: temp-then-renameSync atomic write, module-relative gitignored path, absent/corrupt → safe-default (empty map), never throws"

key-files:
  created:
    - agent/src/engine/feedback.ts
    - agent/src/store/feedbackGuard.ts
  modified:
    - agent/.gitignore

key-decisions:
  - "realizedPnlBps returns the raw SIGNED bps integer directly (no scaling) — bps and 1e-4 fixed-point coincide at valueDecimals=4, so the integer IS the on-chain int128 `value` (D-77)"
  - "entryUsdc <= 0 throws rather than returning a sentinel — a close with no cost-basis is meaningless and must fail loudly, never silently emit a garbage score"
  - "Partial/multi-sell-close proration is the CALLER's job (the reconciler passes the portion's prorated weighted entry); feedback.ts does ONLY the (entry, exit) arithmetic so the ONE pnl formula stays trivially testable and reused verbatim (D-79/D-80)"
  - "Guard key = `${checksummed(follower)}:${positionId}` (per-position, NOT per-follower) so distinct closed round-trips each accrue their own honest feedback while a re-run never double-submits (D-73)"
  - "Guard record carries ONLY { feedbackTx, feedbackHash, ts } — never key material; the file is gitignored local demo state (T-03-10/V7)"

patterns-established:
  - "Pattern: a PURE primitive (feedback.ts) and its persisted guard (feedbackGuard.ts) each live in ONE importable place so the reconciler + verifier reuse the same code rather than reimplement (D-80 same-code discipline)"
  - "Pattern: cross-plan TDD — the RED test commit lands in the Wave-0 scaffold plan (03-01), the GREEN feat commit lands in the Wave-2 implementation plan (03-03); the gate sequence spans plans but is intact in the log"

requirements-completed: [REQ-04]

# Metrics
duration: 5min
completed: 2026-06-14
---

# Phase 3 Plan 03: realizedPnlBps + feedback idempotency guard Summary

**The two PURE/persisted primitives the ERC-8004 feedback loop is built on — a SIGNED realized-PnL (losses go NEGATIVE, no up-only clamping) computed in BigInt over the follower's actual settled USDC legs, and an atomic off-chain (follower, position) dedup the registry has no on-chain equivalent for — both GREEN against the Plan 03-01 RED specs.**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-06-14T05:28:25Z
- **Completed:** 2026-06-14T05:33:08Z
- **Tasks:** 2 completed
- **Files modified:** 3 (2 created, 1 modified)

## Accomplishments

- **`realizedPnlBps` (PURE, signed, BigInt-only)** — `((exitUsdc - entryUsdc) * 10000n) / entryUsdc`. A losing round-trip yields a NEGATIVE bps (the -500n D-78 case passes — any "up-only" clamp at 0 fails it). The raw signed bps integer IS the on-chain int128 `value` at valueDecimals=4 (D-77), so no scaling games. The partial/multi-sell-close proration (D-79) is the caller's responsibility; this function does only the (entry, exit) arithmetic. `entryUsdc <= 0` throws.
- **`positionKey(follower, closeSellSignalId)`** — the stable D-73 idempotency key `${checksummed(follower)}:${signalId}`, distinct per signalId and per follower, keyed per close-SELL event (a multi-sell partial close never collapses distinct partials).
- **`feedbackGuard` (`hasFedBack`/`markFedBack`)** — the persisted off-chain dedup `giveFeedback` lacks on-chain (every call mints a new feedbackIndex). Atomic temp-then-`renameSync` write mirroring cursor.ts crash-safety; absent/corrupt file → "nothing fed back yet" (never throws); a 2nd mark is an idempotent no-op overwrite; the record stores ONLY public tx data, never a private key.
- **Test movement:** 162 passed / 7 RED (was 151 / 18 before this plan) = **+11 newly GREEN** (7 feedback + 4 feedbackGuard), **zero regressions** in the prior 151. The 7 remaining RED are exactly the still-future plans: 4 in `reputation.test.ts` (03-04) and 3 in the `reconcile.test.ts` realized-records bucket (03-05).

## Task Commits

Each task was committed atomically (the RED gate landed in Plan 03-01; these are the GREEN gates):

1. **Task 1: feedback.ts — realizedPnlBps + positionKey** — `9104791` (feat)
2. **Task 2: feedbackGuard.ts — persisted atomic idempotency guard** — `cdc1bd7` (feat)

**RED gate (Plan 03-01):** `b5b1d78` (test: feedback + guard specs) — the failing specs this plan turns GREEN.

_TDD note: this is a `type: tdd` plan whose RED `test(...)` commit lives in the Wave-0 scaffold plan (03-01, the codebase's cross-plan wave discipline) and whose GREEN `feat(...)` commits are above — the RED→GREEN gate sequence is intact across the two plans._

## Files Created/Modified

- `agent/src/engine/feedback.ts` (created, 60 lines) — PURE BigInt-only module: `realizedPnlBps` (signed, weighted-entry contract documented) + `positionKey`. No float, no fs, no network, no clock — matches scaling.ts house style.
- `agent/src/store/feedbackGuard.ts` (created, ~110 lines) — persisted (follower, position) idempotency guard: `hasFedBack`/`markFedBack`/`guardPath`, atomic temp-then-renameSync mirroring cursor.ts, checksummed-key, no key material.
- `agent/.gitignore` (modified) — added `feedback-guard.json` + `feedback-guard.json.tmp` (local demo state, never committed), alongside the existing `engine.cursor.json` entries.

## Verification

- `cd agent && npx vitest run src/engine/feedback.test.ts` → **7/7 GREEN** (incl. the -500n loss and the prorated partial-close cases).
- `cd agent && npx vitest run src/store/feedbackGuard.test.ts` → **4/4 GREEN** (fresh/marked/idempotent-re-mark/different-position).
- `cd agent && npx vitest run` → **162 passed / 7 failed**; the 7 RED are exactly `reputation.test.ts` (4, Plan 03-04) + the `reconcile.test.ts` realized-records bucket (3, Plan 03-05). Zero regression in the 151 pre-existing.
- Acceptance-criteria greps: `feedback.ts` contains `* 10000n` + `getAddress`, and `parseFloat|parseUnits` → **0 matches** (BigInt-only). `feedbackGuard.ts` contains `renameSync` + `getAddress`, and `PRIVATE_KEY|privateKey|secretKey|mnemonic` → **0 matches** (no key material). `git check-ignore feedback-guard.json` confirms the guard file is gitignored.

## Threat Mitigations Applied

- **T-03-08 (duplicate-feedback inflation):** the persisted `(follower, positionId)` guard suppresses a 2nd submit; atomic temp-then-rename means a crash mid-write never strands a corrupt guard that would re-fire.
- **T-03-09 ("up-only" dishonest pnl):** `realizedPnlBps` returns SIGNED bps — the 03-01 `-500n` loss assertion fails any clamping implementation (D-78).
- **T-03-10 (guard leaking secrets):** the guard record is `{ feedbackTx, feedbackHash, ts }` only — never a private key — and is gitignored local state (V7).

## Deviations from Plan

**None — plan executed exactly as written.**

One in-scope cosmetic adjustment (not a behavioral deviation): the `feedback.ts` header comment originally read "NO parseUnits/Number coercion" — reworded to "NO floating-point, NO decimal-string conversion" so the literal tokens do not trip Task 1's own `parseFloat|parseUnits` acceptance-criterion grep. Same discipline applied in Plans 02-03/02-04. No code changed; all tests stay GREEN.

## Authentication Gates

None — both tasks are PURE/local-fs, no network, no credentials.

## Known Stubs

None — both primitives are fully implemented and exercised by their specs. The realized-pnl value and the guard are wired into live `giveFeedback` in Plan 03-04 (signing) and the reconciler's SELL-close branch in Plan 03-05 (the prorated entry caller), as designed.

## Self-Check: PASSED

- `agent/src/engine/feedback.ts` — FOUND
- `agent/src/store/feedbackGuard.ts` — FOUND
- `.planning/phases/03-erc-8004-reputation/03-03-SUMMARY.md` — FOUND
- Commit `9104791` (Task 1, feat) — FOUND
- Commit `cdc1bd7` (Task 2, feat) — FOUND
