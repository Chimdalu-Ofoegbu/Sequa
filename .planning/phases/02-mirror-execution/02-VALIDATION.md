---
phase: 2
slug: mirror-execution
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-06-12
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Derived from 02-RESEARCH.md § Validation Architecture. Task IDs are assigned when PLAN.md files are written; this draft maps behaviors → automated commands so the planner attaches a verify to every task.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework (contracts)** | Foundry `forge test` (forge-std `Test`), solc 0.8.28 |
| **Framework (engine)** | vitest ^2.1.8 (no separate config — uses defaults, as Phase 1) |
| **Config file** | `foundry.toml` (contracts); none for vitest |
| **Quick run command** | `forge test --match-contract SequaExecutorTest` (contracts) · `cd agent && npx vitest run src/engine/` (engine pure units) |
| **Full suite command** | `forge test` (all 31+ Forge tests) · `cd agent && npx vitest run` (all 119+ TS tests) |
| **Estimated runtime** | < 30 seconds (quick) · ~1–2 min (full both suites) |

---

## Sampling Rate

- **After every task commit:** `forge test --match-contract SequaExecutorTest` (contract changes) or `cd agent && npx vitest run src/engine/` (engine changes) — both < 30s.
- **After every plan wave:** `forge test` + `cd agent && npx vitest run` (full suites green).
- **Before `/gsd-verify-work`:** Full suites green **AND** the live `reconcile.ts --assert` per-follower 1:1 gate passes (orphan == 0) for the 2-follower demo (D-65).
- **Max feedback latency:** 30 seconds (per-task).

---

## Per-Task Verification Map

> Task IDs (`2-NN-NN`) are bound during planning. Rows below are the behaviors each task's `<automated>` verify must satisfy; the planner maps each to a concrete task and threat ref.

| Behavior | Req | Decision | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|----------|-----|----------|------------|-----------------|-----------|-------------------|-------------|--------|
| `executeTrade` reverts for non-relayer (MANDATORY) | REQ-03 | D-52 | T-spoofing (unauthorized trigger) | Reverts unless `msg.sender` ∈ relayer allowlist | unit (Forge) | `forge test --match-test test_executeTrade_revertsForNonRelayer` | ❌ W0 | ⬜ pending |
| `executeTrade` succeeds for relayer; output lands in follower wallet; executor balances ~0 | REQ-03 | D-50/D-52 | T-tampering (custody breach) | `recipient = follower`; executor holds no residual | unit (Forge) | `forge test --match-test test_executeTrade_succeedsForRelayer` | ❌ W0 | ⬜ pending |
| Per-token per-trade ceiling enforced | REQ-03 | D-59 | T-elevation (drain allowance) | Reverts when `amountIn > ceiling[token]` | unit (Forge) | `forge test --match-test test_executeTrade_revertsAboveCeiling` | ❌ W0 | ⬜ pending |
| Kill switch halts execution; `approve(executor,0)` still revokes | REQ-03 | D-58 | T-DoS (trapped funds) | Paused → reverts; self-revoke always works | unit (Forge) | `forge test --match-test test_executeTrade_revertsWhenPaused` | ❌ W0 | ⬜ pending |
| Slippage floor honored (`amountOutMinimum`) | REQ-03 | D-54 | T-tampering (sandwich) | Reverts below `minAmountOut` | unit (Forge) | `forge test --match-test test_executeTrade_respectsMinOut` | ❌ W0 | ⬜ pending |
| Router is pinned (immutable/whitelisted); dead FusionX rejected | REQ-03 | D-43/DEC-001 | T-tampering (fund redirect) | Only the verified UniV3-fork router | unit (Forge) | `forge test --match-test test_router_isPinned` | ❌ W0 | ⬜ pending |
| Proportional scaling is deterministic, floors, clamps, sets `capped` | REQ-05 | D-50 | — | No float drift; never exceeds committed capital | unit (vitest) | `cd agent && npx vitest run src/engine/scaling.test.ts` | ❌ W0 | ⬜ pending |
| SELL of zero/dust balance → no-op skip | REQ-05 | D-51 | — | Idempotent; graceful no-op | unit (vitest) | `cd agent && npx vitest run src/engine/dispatch.test.ts` | ❌ W0 | ⬜ pending |
| Cursor advances only after all followers attempted (BUY not idempotent) | REQ-05 | D-61 | T-correctness (double-pull) | No re-dispatch of attempted BUYs on restart | unit (vitest) | `cd agent && npx vitest run src/engine/cursor.test.ts` | ❌ W0 | ⬜ pending |
| Forward-only filter uses signal `timestamp`, not block number | REQ-05 | D-62 | — | `mirroredAt` (uint64 timestamp) compared to signal timestamp | unit (vitest) | `cd agent && npx vitest run src/engine/followers.test.ts` | ❌ W0 | ⬜ pending |
| Per-follower 1:1 reconcile classifier (matched/capped/no-op/skip/orphan) | REQ-02/05 | D-60/D-65 | — | Same `scaleBuyAmount` rebuilds match keys | unit (vitest) | `cd agent && npx vitest run test/reconcile.test.ts` | ⚠️ extend | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `test/SequaExecutor.t.sol` — REQ-03 contract suite: relayer-gate negative test (`test_executeTrade_revertsForNonRelayer` — non-negotiable per D-52), ceiling, pause, slippage, router pinning, non-custodial post-call balance assertion.
- [ ] `agent/src/engine/scaling.test.ts` — REQ-05 D-50 pure scaling (determinism / floor / clamp / `capped`).
- [ ] `agent/src/engine/cursor.test.ts` + `followers.test.ts` + `dispatch.test.ts` — D-61 / D-62 / D-51 pure logic.
- [ ] Extend `agent/scripts/reconcile.test.ts` — source-vs-follower classifier buckets (D-60 / D-65).
- [ ] No new framework install — Forge + vitest already present.

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| End-to-end live mirror on Sepolia (2-follower demo) | REQ-02/03/05 | Requires live chain state (funded followers, live relayer, real `SignalRecorded` events) — not reproducible in a pure unit harness | Fund 2 follower EOAs with different USDC capital; `approve(executor, cap)` all 4 tokens; run the engine; trigger a source signal; then `cd agent && npx tsx scripts/reconcile.ts --assert` must exit 0 (orphan == 0). This is the D-65 phase acceptance gate. |

*The live `--assert` reconcile is CLI-automatable but runs against live Sepolia, so it is gated here as the phase's integration acceptance rather than a per-commit unit.*

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references (`test/SequaExecutor.t.sol`, `agent/src/engine/*.test.ts`, extended `reconcile.test.ts`)
- [ ] No watch-mode flags (`vitest run`, not `vitest`)
- [ ] Feedback latency < 30s
- [ ] `nyquist_compliant: true` set in frontmatter (after planner binds task IDs and every behavior row has a task)

**Approval:** pending
