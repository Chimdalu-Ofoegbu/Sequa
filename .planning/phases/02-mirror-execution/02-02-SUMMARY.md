---
phase: 02-mirror-execution
plan: 02
subsystem: testing
tags: [vitest, tdd, mirror-engine, scaling, cursor, forward-only-filter, reconcile, bigint]

# Dependency graph
requires:
  - phase: 01-source-signals
    provides: "agent/scripts/reconcile.ts pure classify() + sig()/swap() fixture helpers; agent/src/chain/reconcile-shared.ts (encodeSignal/decodeSignal/matchKey codec); vitest harness (119 green tests)"
provides:
  - "RED vitest scaffold for the engine's 4 pure behaviors: proportional scaling (D-50), cursor advance discipline (D-61), forward-only timestamp filter (D-62), SELL zero/dust no-op (D-51)"
  - "Extended agent/test/reconcile.test.ts with the source-vs-follower classifier buckets (capped / zero-noop / forward-only-excluded skip / true-orphan) per D-60/D-65"
  - "The exact interface contracts the 02-04/02-05 engine modules and the 02-07 reconcile extension must implement to turn these specs GREEN"
affects: [02-04-engine-pure-modules, 02-05-dispatch, 02-07-reconcile-extension]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Wave-0 RED TDD: specs import not-yet-written modules; load failure IS the RED state (no stubs)"
    - "Dynamic import() to scope a missing-module RED to per-test failures, keeping a shared test file's pre-existing suite green"
    - "BigInt-only determinism premise: all amounts are bigint literals, NO parseUnits, NO floats"

key-files:
  created:
    - agent/src/engine/scaling.test.ts
    - agent/src/engine/cursor.test.ts
    - agent/src/engine/followers.test.ts
    - agent/src/engine/dispatch.test.ts
  modified:
    - agent/test/reconcile.test.ts

key-decisions:
  - "Dynamic import() for the engine scaler in reconcile.test.ts so a missing-MODULE import does not crash the whole file's collection and take the 15 pre-existing tests down with it (Rule 3)"
  - "New follower-classifier entry point named classifyFollowerSwaps (distinct from the existing classify) so the existing green import stays untouched and the new block is RED purely on the unwritten 02-07 extension"
  - "Locally-declared FollowerContext/FollowerReport interfaces in the test so the RED is about missing IMPLEMENTATION, not missing type exports — keeps the tsc RED surface to exactly 5 'Cannot find module' errors"

patterns-established:
  - "Pattern: a Wave-0 spec asserts the exact interface contract (signatures + invariants) the implementation plan must satisfy; RED = correct"
  - "Pattern: isolated temp path via os.tmpdir() + mkdtempSync for any spec that writes a file (cursor.test.ts never touches the real engine.cursor.json)"

requirements-completed: [REQ-05, REQ-02]

# Metrics
duration: ~14min
completed: 2026-06-12
---

# Phase 2 Plan 02: Engine Pure-Logic + Follower-Classifier RED Specs Summary

**Five Wave-0 vitest specs (scaling/cursor/followers/dispatch + the extended reconcile classifier) that pin the mirror engine's pure invariants — D-50 deterministic scaling, D-61 cursor discipline, D-62 timestamp-not-block forward-only filter, D-51 SELL no-op, and the D-60/D-65 capped/zero-noop/skip/orphan buckets — all RED by design against modules that land in 02-04/02-05/02-07.**

## Performance

- **Duration:** ~14 min
- **Started:** 2026-06-12T18:06:00Z
- **Completed:** 2026-06-12T18:19:00Z
- **Tasks:** 2
- **Files modified:** 5 (4 created, 1 extended)

## Accomplishments

- **scaling.test.ts (D-50, T-02-27):** pins `scaleBuyAmount` as deterministic (byte-identical bigints, no float drift), floor-via-BigInt-division, and clamp-to-capital with `capped=true` — plus the `==capital` boundary (not capped) and the identity-at-baseline case. Makes the float-drift threat a hard gate before 02-04 implements it.
- **cursor.test.ts (D-61, T-02-30):** pins `readCursor`/`writeCursor` — deploy-block init (39799266n, never genesis), exact bigint round-trip (incl. a > MAX_SAFE_INTEGER value), and write-temp-then-rename atomicity (no leftover `.tmp` sibling, valid JSON). Uses an isolated `os.tmpdir()` path so it never touches the real `engine.cursor.json`.
- **followers.test.ts (D-62, T-02-28):** pins `isForwardOnlyActive` as `active && executor===sequaExecutor && mirroredAt <= signalTimestamp`, INCLUDING the Pitfall-5 guard case — a block-number-magnitude (≈3.98e7) "timestamp" against a real `mirroredAt` (≈1.7e9) must return false, proving the comparison reasons about timestamps, not block numbers.
- **dispatch.test.ts (D-51):** pins `sellAmountOrSkip` — zero/dust → `null` no-op skip with `dustFloor = 10n ** BigInt(baseDecimals)`, the `<floor` / `==floor` boundary, sells 100% otherwise, and decimals-scaling (6-dec vs 18-dec).
- **reconcile.test.ts extension (D-60/D-65):** added `describe('source-vs-follower classifier (D-60/D-65)')` with the four buckets — a capped BUY classified `capped` (not orphan), a zero-balance SELL classified `zero-noop` (not orphan), a forward-only-excluded signal classified `skip` (not orphan), and a TRUE orphan (active funded follower that should have mirrored but did not) still counted as `orphan` so the D-65 `--assert` gate can still fail. Imports the SAME `scaleBuyAmount` the engine uses (D-60 "same code, not reimplemented").

## Task Commits

Each task was committed atomically:

1. **Task 1: RED engine pure-logic specs** - `348bed8` (test)
2. **Task 2: Extend reconcile classifier with follower buckets** - `dda7b7a` (test)

**Plan metadata:** (this commit) (docs: complete plan)

_Note: this is a `type: tdd` Wave-0 RED scaffold — only `test(...)` commits exist by design; the GREEN `feat(...)` commits land in 02-04 (scaling/cursor/followers), 02-05 (dispatch), and 02-07 (reconcile extension)._

## Files Created/Modified

- `agent/src/engine/scaling.test.ts` - D-50 determinism/floor/clamp+capped spec for `scaleBuyAmount`
- `agent/src/engine/cursor.test.ts` - D-61 deploy-block init + atomic round-trip spec for `readCursor`/`writeCursor`
- `agent/src/engine/followers.test.ts` - D-62 forward-only timestamp-vs-block spec for `isForwardOnlyActive` (incl. Pitfall-5 guard)
- `agent/src/engine/dispatch.test.ts` - D-51 zero/dust SELL no-op spec for `sellAmountOrSkip`
- `agent/test/reconcile.test.ts` - extended with the D-60/D-65 source-vs-follower classifier buckets (capped/zero-noop/skip/true-orphan)

## Decisions Made

- **`classifyFollowerSwaps` as the new entry point** (not overloading the existing `classify`): keeps the 15 pre-existing reconcile tests' import path untouched; the new block is RED purely on the unwritten 02-07 extension.
- **Dynamic `import('../src/engine/scaling')`** in reconcile.test.ts instead of a static top-level import: a static import of the not-yet-created MODULE fails module resolution at file load and crashes the entire file's collection — which took the 15 green tests down with it (observed). Resolving it lazily inside each new `it` scopes the RED to exactly the new cases. (See Deviations — Rule 3.)
- **Locally-declared `FollowerContext`/`FollowerReport` interfaces** in the test rather than importing them from the not-yet-extended reconcile.ts: this keeps the tsc RED surface to exactly the 5 genuine "Cannot find module" (implementation-not-written) errors, with no spurious cast/missing-type noise.
- **`SOURCE_BASELINE = 10_000_000000n`** used as the scaling denominator literal in both scaling.test.ts and the reconcile extension (10,000 USDC 6-dec, per D-50/D-11 / RESEARCH A1, corroborated by `Phase1Deployer.OPERATOR_USDC_START`).

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] Dynamic import to prevent the missing engine module from breaking the pre-existing reconcile suite**
- **Found during:** Task 2 (reconcile.test.ts extension)
- **Issue:** A static `import { scaleBuyAmount } from '../src/engine/scaling'` at the top of reconcile.test.ts fails MODULE RESOLUTION (the module is unwritten until 02-04). Vitest reported `Failed to load url ../src/engine/scaling` and collected `0 tests` for the whole file — taking the 15 PRE-EXISTING green reconcile tests RED. This violated the plan's own verification ("the pre-existing reconcile tests still pass structurally") and the success criterion "the PRE-EXISTING reconcile.test.ts tests still pass."
- **Fix:** Replaced the static engine-module import with a lazy `await import('../src/engine/scaling')` inside an async `loadFollowerClassifier()` helper called at the top of each new `it`. The file now collects cleanly; the 15 existing tests pass; only the 4 new follower-classifier cases are RED (on the same expected "module does not exist" reason). The follower classifier itself is referenced as a not-yet-exported member of the existing reconcile module (resolves to undefined → fails on call → per-test RED), which never blocks collection.
- **Files modified:** agent/test/reconcile.test.ts
- **Verification:** `npx vitest run test/reconcile.test.ts` → 15 passed / 4 failed (19 total); full suite `npx vitest run` → 119 passed / 4 failed; the 4 failures are all `Failed to load url ../src/engine/scaling` (the intended RED). tsc RED surface reduced to exactly 5 `TS2307 Cannot find module` errors, each a genuine 02-04/02-05/02-07 target.
- **Committed in:** dda7b7a (Task 2 commit)

**2. [Rule 1 - Bug] Replaced placeholder non-hex address literals in followers.test.ts**
- **Found during:** Task 1 (followers.test.ts)
- **Issue:** Initial `SEQUA`/`OTHER_EXECUTOR` test constants contained non-hex characters (`5e9Ua…Exec`). Although `isForwardOnlyActive` compares them as opaque strings, an invalid hex address risks contaminating the RED state once the impl applies `getAddress()` (the exact lesson from the Plan 02-01 deviation).
- **Fix:** Replaced with valid 40-char hex addresses (verified with a regex check).
- **Files modified:** agent/src/engine/followers.test.ts
- **Verification:** `node` regex check confirmed both are `^[0-9a-fA-F]{40}$`.
- **Committed in:** 348bed8 (Task 1 commit)

---

**Total deviations:** 2 auto-fixed (1 blocking, 1 bug)
**Impact on plan:** Both essential to satisfy the plan's stated success criteria (pre-existing suite stays green; RED is clean and impl-only). No scope creep — no engine module was stubbed; this remains a specs-only plan.

## Issues Encountered

- **`gsd-sdk` CLI not on PATH / not in node_modules** (same as Plan 02-01). STATE.md and ROADMAP.md were updated by direct edit instead of the `gsd-sdk query state.*` / `roadmap.*` handlers. The intended state transitions (advance plan 02-02 → 02-03; record metric; mark REQ-05/REQ-02; roadmap plan-progress) were applied manually and noted here.

## TDD Gate Compliance

This is a `type: tdd` Wave-0 RED scaffold. The RED gate is satisfied by `test(...)` commits `348bed8` and `dda7b7a` whose specs RUN and FAIL solely because their imported targets are unwritten (load failure / undefined export). There is intentionally NO `feat(...)` GREEN commit in this plan — the GREEN gates land in 02-04 (scaling/cursor/followers), 02-05 (dispatch.sellAmountOrSkip), and 02-07 (classifyFollowerSwaps). This is the planned, correct Wave-0 state, not a missing-gate warning.

## User Setup Required

None - no external service configuration required (specs only; no chain, no API key, no secrets).

## Next Phase Readiness

- **02-03** (SequaExecutor.sol impl) — independent of this plan; turns the 02-01 Forge suite GREEN.
- **02-04** (engine pure + read modules) — implements `src/engine/scaling.ts` (`scaleBuyAmount`), `cursor.ts` (`readCursor`/`writeCursor`), `followers.ts` (`isForwardOnlyActive`) against the RED specs from this plan. Interface contracts are pinned in the specs and in the plan's `<interfaces>` block.
- **02-05** (dispatch) — implements `src/engine/dispatch.ts` (`sellAmountOrSkip`) against dispatch.test.ts.
- **02-07** (reconcile extension) — implements `classifyFollowerSwaps` + extends `SignalClass` with `'capped' | 'zero-noop' | 'skip'` against the new reconcile.test.ts buckets; must export a `FollowerContext` matching the locally-declared shape and a report with `{matched, capped, zeroNoop, skip, orphan, signals}`.
- No blockers.

## Self-Check: PASSED

All 5 spec files + the SUMMARY exist on disk; both task commits (`348bed8`, `dda7b7a`) are in the git log. Verification re-run: `npx vitest run` → 119 passed / 4 failed (the 4 intended RED follower-classifier cases); the 4 new engine spec files RED on "Failed to load url ./{scaling,cursor,followers,dispatch}". tsc RED surface = exactly 5 `Cannot find module` errors, each a genuine 02-04/02-05/02-07 target. No pre-existing regression.

---
*Phase: 02-mirror-execution*
*Completed: 2026-06-12*
