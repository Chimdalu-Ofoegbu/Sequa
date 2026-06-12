---
phase: 02-mirror-execution
plan: 01
subsystem: contracts (test scaffold)
tags: [forge, tdd, red, REQ-03, SequaExecutor, security, non-custodial]
requires:
  - "test/FollowRegistry.t.sol cheatcode patterns (vm.prank, vm.expectRevert selector+arg forms, vm.expectEmit)"
  - "src/mocks/MockERC20.sol (ctor name,symbol,decimals + public mint)"
  - "lib/v3-periphery/contracts/interfaces/ISwapRouter.sol (8-field ExactInputSingleParams)"
  - "agent/src/chain/reconcile-shared.ts SIGNAL_TUPLE_PARAMS (5-field signal shape)"
provides:
  - "test/SequaExecutor.t.sol — RED Forge suite for the REQ-03 SequaExecutor security surface"
  - "test/mocks/MockSwapRouter.sol — deterministic in-process UniV3 router for executor unit tests"
affects:
  - "Plan 02-03 (SequaExecutor.sol implementation) — implements against this RED suite; turns it GREEN"
tech-stack:
  added: []
  patterns:
    - "TDD RED-before-implementation gate: test suite references src/SequaExecutor.sol before it exists"
    - "Deterministic in-process swap mock (no Sepolia fork) — 8-field deadline-bearing struct (D-43)"
    - "Non-custodial invariant assertion: executor token balances == 0 after settle"
key-files:
  created:
    - "test/mocks/MockSwapRouter.sol"
    - "test/SequaExecutor.t.sol"
  modified: []
decisions:
  - "MockSwapRouter declares the 8-field ExactInputSingleParams WITH deadline (matches vendored original SwapRouter selector 0x414bf389, NOT SwapRouter02) — proves the executor builds the deadline-bearing struct (D-43)"
  - "Relayer/follower test actors pinned to valid hex literals (0xBEEF / 0xF0110133) after an initial invalid-hex address literal was caught and fixed pre-commit"
  - "5-field signal tuple in _signal() mirrors SIGNAL_TUPLE_PARAMS exactly — never the 8-field router struct (kept distinct per the RESEARCH anti-pattern)"
metrics:
  duration: "~3 min"
  tasks: 2
  files: 2
  completed: "2026-06-12"
---

# Phase 2 Plan 01: SequaExecutor Test Scaffold (RED) Summary

Wave-0 TDD scaffold for the REQ-03 SequaExecutor security surface: a deterministic in-process `MockSwapRouter` plus a RED `test/SequaExecutor.t.sol` Forge suite (6 named tests including the mandatory D-52 non-relayer-revert) that compiles against `src/SequaExecutor.sol` before it exists, so Plan 02-03 implements against a failing suite (TDD gate).

## What Was Built

### Task 1 — `test/mocks/MockSwapRouter.sol` (commit `81ed636`)
A deterministic stand-in for the live UniV3-fork SwapRouter so `executeTrade` runs in-process (no Sepolia fork). It declares the SAME 8-field `ExactInputSingleParams` struct WITH `deadline` as the vendored `lib/v3-periphery/.../ISwapRouter.sol` (selector `0x414bf389`, NOT SwapRouter02 — D-43). `exactInputSingle`:
- requires a live `deadline` (proves the executor passes one),
- pulls `amountIn` from `msg.sender` via the executor's transient approval,
- computes a deterministic `amountOut = amountIn * rateNum / rateDen` (test-settable via `setRate`),
- enforces the `amountOutMinimum` floor (drives the slippage/minOut revert),
- delivers `amountOut` of `tokenOut` to `recipient` — enabling both the follower-receives assertion and the non-custodial residual==0 assertion.

Verification: `forge build --contracts test/mocks/MockSwapRouter.sol` — zero compile errors, artifact emitted at `out/MockSwapRouter.sol/MockSwapRouter.json`. Greps for `uint256 deadline` and `transfer(p.recipient` both matched.

### Task 2 — `test/SequaExecutor.t.sol` (commit `bfb8b78`)
A Forge suite mirroring `test/FollowRegistry.t.sol` (labeled actors, `vm.prank`, selector + arg-bearing `vm.expectRevert`, test-contract-level event re-declarations). `setUp()` deploys a `MockSwapRouter`, three `MockERC20` (usdc 6-dec tokenIn; wmnt/weth 18-dec tokenOut set), and `SequaExecutor(address(mockRouter))`; mints USDC to the follower and tokenOut into the mock; and `vm.prank(follower)` to `approve(executor, max)`. A `_signal()` helper encodes the 5-field tuple `(usdc, wmnt, 100e6, 0, 3000)` — the same shape as `SIGNAL_TUPLE_PARAMS`.

The 6 named tests (exact names the validation map references):

| Test | Decision | Threat | Asserts |
|------|----------|--------|---------|
| `test_executeTrade_revertsForNonRelayer` (MANDATORY) | D-52 | T-02-01 spoofing | non-relayer caller reverts `NotRelayer(address(this))` |
| `test_executeTrade_succeedsForRelayer` | D-50/D-52 | T-02-02 custody | tokenOut lands in follower wallet AND `usdc/wmnt.balanceOf(executor) == 0` (non-custodial) |
| `test_executeTrade_revertsAboveCeiling` | D-59 | T-02-03 elevation | ceiling 50e6 < 100e6 signal → `AmountExceedsCeiling(usdc,100e6,50e6)` |
| `test_executeTrade_revertsWhenPaused` | D-58 | T-02-04 DoS | paused → reverts AND follower `approve(executor,0)` self-revoke still works |
| `test_executeTrade_respectsMinOut` | D-54 | T-02-05 sandwich | `setRate(1,2)` + minOut 100e6 (unreachable) → reverts |
| `test_router_isPinned` | D-43/DEC-001 | T-02-06 fund redirect | `router() == mockRouter` AND `!= dead FusionX 0x8fC0…6E36` |

Verification: `forge test --match-contract SequaExecutorTest --list` — the suite is RED with exactly ONE compile error: `Source "src/SequaExecutor.sol" not found`. No other error exists (confirmed by grep: 1 `Error (` line, 0 errors not referencing `SequaExecutor.sol`). This is the EXPECTED, CORRECT Wave-0 state — the suite is RED only because the implementation is unwritten, and Plan 02-03 turns it GREEN.

## RED Status (Expected — Not a Failure)

Per the plan's own acceptance criteria and the objective, a compile failure caused ONLY by the missing `src/SequaExecutor.sol` is the correct Wave-0 TDD-gate state. No `SequaExecutor.sol` stub was added; the suite is intentionally left RED for Plan 02-03 to satisfy. Every acceptance grep (all 6 test names, the residual==0 assertion, the D-58 self-revoke assertion) matched, and Task 1's mock compiles clean independently.

## TDD Gate Compliance

This plan is the RED gate of the plan-level TDD cycle for the SequaExecutor feature (this plan type is `execute`, wave 0). Two `test(02-01)` commits establish the failing suite:
- `81ed636` — `test(02-01)`: MockSwapRouter (test harness)
- `bfb8b78` — `test(02-01)`: RED SequaExecutor suite

The GREEN gate (`feat(...)` implementing `src/SequaExecutor.sol`) lands in Plan 02-03, as the plan specifies. No GREEN commit is expected in this plan.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Invalid hex address literals in test actors**
- **Found during:** Task 2 (immediately after first Write, before any commit)
- **Issue:** Initial draft used `address(0xRELAYER)` and `address(0xF0110123)` — `0xRELAYER` contains non-hex characters and `0xF0110123` was fine but paired with the invalid one. As written this would have been a second compile error unrelated to the missing `SequaExecutor.sol`, contaminating the "RED only because of the missing implementation" acceptance criterion.
- **Fix:** Replaced with valid hex literals `address(0xBEEF)` (relayer) and `address(0xF0110133)` (follower).
- **Files modified:** test/SequaExecutor.t.sol
- **Commit:** bfb8b78 (fixed pre-commit; never committed in the broken state)
- **Verification:** the final `--list` produced exactly one error, and it references only `src/SequaExecutor.sol` (the intended RED).

No other deviations — both tasks executed as written. No authentication gates. No architectural decisions required.

## Known Stubs

`test/mocks/MockSwapRouter.sol` is a deterministic test double by design (not a production stub) — it is the plan's intended Task 1 artifact and lives under `test/`, never shipped. No UI-facing or data-source stubs were introduced.

## Threat Flags

None — this plan introduces only test-side surface (a test contract and a test mock under `test/`). No new production network endpoints, auth paths, file access, or schema changes. Every test maps to an existing entry in the plan's STRIDE register (T-02-01 … T-02-06).

## Self-Check: PASSED

- FOUND: test/mocks/MockSwapRouter.sol
- FOUND: test/SequaExecutor.t.sol
- FOUND commit 81ed636 (MockSwapRouter)
- FOUND commit bfb8b78 (SequaExecutor RED suite)
- All 6 named test functions present by exact name; non-custodial residual==0 assertion present; D-58 self-revoke assertion present.
- Suite RED solely due to missing src/SequaExecutor.sol (1 compile error, 0 unrelated errors) — expected Wave-0 state.
