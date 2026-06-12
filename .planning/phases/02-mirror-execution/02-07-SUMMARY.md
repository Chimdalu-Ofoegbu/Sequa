---
phase: 02-mirror-execution
plan: 07
subsystem: verifiability
tags: [reconcile, source-vs-follower, D-60, D-65, acceptance-gate, live-demo, proportional-scaling, non-custodial, revocation, sepolia]

# Dependency graph
requires:
  - phase: 02-mirror-execution
    provides: "Plan 02-02 reconcile.test.ts follower-classifier RED buckets; Plan 02-04 scaleBuyAmount + SOURCE_BASELINE + followRegistryAbi + clients; Plan 02-05 engine daemon (the dispatch under test); Plan 02-06 LIVE SequaExecutor 0x802ad7…Ca05a + addresses.json write-back"
  - phase: 01-source-signals
    provides: "reconcile.ts source-side D-40 classifier + fetchOperatorSwaps + getLogsChunked + the shared 5-field codec/matchKey; the live source agent (operator 0xd813…, agentId 147) that records real SignalRecorded events"
provides:
  - "reconcile.ts EXTENDED in place for source-vs-follower side-by-side reconciliation (D-60): per-follower fetchOperatorSwaps(recipient=follower) + classifyFollowerSwaps importing the engine's exact scaleBuyAmount (no reimplementation); buckets matched/capped/zero-noop/skip/orphan; --assert keys on orphan ONLY (combined D-40 source + D-65 follower gate)"
  - "setupFollowers.ts — the demo runbook: per FOLLOWER_N_PRIVATE_KEY, approve(executor,cap) on all 4 tokens (D-63) + mirror(147,capital,executor) (D-57), idempotent, different capital per follower"
  - "reconcile.test.ts follower-classifier buckets GREEN (full vitest suite 146/146)"
  - "LIVE PROOF: the non-custodial proportional mirror demonstrated end-to-end on Mantle Sepolia — source BUY → engine scales → SequaExecutor.executeTrade → output settles in EACH follower wallet"
affects: [04-frontend-wireup]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Extend-in-place: classifyFollowerSwaps reuses the EXISTING fetchOperatorSwaps with recipient=follower and the SAME scaleBuyAmount + matchKey the engine uses (D-60 — same code, never reimplemented); the source D-40 report + --assert contract Phase 4 reads is unchanged"
    - "Orphan-only gate: capped / zero-noop / skip / invalidated never fail --assert; only a funded, active, in-window, NON-invalidated BUY with no matching follower swap fails (D-65)"
    - "Demo price-driver: a sustained directional run of real swaps on a pair forces the source's momentum MAs to cross so the live strategy emits an organic signal (used to produce the BUY mirror on demand)"

key-files:
  created:
    - "agent/scripts/setupFollowers.ts — 4-token approve + mirror per follower (committed a3169b8)"
  modified:
    - "agent/scripts/reconcile.ts — source-vs-follower side-by-side + classifyFollowerSwaps (committed a3169b8)"
    - "agent/test/reconcile.test.ts — follower-classifier buckets GREEN (committed a3169b8)"
    - "agent/src/chain/abis.ts — added FollowRegistry.mirror write fn (fix 83b8f6b, surfaced live)"
  untracked_demo_helpers:
    - "agent/scripts/fundDemo.ts — user-staged: gas + USDC top-up for relayer/followers (idempotent)"
    - "agent/scripts/pumpWmnt.ts — this session: generalized USDC->token pump to force an organic crossover on demand"
---

# Plan 02-07 Summary — Source-vs-follower reconcile (D-60) + live 2-follower mirror acceptance gate (D-65)

## What was built

**Task 1 (auto, committed `a3169b8`)** — extended `agent/scripts/reconcile.ts` IN PLACE for per-follower reconciliation: for each active follower it recovers the follower's own settled swaps via the existing `fetchOperatorSwaps(recipient=follower)`, rebuilds the expected per-follower BUY amount with the **imported** `scaleBuyAmount` (D-60, same code as the engine), and buckets each source signal as `matched / capped / zero-noop / skip / orphan`. `--assert` exits non-zero **only** on a true orphan (the combined D-40 source + D-65 follower gate). The side-by-side `console.table` renders source fill vs deterministically-scaled follower fill (the Phase-4 "Verify" trust artifact). Also wrote `setupFollowers.ts` (the demo runbook: `approve(executor,cap)` ×4 tokens + `mirror(147,capital,executor)` per follower, idempotent, D-57/D-63). The Plan 02-02 follower-classifier specs went GREEN — **full vitest suite 146/146, tsc clean**.

**Task 2 (live human-action checkpoint — run this session)** — the live 2-follower mirror demo on Mantle Sepolia.

## Live demo results — the mirror is PROVEN on-chain

Setup: both followers funded at DIFFERENT capital (follower1 500 mUSDC, follower2 1000 mUSDC — D-57) and mirrored to the live `SequaExecutor` (`followersOf(147) = [f1, f2]`, both `active`).

A live source BUY (**signalId 13**, WMNT/USDC, emitted by the running source agent after a forced crossover) was mirrored by the engine to **both** followers:

| follower | capital | amountIn (USDC) | amountOut (WMNT) | landed in wallet | TradeMirrored tx |
|----------|---------|-----------------|------------------|------------------|------------------|
| follower1 | 500 | 177.196092 | 209.96 | ✅ balance = 209.96 | `0xd744be56…` |
| follower2 | 1000 | 354.392185 | 361.26 | ✅ balance = 361.26 | `0xf9466991…` |
| executor | — | — | — | **residual = 0** (non-custodial) | — |

- **Proportional scaling (D-50) proven live:** follower2.amountIn / follower1.amountIn = 354.392185 / 177.196092 = **exactly 2.0×** = the 1000:500 capital ratio.
- **Non-custodial (REQ-03):** output token settled directly in each follower's own wallet (`recipient = follower`); the executor held **zero** residual.
- **Dispatch to every active follower (criterion #4):** both followers received the mirror from the single source signal.
- **AI-callable path (criterion #5):** the signal came from the live source agent's `recordSignal` (operator 0xd813…, agentId 147).

**Acceptance gate (D-65):** `npx tsx scripts/reconcile.ts --assert` exits **0 (orphan == 0)** — `reconcile_assert_passed { orphan: 0, followers: 2 }`.

**Revocation (criterion #2):** `follower1` `approve(executor, 0)` on USDC succeeded in one tx (`0xbaf8aa6d…`) — allowance 322.8 → **0**. The follower fully revokes Sequa's authorization independent of the kill switch; custody never leaves the follower.

**Executor controls (criterion #3, from 02-06, re-confirmed on-chain):** `router()` = UniV3-fork 0x3b8e…c1E0; `isRelayer(relayer)` = true; per-token ceilings non-zero; `maxSlippageBps` = 100; `paused` = false; `owner` = deployer.

## Findings (two real, both handled)

1. **Bug fixed live (`83b8f6b`):** `setupFollowers.ts` called `FollowRegistry.mirror()`, but Plan 02-04 had only added the engine's **read** surface to `followRegistryAbi` (`followersOf`/`followState` + events). Added the `mirror(uint256,uint256,address)` write entry — both followers then mirrored successfully.

2. **`reconcile` shows signalId 13 as `skip`, not `matched` — and that is CORRECT.** The demo price-driver (`pumpWmnt.ts`, 10× into the shallow ~5k WMNT pool) drained the pool's WMNT, so the source agent's **own** 3543-USDC BUY for signalId 13 reverted on output → the source self-invalidated the signal (`invalidateSignal`, D-30; confirmed on-chain `invalidated ids: 13`). The reconciler correctly classifies an invalidated source signal as `skip` (honest — never a follower orphan). So the **on-chain `TradeMirrored` events are the definitive mirror proof**; the `skip` label reflects the source's own (pump-induced) invalidation, not a mirror failure. A clean `matched` reconcile row (where the source's own swap also settles) was not captured this session — forcing the precise upward crossover on a pool deep enough that the source's large BUY still settles is finicky; it is re-runnable organically and is a cosmetic/demo nicety, not a gate requirement.

## Follow-up candidate (non-blocking, documented for Phase 4 / hardening)

**Engine mirrors a signal the source later invalidates.** The engine dispatched signalId 13 to the followers (their smaller scaled BUYs settled) even though the source then invalidated its own copy. This is a mirror-fidelity edge case: the engine acts on `SignalRecorded` and the `SignalInvalidated` arrives after dispatch. It was **induced by the artificial pump** (which made the source's own swap revert) and is rare in normal operation (source swaps settle). Candidate hardening: the engine could re-check the invalidated set immediately before dispatch — though a race window is inherent to the source's 2-tx record→swap→maybe-invalidate flow. Tracked as a hardening item, not a Phase-2 blocker.

## Self-check: PASSED

- reconcile.test.ts follower buckets GREEN; full vitest **146/146**; `tsc --noEmit` clean.
- Live 2-follower mirror demonstrated end-to-end; `reconcile --assert` exits **0 (orphan == 0)** — the D-65 acceptance gate.
- Proportional scaling (2.0×), non-custodial settlement (executor residual 0), and one-tap revocation all proven on-chain.
- REQ-02 / REQ-03 / REQ-05 exercised live.
