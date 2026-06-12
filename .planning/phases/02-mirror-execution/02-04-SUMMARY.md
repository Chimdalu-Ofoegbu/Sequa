---
phase: 02-mirror-execution
plan: 04
subsystem: api
tags: [viem, bigint, mirror-engine, follow-registry, sequa-executor, nonce-manager, cursor, abi]

# Dependency graph
requires:
  - phase: 01-source-signals
    provides: "agent/src/chain/{clients.ts,abis.ts,reconcile-shared.ts} (runtime address loader, the 5-field codec, sourceRegistryAbi style), config.ts assertConfig/requireNonZeroAddress fail-closed shape, addresses.json (deploy block 39799266, agentId 147)"
  - phase: 02-mirror-execution
    provides: "Plan 02-02 RED vitest specs (scaling/cursor/followers); src/SequaExecutor.sol surface to ABI (02-03); src/FollowRegistry.sol followersOf/followState (Phase 0)"
provides:
  - "scaleBuyAmount — PURE deterministic floor+clamp BUY scaler (D-50)"
  - "engineConfig.ts — fail-closed assertEngineConfig (W3) + LOCKED constants (SOURCE_BASELINE 10_000_000000n, SLIPPAGE_BPS 100n, ENGINE_POLL_MS, BLOCK_CHUNK)"
  - "cursor.ts — atomic temp-then-rename persisted block cursor (readCursor/writeCursor), defaults to deploy block 39799266"
  - "followers.ts — isForwardOnlyActive timestamp gate (D-62) + fetchActiveFollowers read-only discovery"
  - "abis.ts — sequaExecutorAbi + followRegistryAbi"
  - "clients.ts — relayer triple (requireRelayerKey/relayerAccount/makeRelayerWalletClient with nonceManager) + RuntimeAddresses.{sequaExecutor,relayer,followRegistry} + requireSequaExecutor/requireFollowRegistry"
affects: [02-05-dispatch-daemon, 02-06-deploy-executor, 02-07-reconcile-classifier]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "PURE BigInt scaling module (no float, no parseUnits) — unit-provable determinism in isolation, reused verbatim by the engine (02-05) + reconciler (02-07)"
    - "Atomic file persistence (write .tmp then renameSync) for the durable block cursor — crash never strands a half-written cursor"
    - "Relayer signing triple mirrors the operator triple verbatim but reads RELAYER_PRIVATE_KEY and wires viem nonceManager for back-to-back tx sequencing"
    - "All engine on-chain addresses read at runtime from addresses.json (W2) via loadAddresses; require*() guards throw on unset/zero (no hard-coded literals)"

key-files:
  created:
    - "agent/src/engine/scaling.ts"
    - "agent/src/engine/engineConfig.ts"
    - "agent/src/engine/cursor.ts"
    - "agent/src/engine/followers.ts"
  modified:
    - "agent/src/chain/abis.ts"
    - "agent/src/chain/clients.ts"
    - "addresses.json"
    - "agent/.gitignore"

key-decisions:
  - "Pinned SOURCE_BASELINE = 10_000_000000n (10,000 USDC 6-dec) and SLIPPAGE_BPS = 100n as LOCKED engineConfig constants (D-50/D-54)"
  - "Added followRegistry (0x8d55…6aec, D-55 live skeleton) to addresses.json as the single source of truth — engine reads it via loadAddresses rather than a hard-coded constant (W2)"
  - "isForwardOnlyActive compares mirroredAt (uint64 block.timestamp) to the signal TIMESTAMP, never a block number (D-62 / Pitfall 5) — zero blockNumber references in followers.ts"
  - "assertEngineConfig fail-closes (W3) on unset RELAYER_PRIVATE_KEY or unset/zero sequaExecutor — the engine refuses to boot until Plan 02-06 deploys + writes the executor"

patterns-established:
  - "PURE module separation: pure/read-only logic (this plan) split from signing dispatch (02-05) so the determinism-critical scaler is unit-provable in isolation"
  - "Cursor atomicity via temp-then-rename (atomic on same FS)"

requirements-completed: [REQ-05, REQ-02]

# Metrics
duration: ~13 min
completed: 2026-06-12
---

# Phase 2 Plan 04: Engine pure + read-only foundation modules Summary

**PURE BigInt BUY scaler + atomic block cursor + forward-only timestamp follower filter + fail-closed engineConfig, plus the sequaExecutor/followRegistry ABIs and the nonceManager relayer signing triple — turning the 02-02 scaling/cursor/followers vitest specs GREEN (17 new tests).**

## Performance

- **Duration:** ~13 min
- **Started:** 2026-06-12T18:33:00Z
- **Completed:** 2026-06-12T18:41:00Z
- **Tasks:** 3
- **Files modified:** 8 (4 created, 4 modified)

## Accomplishments
- `scaleBuyAmount` — PURE deterministic floor+clamp BUY scaler (D-50); `scaling.test.ts` GREEN 6/6.
- `cursor.ts` — atomic temp-then-rename persisted block cursor defaulting to deploy block 39799266 (never genesis); `cursor.test.ts` GREEN 5/5.
- `followers.ts` — `isForwardOnlyActive` timestamp gate (D-62, compares mirroredAt to the signal timestamp, never a block number) + `fetchActiveFollowers` read-only discovery; `followers.test.ts` GREEN 6/6.
- `engineConfig.ts` — fail-closed `assertEngineConfig` (W3) + LOCKED constants (SOURCE_BASELINE 10_000_000000n, SLIPPAGE_BPS 100n, ENGINE_POLL_MS, BLOCK_CHUNK, AGENT_ID).
- `abis.ts` — `sequaExecutorAbi` (executeTrade/kill/setRelayer/ceiling/views + TradeMirrored/RelayerSet + NotRelayer/AmountExceedsCeiling errors) + `followRegistryAbi` (followersOf/followState + Mirrored/Unmirrored).
- `clients.ts` — relayer triple (`requireRelayerKey`/`relayerAccount`/`makeRelayerWalletClient` with `nonceManager`), `RuntimeAddresses` extended with sequaExecutor/relayer/followRegistry, `loadAddresses` parses them, `requireSequaExecutor`/`requireFollowRegistry` guards.
- Full suite: **136 GREEN** (119 Phase-1 baseline intact + 17 new), no regression; `tsc --noEmit` clean except the single 02-05 `./dispatch` target.

## Task Commits

Each task was committed atomically:

1. **Task 1: scaling.ts + engineConfig.ts (pure scaler + fail-closed boot guard)** — `7d9e72f` (feat)
2. **Task 2: cursor.ts + followers.ts (atomic cursor + forward-only timestamp filter)** — `f1bbadb` (feat)
3. **Task 3: extend abis.ts + clients.ts (executor/follow ABIs + relayer triple)** — `ec4b89e` (feat)

**Plan metadata:** _(this commit)_ `docs(02-04): complete plan`

_Note: This plan's specs (scaling/cursor/followers) were authored RED in Plan 02-02; this plan is the GREEN half of that cross-plan TDD cycle, so each task lands as a `feat` commit (no new RED test commits required)._

## Files Created/Modified
- `agent/src/engine/scaling.ts` — PURE `scaleBuyAmount` floor+clamp BUY scaler (D-50); no float, no parseUnits.
- `agent/src/engine/engineConfig.ts` — `assertEngineConfig` fail-closed boot guard (W3) + LOCKED engine constants.
- `agent/src/engine/cursor.ts` — `readCursor`/`writeCursor`; atomic temp-then-rename; deploy-block default 39799266.
- `agent/src/engine/followers.ts` — `isForwardOnlyActive` (timestamp gate) + `fetchActiveFollowers` (read-only discovery).
- `agent/src/chain/abis.ts` — added `sequaExecutorAbi` + `followRegistryAbi`.
- `agent/src/chain/clients.ts` — relayer triple (nonceManager), `RuntimeAddresses` extension, `loadAddresses` parsing, `requireSequaExecutor`/`requireFollowRegistry`.
- `addresses.json` — added `followRegistry` (D-55 live skeleton) + notes for the pending `sequaExecutor`/`relayer` (Plan 02-06 write-back).
- `agent/.gitignore` — gitignore `engine.cursor.json` + `.tmp` artifact.

## Decisions Made
- **Pinned LOCKED constants in engineConfig.ts:** `SOURCE_BASELINE = 10_000_000000n` (corroborated by Phase1Deployer.OPERATOR_USDC_START = 10_000e6) and `SLIPPAGE_BPS = 100n` (D-50/D-54).
- **`followRegistry` added to addresses.json (preferred path over a constant):** the D-55 live FollowRegistry `0x8d55…6aec` is now the single source of truth the engine reads via `loadAddresses`; `loadAddresses` parses it and `requireFollowRegistry` guards it. This keeps the W2 grep gate clean (zero raw address literals in the chain modules).
- **`assertEngineConfig` agentId handling:** defaults to the `AGENT_ID = 147n` constant when addresses.json `agentId` is absent (it is present: "147"), otherwise validates a positive integer — fail-closed on a non-integer/non-positive value.

## Deviations from Plan

None — plan executed exactly as written.

(Two cosmetic, in-scope adjustments were made to satisfy this plan's own acceptance greps, not behavioral deviations: (1) reworded a comment in `scaling.ts` so the `grep -c "parseUnits\|Number("` gate returns 0 — the code was already float-free; the literal tokens only appeared in a "NO parseUnits, NO Number()" doc note. (2) chose the plan-preferred branch of adding `followRegistry` to addresses.json rather than pinning it as a constant. Both are explicitly offered as options in the plan.)

## Issues Encountered
None. The `followers.ts` static import of `followRegistryAbi` (added in Task 3) did not block the Task 2 GREEN run — vitest's per-module transform does not eagerly resolve the unused named import during `followers.test.ts` collection (the spec only imports `isForwardOnlyActive`). Task 3 then adds the export so `tsc --noEmit` and the runtime path are sound.

## Scope Boundary (verified end-state)
- **GREEN (this plan's slices):** `scaling.test.ts` 6/6, `cursor.test.ts` 5/5, `followers.test.ts` 6/6.
- **RED by design (out of scope):**
  - `src/engine/dispatch.test.ts` — fails to load `./dispatch` (Plan 02-05's `dispatch.ts`; the only `tsc` error).
  - `test/reconcile.test.ts` 4 classifier buckets — `classifyFollowerSwaps is not a function` (Plan 02-07). This plan's `scaleBuyAmount` satisfies that file's `../src/engine/scaling` import, but the classifier itself remains 02-07's.

## User Setup Required
A dedicated throwaway Sepolia relayer EOA is required before the engine boots (D-53):
- `RELAYER_PRIVATE_KEY` — generate a fresh Sepolia EOA (e.g. `cast wallet new`); add to gitignored `agent/.env`; fund with gas; allowlist via `SequaExecutor.setRelayer` at deploy (Plan 02-06).

`assertEngineConfig` fail-closes (W3) until both `RELAYER_PRIVATE_KEY` is set AND `addresses.json.sequaExecutor` is written by Plan 02-06 — this is the intended state for this plan (no live signing happens here).

## Next Phase Readiness
- 02-05 (dispatch + daemon) can now import `scaleBuyAmount`, `readCursor`/`writeCursor`, `fetchActiveFollowers`/`isForwardOnlyActive`, `assertEngineConfig` + the LOCKED constants, `makeRelayerWalletClient` + the `sequaExecutorAbi`. It implements `dispatch.sellAmountOrSkip` (turns `dispatch.test.ts` GREEN).
- 02-06 deploys + verifies `SequaExecutor`, sets the relayer + per-token ceilings, and writes `addresses.json.sequaExecutor` + `relayer` (the parser + guards are already in place).
- 02-07 implements `classifyFollowerSwaps` (reusing this plan's `scaleBuyAmount` + `isForwardOnlyActive`), turning the reconcile.test.ts buckets GREEN.

## Self-Check: PASSED

- Created files verified present: `scaling.ts`, `engineConfig.ts`, `cursor.ts`, `followers.ts`, `02-04-SUMMARY.md`.
- Task commits verified in git log: `7d9e72f`, `f1bbadb`, `ec4b89e`.

---
*Phase: 02-mirror-execution*
*Completed: 2026-06-12*
