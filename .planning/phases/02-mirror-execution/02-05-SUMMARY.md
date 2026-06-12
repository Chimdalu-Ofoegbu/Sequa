---
phase: 02-mirror-execution
plan: 05
subsystem: api
tags: [viem, mirror-engine, dispatch, daemon, nonce-manager, cursor, healthz, getlogs, sequa-executor]

# Dependency graph
requires:
  - phase: 02-mirror-execution
    provides: "Plan 02-04 engine pure+read foundation (scaleBuyAmount D-50, assertEngineConfig W3 + LOCKED constants SOURCE_BASELINE/SLIPPAGE_BPS/BPS/ENGINE_POLL_MS/BLOCK_CHUNK, readCursor/writeCursor, fetchActiveFollowers D-62, abis.sequaExecutorAbi, clients relayer triple); Plan 02-02 RED spec src/engine/dispatch.test.ts (SELL zero/dust no-op D-51)"
  - phase: 01-source-signals
    provides: "agent/src/chain/{reconcile-shared.ts encodeSignal/decodeSignal codec D-40, quote.ts simulateContract Pitfall 2, recordSignal.ts waitForReceipt bounded helper, abis.ts}, scripts/reconcile.ts getLogsChunked paginator, src/health.ts startHealthServer, src/isEntry.ts, src/index.ts boot-order shell"
provides:
  - "dispatchToFollower — per-follower executeTrade mirror dispatch: BUY scaleBuyAmount+requote (D-50/D-54), SELL sellAmountOrSkip zero/dust no-op (D-51), shared codec + quote() + bounded waitForReceipt, transient-only bounded retry then throw for caller isolate+skip (D-61)"
  - "sellAmountOrSkip — PURE D-51 SELL zero/dust no-op guard (turns Plan 02-02 dispatch.test.ts GREEN)"
  - "scripts/engine.ts — the mirror-engine daemon: assertEngineConfig (fail-closed W3) -> relayer client -> engine /healthz -> chunked-getLogs poll from the persisted cursor (D-56/D-67) -> SEQUENTIAL per-follower dispatch with per-signal cursor advance (D-61)"
  - "engine /healthz shape {lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused} (D-66) via startHealthServer projection param; source /healthz preserved"
  - "npm run engine (tsx scripts/engine.ts)"
  - "waitForReceipt exported from recordSignal.ts (the engine reuses the one bounded receipt helper)"
affects: [02-06-deploy-executor, 02-07-reconcile-classifier]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Composition-over-invention: the daemon is the Phase-1 boot order (index.ts) + the reconciler's getLogsChunked paginator + the shared codec/quote/waitForReceipt; the ONLY new logic is the per-follower dispatch loop"
    - "Sequential for...of dispatch on the relayer key (never parallel) + nonceManager — viem's documented nonce-collision footgun avoided (Pitfall 4)"
    - "Transient-only bounded retry: a deterministic revert (allowance/slippage/ceiling) throws immediately (no churn of the nonce); only an RPC/timeout is retried, then throw for caller isolate+skip (D-61)"
    - "Per-signal cursor granularity: writeCursor(block+1) ONLY after every active follower of that signal is attempted (D-61), because BUYs are non-idempotent and SELLs are idempotent (D-51)"
    - "startHealthServer generic projection param — one node:http server, two response shapes (source D-38 / engine D-66), no second server copy"

key-files:
  created:
    - "agent/src/engine/dispatch.ts"
    - "agent/scripts/engine.ts"
  modified:
    - "agent/src/health.ts"
    - "agent/src/engine/engineConfig.ts"
    - "agent/src/chain/recordSignal.ts"
    - "agent/package.json"

key-decisions:
  - "Direction (Claude's Discretion, RESEARCH §Code Examples): BUY when tokenIn==USDC, SELL when tokenOut==USDC — classified in engine.ts pollOnce from the decoded D-07 tuple, passed into dispatchToFollower"
  - "Reverts are NOT retried (isTransientDispatchError returns false for revert/NotRelayer/AmountExceedsCeiling/allowance/slippage) — a deterministic failure re-reverts and churns the relayer nonce; only RPC/timeout/429/5xx are retried (DISPATCH_TRANSIENT_RETRIES=2), then throw"
  - "Exported recordSignal.ts waitForReceipt rather than copy it — the engine reuses the ONE bounded helper (D-40 reuse-not-reimplement discipline; dispatch.ts has zero bare waitForTransactionReceipt)"
  - "startHealthServer gained an optional generic `project` param defaulting to the source shape — the engine passes toEngineHealthResponse; index.ts's existing call is unchanged (no source /healthz regression, no health tests existed to break)"
  - "ENGINE_HEALTH_PORT = 8081 (distinct from the agent's 8080) so both processes co-host locally without EADDRINUSE (D-66)"
  - "baseDecimalsFor defaults an unknown token to 18-dec (the conservative 1-whole-token dust floor) rather than throwing — an unexpected token SELL no-ops instead of crashing the dispatch loop"

patterns-established:
  - "Per-follower dispatch result is a classification (mirrored | zero-noop), not a bare boolean — the engine logs follower_mirrored / follower_noop / follower_dispatch_skipped distinctly"
  - "BUILD-ONLY runtime assembly (like Phase-1's build-then-go-live split): the engine is wired + type-checked + unit-green here; assertEngineConfig fail-closes until 02-06 deploys SequaExecutor + sets the relayer key, so it is NOT run live in this plan"

requirements-completed: [REQ-05, REQ-02]

# Metrics
duration: ~10 min
completed: 2026-06-12
---

# Phase 2 Plan 05: Engine dispatch + mirror daemon Summary

**One-liner:** Built the engine's signing dispatch path (`dispatchToFollower`: BUY proportional-scale + minOut re-quote, SELL 100%-of-balance with a zero/dust no-op, sequential relayer signing with transient-only bounded retry + isolate-and-skip) and the mirror-engine daemon (`engine.ts`: fail-closed boot -> engine `/healthz` -> chunked-getLogs poll from the persisted cursor with per-signal cursor advance), turning Plan 02-02's `dispatch.test.ts` GREEN — the engine half of the end-to-end mirror, build-only by design.

## What Was Built

### Task 1 — `agent/src/engine/dispatch.ts` (commit `dbc9a28`)
- **`sellAmountOrSkip(held, baseDecimals)`** — the PURE D-51 SELL no-op guard the RED spec demanded: `dustFloor = 10^baseDecimals`; `held <= 0 || held < dustFloor → null`; else `held` (sell 100%). All BigInt, no floats. Turns `dispatch.test.ts` GREEN (6/6).
- **`dispatchToFollower(pub, wallet, relayer, cfg, decoded, direction, follower, capital)`** — mirrors one decoded source signal to one active follower:
  - **BUY**: `amountIn = scaleBuyAmount(decoded.amountIn, capital, SOURCE_BASELINE).amountIn` (D-50 floor+clamp; `amountIn===0n` → `zero-noop`).
  - **SELL**: `held = balanceOf(follower, tokenIn)`; `amt = sellAmountOrSkip(held, baseDecimalsFor(tokenIn, cfg))` (null → `zero-noop`).
  - **Re-quote (both)**: `minOut = quote(...) * (BPS - SLIPPAGE_BPS) / BPS` via `simulateContract` (D-54, Pitfall 2 avoided).
  - **Dispatch**: `encodeSignal(...)` (SHARED codec) -> `wallet.writeContract(executeTrade, [follower, sig], account: relayer)` -> bounded `waitForReceipt` (reused).
  - **Retry/isolation**: `signExecuteTrade` retries TRANSIENT errors only (RPC/timeout/429/5xx) up to 2×; a revert (allowance/slippage/ceiling) throws immediately; on exhaustion throws so the engine isolates+skips (D-61).
- Exported `waitForReceipt` from `recordSignal.ts` so the engine reuses the ONE bounded helper.

### Task 2 — `engine.ts` daemon + engine `/healthz` + npm script (commit `0261c12`)
- **`agent/scripts/engine.ts`** — the daemon, mirroring `index.ts` boot order: (1) `assertEngineConfig()` fail-closed FIRST (W3), (2) `makePublicClient` + `makeRelayerWalletClient` + `relayerAccount` (nonceManager, D-53), (3) `startHealthServer(engineHealth, ENGINE_HEALTH_PORT, toEngineHealthResponse)`, (4) `readCursor()`, (5) `for(;;){ try cursor = await pollOnce() } catch{log} await sleep(ENGINE_POLL_MS)` (~7s, D-67).
- **`pollOnce`** (RESEARCH Pattern 4): `getLogsChunked(SignalRecorded, agentId)` from the cursor -> `decodeSignal` (shared codec) -> classify direction (BUY=tokenIn==USDC / SELL=tokenOut==USDC / SKIP) -> `fetchActiveFollowers(signalTimestamp)` (forward-only, D-62) -> **SEQUENTIAL** `for...of` per-follower `dispatchToFollower` with a per-follower try/catch isolate+skip (D-61) -> `writeCursor(blockNumber + 1n)` ONLY AFTER every active follower is attempted.
- **`health.ts`** — added `createEngineHealthStatus` / `toEngineHealthResponse` / `EngineHealthStatus` for the D-66 shape `{lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused}`; `startHealthServer` gained an optional generic `project` param (default = the source D-38 shape) so one server serves both shapes. Source `/healthz` unchanged; `index.ts` call untouched.
- **`engineConfig.ts`** — added `ENGINE_HEALTH_PORT` (8081, distinct from the agent's 8080).
- **`package.json`** — added `"engine": "tsx scripts/engine.ts"`.

## Verification Results

- **`npx vitest run src/engine/dispatch.test.ts`** — **GREEN, 6/6** (all SELL zero/dust no-op + boundary cases).
- **`npx tsc --noEmit`** — **clean (exit 0)** across the whole agent package.
- **`npx vitest run`** (full suite) — **142 passed / 4 failed (146 total)**.
  - Before this plan: 136 passed / 4 failed (dispatch.test.ts RED + 4 reconcile buckets).
  - After: the 6 dispatch.test.ts cases flipped GREEN; **no regression** to any prior-green test.
  - The ONLY remaining RED is the 4 `classifyFollowerSwaps` follower-classifier buckets in `test/reconcile.test.ts` — **Plan 02-07, explicitly out of scope** for this plan.
- **Acceptance greps (Task 1):** `waitForReceipt` present; bare `waitForTransactionReceipt` count = 0; `encodeSignal` present; `encodeAbiParameters` count = 0; `scaleBuyAmount` present; `quote(` present; `readContract.*quoteExactInputSingle` count = 0.
- **Acceptance greps (Task 2):** `getLogsChunked` imported (`function getLogsChunked` count = 0); sequential `for (const ...)` present; `Promise.all` count = 0; the post-loop `writeCursor(blockNumber + 1n)` (line 156) is AFTER the follower loop (line 128); `lastSignalProcessedBlock` present in `health.ts`; the `engine` npm script exists (node check exit 0).

> **Build-only by design.** The engine is NOT run live in this plan — `assertEngineConfig` fail-closes until Plan 02-06 deploys `SequaExecutor` and the relayer key is set, mirroring Phase 1's build-then-go-live split. The live 2-follower mirror demo is Plan 02-07.

## Deviations from Plan

**1. [Rule 3 - Blocking enabler] Exported `waitForReceipt` from `recordSignal.ts`**
- **Found during:** Task 1. The plan's acceptance grep requires `waitForReceipt` reused (not a bare `waitForTransactionReceipt`) and the codec/quoter not reimplemented. `waitForReceipt` was a module-private `async function`.
- **Fix:** Changed it to `export async function waitForReceipt` (added a doc note explaining the engine reuse). No behavior change; `index.ts`'s usage is unchanged.
- **Files modified:** `agent/src/chain/recordSignal.ts`
- **Commit:** `dbc9a28`

**2. [Rule 3 - Blocking enabler] Added `ENGINE_HEALTH_PORT` to `engineConfig.ts`**
- **Found during:** Task 2. The engine needs a `/healthz` port distinct from the agent's `HEALTH_PORT` (8080) to co-host locally (D-66). The plan says "a distinct port from the agent's, e.g. ENGINE_HEALTH_PORT" but the constant did not exist.
- **Fix:** Added `export const ENGINE_HEALTH_PORT = Number(process.env.ENGINE_HEALTH_PORT ?? 8081)` alongside the other LOCKED engine constants (the natural single-source-of-truth home).
- **Files modified:** `agent/src/engine/engineConfig.ts`
- **Commit:** `0261c12`

**3. [Plan-discretion] `startHealthServer` generic projection param instead of a second server**
- The plan offered "parameterize `startHealthServer` to accept any status object — but do NOT regress the agent's `/healthz`." Chose the generic-`project`-param approach (default = the source shape) so the engine supplies `toEngineHealthResponse` while `index.ts`'s call is byte-for-byte unchanged. No second `node:http` server copy. No health tests existed, and tsc is clean, so the source contract is provably preserved.

No architectural (Rule 4) changes. No auth gates. No bugs found in the RED spec (it was correct — `dispatch.test.ts` went GREEN with the signature exactly as specified).

## TDD Gate Compliance

Task 1 was `tdd="true"` with the RED spec (`dispatch.test.ts`) authored in Plan 02-02 (Wave-0). This plan supplied the GREEN implementation (`dispatch.ts`), so the RED→GREEN sequence spans plans: the `test(...)` gate is Plan 02-02's commit; the `feat(...)` GREEN gate is `dbc9a28` here. The spec failed (import unresolved) at the start of this plan and passes now — no test was edited (the spec was correct).

## Known Stubs

None. `dispatch.ts` and `engine.ts` are fully wired against the real Wave-1 modules and live ABIs; no placeholder/empty data sources. The engine is intentionally not RUN live this plan (gated by `assertEngineConfig` fail-close until 02-06) — that is the documented build-only design, not a stub.

## Notes for Downstream Plans

- **02-06 (deploy executor):** Once `SequaExecutor` is deployed + written to `addresses.json` and `RELAYER_PRIVATE_KEY` is set (relayer funded + allowlisted via `setRelayer`, followers `mirror`+`approve` per Pitfall 6), `npm run engine` boots and mirrors live. The cursor file (`agent/engine.cursor.json`) initializes to the deploy-block floor on first run.
- **02-07 (reconcile classifier):** The 4 RED `classifyFollowerSwaps` buckets are the only remaining failing tests. The dispatch classification this plan emits (BUY capped via `scaleBuyAmount(...).capped`, SELL `zero-noop` via `sellAmountOrSkip`, forward-only `skip` via `fetchActiveFollowers`/`isForwardOnlyActive`) maps directly onto the classifier's expected buckets — reuse `sellAmountOrSkip` / `scaleBuyAmount` verbatim there.

## Self-Check: PASSED

- Files created/modified verified on disk: `agent/src/engine/dispatch.ts`, `agent/scripts/engine.ts`, `agent/src/health.ts`, `agent/src/engine/engineConfig.ts`, `agent/package.json`, `.planning/phases/02-mirror-execution/02-05-SUMMARY.md` — all FOUND.
- Commits verified in git log: `dbc9a28` (Task 1 dispatch), `0261c12` (Task 2 daemon+health+package) — both FOUND.
- dispatch.test.ts GREEN (6/6); tsc clean; full vitest 142/146 (only the 4 out-of-scope 02-07 reconcile buckets RED).
