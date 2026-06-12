# Phase 2: Mirror execution - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-06-12
**Phase:** 2-mirror-execution
**Areas discussed:** Capital scaling + SELL, Executor auth + relayer, FollowRegistry reuse, Engine ingest + demo, Kill switch design, Per-token cap enforcement, Mirror verifiability artifact, Failure + mid-stream joins, Approval set + capital unit, Mirror acceptance gate, Engine hosting, Mirror latency target

---

## Capital scaling + SELL reconstruction

| Option | Description | Selected |
|--------|-------------|----------|
| Proportional to capital | followerAmountIn = sourceAmountIn × (followerCapital / sourceBaseline); on-chain capital drives behavior | ✓ |
| Fixed flat scale | Every follower buys a fixed notional (scope-cut #4); simplest, weakest fidelity | |
| You decide | — | |

**User's choice (BUY):** Proportional to capital → **D-50**.
**Notes:** Read followerCapital from on-chain FollowRegistry record; define sourceBaseline explicitly (source's starting USDC) so the ratio is auditable; scale in token decimals, round DOWN (never exceed committed capital); clamp to committed capital + risk cap if configured, record when capped (graceful degrade); deterministic, no float drift; surface proportionality in the card as a trust signal.

| Option | Description | Selected |
|--------|-------------|----------|
| Flat-sell follower balance | Read on-chain balance, sell 100%; balance = mirrored position; restart-safe | ✓ |
| Track per-follower position | Off-chain ledger of mirrored holdings; precise but desync/restart failure modes | |
| You decide | — | |

**User's choice (SELL):** Flat-sell follower balance → **D-51**.
**Notes:** No ledger (chain balance is source of truth); zero/dust balance = graceful no-op; decimal-exact full close; idempotent against double-fire by construction; keep non-custodial via scoped executor.

---

## Executor auth + relayer

| Option | Description | Selected |
|--------|-------------|----------|
| Gated to Sequa relayer | onlyRelayer; layered defenses; matches DEC-003 backend signer | ✓ |
| Open, allowance-only | Anyone calls; allowance/cap/slippage/router only; griefing risk | |
| You decide | — | |

**User's choice:** Gated to Sequa relayer → **D-52**.
**Notes:** onlyRelayer modifier (allowlisted, owner-settable, rotatable, logged); keep relayer gate + scoped allowance/cap + slippage/whitelisted-router as independent layers; tight router allowlist; mandatory negative test (reverts for non-relayer, succeeds for relayer).

| Option | Description | Selected |
|--------|-------------|----------|
| Dedicated relayer EOA | Fresh throwaway Sepolia key, gas-only, separate from agent/noise | ✓ |
| Reuse agent operator EOA | Violates one-process-per-key nonce rule | |
| You decide | — | |

**User's choice:** Dedicated relayer EOA → **D-53**.

| Option | Description | Selected |
|--------|-------------|----------|
| Engine re-quotes per follower | QuoterV2 re-quote (reuse quote.ts) + executor slippage ceiling | ✓ |
| Executor self-quotes on-chain | QuoterV2 staticcall inside executeTrade; heavier | |
| You decide | — | |

**User's choice:** Engine re-quotes per follower → **D-54**.

---

## FollowRegistry reuse

| Option | Description | Selected |
|--------|-------------|----------|
| Reuse skeleton as-is | 0x8d55… untouched; engine reads graph; zero redeploy churn | ✓ |
| Redeploy hardened | sourceId validation + executor wiring + lint fix; redeploy/re-verify cost | |
| You decide | — | |

**User's choice:** Reuse skeleton as-is → **D-55**.
**Notes:** ITradeExecutor lint stays an accepted info-level note; followregistry-itradeexecutor-anchor.md TODO stays open (reviewed, not folded).

---

## Engine ingest + demo

| Option | Description | Selected |
|--------|-------------|----------|
| Chunked poll + cursor | Chunked getLogs from persisted block cursor (reconcile.ts pattern); restart-safe | ✓ |
| Live watchEvent | Real-time subscription; drops on RPC hiccups; needs catch-up anyway | |
| You decide | — | |

**User's choice:** Chunked poll + cursor → **D-56**.

| Option | Description | Selected |
|--------|-------------|----------|
| 2 followers, different capital | Proves proportional scaling + dispatch-to-all on camera; engine handles N | ✓ |
| Single follower | Lowest-risk floor; can't show proportionality | |
| You decide | — | |

**User's choice:** 2 followers, different capital → **D-57** (1-follower fallback documented).

---

## Kill switch design

| Option | Description | Selected |
|--------|-------------|----------|
| Global halt only | One paused flag; all executeTrade reverts; matches ITradeExecutor.kill() | ✓ |
| Global + per-token | Per-token disable map; more state/surface | |
| You decide | — | |

**User's choice:** Global halt only → **D-58** (scope).
**Notes:** Custody invariant — followers always self-revoke via approve(executor,0) regardless of pause.

| Option | Description | Selected |
|--------|-------------|----------|
| Owner trips + clears | Owner-only both directions; reuses Ownable | ✓ |
| Relayer trips, owner clears | Fail-safe variant; faster incident response | |
| You decide | — | |

**User's choice:** Owner trips + clears → **D-58** (control).

---

## Per-token cap enforcement

| Option | Description | Selected |
|--------|-------------|----------|
| Allowance + executor ceiling | Follower allowance + owner-settable per-token per-trade ceiling | ✓ |
| Allowance only | ERC-20 allowance sole cap; relayer could spend full allowance in one trade | |
| You decide | — | |

**User's choice:** Allowance + executor ceiling → **D-59**.

---

## Mirror verifiability artifact

| Option | Description | Selected |
|--------|-------------|----------|
| Extend reconcile.ts now | Pair follower executeTrade swaps with source signals; Phase 2 acceptance artifact | ✓ |
| Defer to Phase 4 | Source-side only in Phase 2; no mirror proof until later | |
| You decide | — | |

**User's choice:** Extend reconcile.ts now → **D-60**.

---

## Failure + mid-stream joins

| Option | Description | Selected |
|--------|-------------|----------|
| Isolate + skip (bounded retry) | Per-follower isolation; cursor advances after all attempted | ✓ |
| Retry-then-halt | One stuck follower blocks the whole stream | |
| You decide | — | |

**User's choice:** Isolate + skip (bounded retry) → **D-61**.

| Option | Description | Selected |
|--------|-------------|----------|
| Forward-only from mirroredAt | Mirror only signals at/after mirroredAt; no backfill | ✓ |
| Backfill to current position | Catch late joiners up; position-reconstruction path | |
| You decide | — | |

**User's choice:** Forward-only from mirroredAt → **D-62**.

---

## Approval set + capital unit

| Option | Description | Selected |
|--------|-------------|----------|
| Approve all 4 up front | USDC + WMNT/mETH/WETH at follow; no mid-stream approval | ✓ |
| USDC up front, tokens lazy | Just-in-time token approval before first SELL; can stall mid-demo | |
| You decide | — | |

**User's choice:** Approve all 4 up front → **D-63** (clarifies REQ-09 "three tradeable tokens" to 4 incl. USDC).

| Option | Description | Selected |
|--------|-------------|----------|
| USDC 6-decimal base units | capital = raw base units; exact ratio with sourceBaseline | ✓ |
| Whole USDC (integer dollars) | Integer dollars × 1e6; loses sub-dollar precision; unit-mismatch risk | |
| You decide | — | |

**User's choice:** USDC 6-decimal base units → **D-64**.

---

## Mirror acceptance gate

| Option | Description | Selected |
|--------|-------------|----------|
| Per-follower 1:1 reconcile | Every dispatched signal reconciles to a settled follower swap; classified non-orphans; --assert non-zero on orphan | ✓ |
| End-to-end demo tx only | One mirror tx captured; no rigorous multi-signal proof | |
| You decide | — | |

**User's choice:** Per-follower 1:1 reconcile → **D-65** (mirrors D-40).

---

## Engine hosting

| Option | Description | Selected |
|--------|-------------|----------|
| Co-host with agent | Same box, separate process + relayer key + /healthz; aligns Phase-1 hosting | ✓ |
| Separate host | Own host/VPS; more ops surface | |
| You decide | — | |

**User's choice:** Co-host with agent → **D-66** (~2026-06-13 VPS trigger now covers both processes).

---

## Mirror latency target

| Option | Description | Selected |
|--------|-------------|----------|
| Faster poll ~5-10s | Mirror lands ~10-30s on camera; source agent stays 30s | ✓ |
| Match agent 30s | Uniform; mirror feels laggy on camera | |
| You decide | — | |

**User's choice:** Faster poll ~5-10s → **D-67** (within D-34 best-effort envelope).

---

## Claude's Discretion

- Token-pull mechanics inside `executeTrade` (transferFrom → router approve → `exactInputSingle` with `recipient = follower`); signal direction derivation (BUY = tokenIn==USDC, SELL = tokenOut==USDC).
- Engine repo layout, cursor persistence mechanism, `assertConfig`-style fail-closed boot guard, exact retry counts/backoff, exact per-token executor ceiling values, exact `sourceBaseline` constant, `/healthz` field set, poll-chunk size, follower-set discovery (event-driven vs periodic re-read).
- `SequaExecutor` deploy/verify script style; writing executor + relayer addresses back into `addresses.json` / `SequaConstants.sol`.

## Deferred Ideas

- Harden/redeploy FollowRegistry (sourceId validation, executor pinning, lint fix) — deferred under deadline.
- Per-token kill granularity; backfill for late joiners — rejected for timeline.
- Always-on VPS for agent + engine — deferred per Phase-1 decision; ~2026-06-13 trigger covers both.
- Live ERC-8004 reputation accrual → Phase 3. One-tap mirror UI / agent-card Verify / your-follows → Phase 4.
- `followregistry-itradeexecutor-anchor.md` — reviewed, not folded (FollowRegistry untouched per D-55).
