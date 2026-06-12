# Phase 2: Mirror execution - Research

**Researched:** 2026-06-12
**Domain:** Non-custodial scoped-allowance Solidity executor (Foundry/OZ 5.0.2) + TypeScript mirror-engine daemon (Node 20+, viem 2.52.2) on Mantle Sepolia (chain 5003), routing single-hop swaps through the self-deployed Uniswap V3 fork.
**Confidence:** HIGH (the entire stack is already in-repo and on-chain-verified; the open questions resolved to concrete, codebase-grounded answers — no speculative dependencies).

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions (D-50…D-67 — research HOW, not WHETHER)

- **D-50 — BUY sizing proportional to committed capital.** `followerAmountIn = sourceAmountIn × (followerCapital / sourceBaseline)`. `followerCapital` read from `FollowRegistry.followState(sourceId, follower).capital`. `sourceBaseline` ≈ 10,000 mUSDC (D-11; **planner pins + documents the exact value**). Scale in the token's own decimals; **round DOWN**; **clamp** to committed capital (and per-follower risk cap *if configured*); when clamped, **record that the trade was capped**. Deterministic given `(sourceAmountIn, followerCapital, sourceBaseline)` — no float drift.
- **D-51 — SELL flat-sells the follower's on-chain balance.** On a source full-sell, read each follower's current on-chain balance of that token and sell 100% back to USDC via the executor. No off-chain ledger. Zero/dust → graceful no-op. Idempotent by construction.
- **D-52 — `executeTrade` is relayer-gated (`onlyRelayer`).** Allowlist is updatable owner-controlled state (rotatable without redeploy; owner-gated + logged on change). Three independent defenses: (1) relayer gate, (2) scoped allowance + cap (D-59), (3) slippage bound + whitelisted-router check. **Mandatory negative test:** reverts for non-relayer, succeeds for authorized relayer.
- **D-53 — Dedicated relayer EOA.** Fresh throwaway Sepolia key, gas-only funding, separate from agent operator and noise-bot keys (one-process-per-key nonce rule). This address goes on `SequaExecutor`'s relayer allowlist.
- **D-54 — Engine re-quotes slippage per follower.** Calls QuoterV2 (reuse `agent/src/chain/quote.ts`) per follower's scaled `amountIn`, derives fresh `minAmountOut` at the locked slippage band, passes into `executeTrade`. `SequaExecutor` enforces a hard max-slippage ceiling as defense-in-depth.
- **D-55 — Reuse the Phase-0 FollowRegistry skeleton untouched.** `0x8d5593076161321af5433742f7514172f2786aec` stays canonical. Engine reads `followersOf(sourceId)` + `followState(sourceId, follower)`; followers authorize via existing `mirror(147, capital, SequaExecutorAddress)`. No redeploy/re-verify. The `ITradeExecutor` unused-import lint stays an accepted info-level note.
- **D-56 — Chunked `getLogs` poll + persisted block cursor.** Ingest `SignalRecorded` via chunked `eth_getLogs` from a persisted last-processed block, starting at `sourceRegistryDeployBlock 39799266`. Restart-safe idempotency. Reuse the shared `decodeSignal` codec. Cursor advances past a signal only after every active follower attempted (D-61). (Rejected: live `watchEvent`.)
- **D-57 — Demo exercises 2 followers at different committed capital.** Engine built to loop over N. Documented 1-follower fallback.
- **D-58 — Global kill switch, owner-controlled.** `kill()` flips a single `paused` flag; while paused all `executeTrade` revert. Owner-only trips AND clears. Custody invariant: followers can always self-revoke via `approve(executor, 0)` independent of any pause. (Rejected: per-token kill granularity.)
- **D-59 — Two-layer cap: follower allowance + executor per-token ceiling.** Layer 1: follower's `approve(executor, capPerToken)`. Layer 2: owner-settable per-token absolute ceiling on each `executeTrade` `amountIn` (demo-small). A compromised relayer can't drain the full standing allowance in one trade.
- **D-60 — Extend `reconcile.ts` for source-vs-follower side-by-side.** Walk follower `executeTrade` swaps, pair each with its source signal via the same `matchKey` codec. Phase 2 acceptance artifact + Phase-4 "Verify" backbone. Same code, not reimplemented.
- **D-61 — Per-follower isolation + skip (bounded transient retry).** On one follower's revert: bounded retry on transient errors, then log + skip + continue. Cursor advances past a signal only once every active follower attempted. (Rejected: retry-then-halt.)
- **D-62 — Forward-only mirroring from `mirroredAt`.** Dispatch a signal at block B only to active followers whose `mirroredAt <= B`. No backfill. (Rejected: backfill-to-current-position.)
- **D-63 — Follower approves the executor on all 4 tokens up front.** USDC + WMNT + mETH + WETH, each scoped to `capPerToken`, revocable. No just-in-time mid-stream approval.
- **D-64 — `FollowRegistry.capital` denominated in USDC 6-decimal base units.** `500 USDC = 500_000000`. Same unit as `sourceBaseline`. Phase-4 UI converts dollars → base units.
- **D-65 — Per-follower 1:1 reconcile is the Phase 2 acceptance gate.** For each demo follower, every signal at/after their `mirroredAt` where they had capital/balance reconciles to exactly one settled follower swap; capped / zero-balance-no-op / isolated-skip cases classified (not orphans); `reconcile --assert` exits non-zero on any true orphan.
- **D-66 — Co-host the engine with the agent.** Same box, separate Node process, own relayer EOA, own `/healthz` (e.g. `{lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused}`).
- **D-67 — Faster ~5–10s engine poll** so source→follower lands within ~10–30s.

### Claude's Discretion (planner/researcher detail these)
- Token-pull mechanics inside `executeTrade`: `transferFrom(follower → executor, amountIn)` → transient `approve(router, amountIn)` → `router.exactInputSingle({recipient: follower, …})`. Preserve `recipient = follower`.
- Signal direction derivation: BUY when `tokenIn == USDC`, SELL when `tokenOut == USDC`, from the decoded D-07 tuple.
- Engine repo layout (extend `agent/` vs a sibling package); cursor persistence mechanism (small JSON artifact); `assertConfig`-style fail-closed boot guard; exact bounded-retry counts/backoff; exact per-token executor ceiling values; exact `sourceBaseline` constant; `/healthz` field set; poll-chunk size; follower-set discovery mechanism (event-driven from `Mirrored`/`Unmirrored` vs periodic `followersOf` re-read).
- `SequaExecutor` deploy/verify script style (mirror Phase-0/1 Foundry patterns); writing executor + relayer addresses back into `addresses.json` / `SequaConstants.sol`.

### Deferred Ideas (OUT OF SCOPE)
- Harden/redeploy FollowRegistry (sourceId validation, executor pinning, resolve ITradeExecutor lint) → deferred.
- Per-token kill granularity; backfill for late joiners → rejected.
- Always-on VPS for agent + engine → deferred (2026-06-13 trigger).
- Live ERC-8004 reputation accrual → Phase 3.
- One-tap mirror UI, agent-card "Verify" button, your-follows view → Phase 4.
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-02 | FollowRegistry mirror-trigger surface | `FollowRegistry.sol` reused untouched (D-55). Engine reads `followersOf(sourceId)` (returns `address[]`) + `followState(sourceId, follower)` (returns `(capital, executor, mirroredAt, active)`). Discovery via `Mirrored`/`Unmirrored` events or periodic re-read (§Architecture Pattern 5). The `recordSignal → mirror → execute` path stays the AI-callable on-chain function for REQ-12 (success criterion #5). No on-chain change required. |
| REQ-03 | Non-custodial execution | New `SequaExecutor.sol` (§Standard Stack, §Architecture Pattern 1) implements `ITradeExecutor`. Non-custodial invariant via `recipient = follower` on `exactInputSingle` (output lands in follower wallet; input token only transits the executor within one tx). One-tap revoke via `approve(executor, 0)` (independent of kill switch). Layered defenses: `onlyRelayer` (D-52), per-token allowance + owner ceiling (D-59), slippage ceiling + router whitelist (D-54), `Pausable` kill switch (D-58). |
| REQ-05 | Mirror engine | TS daemon (§Architecture Pattern 4) reusing `reconcile-shared.ts` codec (decode `SignalRecorded`), `quote.ts` QuoterV2 re-quote (D-54), `clients.ts`/`config.ts`/`health.ts` patterns. Chunked `getLogs` cursor poll (D-56), per-follower proportional scaling (D-50), per-follower dispatch on the relayer key with serialized nonces (D-53), per-follower isolate-and-skip (D-61), extended reconciler as the acceptance gate (D-60/D-65). |
</phase_requirements>

## Summary

Phase 2 has an unusually high confidence floor because **every external dependency is already in the repository and on-chain-verified.** The venue router, QuoterV2, FollowRegistry, SourceRegistry, the 4 mock tokens, the 3 pools, the D-07 codec, the chunked-getLogs reconciler, the QuoterV2 simulate read, the fail-closed config guard, and the `/healthz` pattern all exist and are battle-tested from Phase 1. Phase 2 is therefore **two new build artifacts** (a Solidity executor + a TypeScript daemon) wiring together components whose interfaces are already pinned, plus an **in-place extension** of `reconcile.ts`.

The single most important open question — *which Uniswap V3 router variant is the live venue* — is now **resolved with HIGH confidence**: the deployed `swapRouter` at `0x3b8e…c1E0` is the **original Uniswap V3 `SwapRouter`** (vendored at `lib/v3-periphery/contracts/SwapRouter.sol`), whose `ExactInputSingleParams` **includes the `deadline` field** (selector `0x414bf389`). It is **NOT** SwapRouter02 (which drops `deadline`, selector `0x04e45aaf`). Verified three ways: (1) the verify script deploys `SwapRouter.sol:SwapRouter`, (2) the in-repo `swapRouterAbi` is the 8-field-with-deadline struct, (3) `cast code` confirms the live address has bytecode and `cast sig` confirms the `0x414bf389` selector. `SequaExecutor.exactInputSingle` calls MUST include `deadline`. QuoterV2 `quoteExactInputSingle` (selector `0xc6a5026a`) likewise matches the in-repo `quoterV2Abi`.

**Primary recommendation:** Build `src/SequaExecutor.sol` as an `Ownable + ReentrancyGuard + Pausable` contract (all three already vendored in OZ 5.0.2) using `SafeERC20.forceApprove` for the transient router approval; build the engine as a **sibling module inside the existing `agent/` workspace** (`agent/src/engine/*` + `agent/scripts/engine.ts` + a JSON cursor) so it reuses `reconcile-shared.ts`, `quote.ts`, `clients.ts`, `config.ts`, and `health.ts` by direct import with zero duplication; dispatch per-follower with a viem `nonceManager`-equipped relayer account and **serialized (sequential `await`) writes**, never parallel.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Authorization (who may trigger a mirror) | On-chain (`SequaExecutor.onlyRelayer`) | Engine (only the relayer EOA can dispatch) | Defense must be enforced where funds move; the engine merely holds the authorized key. The contract is the trust boundary (D-52). |
| Fund movement / custody | On-chain (`SequaExecutor` `transferFrom` → swap with `recipient=follower`) | — | Non-custodial invariant is a contract property, not an engine property (REQ-03). The engine never touches follower funds. |
| Cap enforcement | On-chain (ERC-20 allowance + owner ceiling) | Engine (clamps `amountIn` to committed capital before dispatch) | Layer 1 = follower allowance; Layer 2 = executor ceiling. Engine clamp is a UX/correctness pre-filter, not the security boundary (D-59). |
| Slippage protection | On-chain (executor max-slippage ceiling) | Engine (re-quotes `minAmountOut` per follower) | Engine supplies the per-follower floor; executor independently rejects an unreasonable one (D-54). |
| Kill switch | On-chain (`Pausable`) | — | Availability control must be owner-held on-chain, not in the hot relayer process (D-58). |
| Proportional capital scaling | Engine (`followerAmountIn = sourceAmountIn × followerCapital / sourceBaseline`) | — | Deterministic off-chain math; the result feeds both the on-chain call and the verifiability record (D-50). |
| Signal ingestion / cursor | Engine (chunked `getLogs` + persisted cursor) | — | Off-chain orchestration; the chain emits events, the engine drives (D-56). |
| Follower-set discovery | Engine (reads `FollowRegistry.followersOf`/`followState`) | On-chain (FollowRegistry is the source of truth) | The follow graph lives on-chain; the engine reads it. No new on-chain surface (D-55). |
| Mirror-fidelity verification | Off-chain CLI (`reconcile.ts` extension) | On-chain (pool `Swap` logs + `SignalRecorded`) | Verifiability is a read-side reconciliation of on-chain facts, not an on-chain computation (D-60). |
| Per-follower SELL balance read | On-chain state (`balanceOf`) read by Engine | On-chain (executor pulls the full balance) | Balance IS the position (D-51); no off-chain ledger. |

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| OpenZeppelin Contracts | 5.0.2 (vendored `lib/openzeppelin-contracts`) | `Ownable`, `ReentrancyGuard`, `Pausable`, `SafeERC20` for `SequaExecutor` | Already the baseline for `FollowRegistry`/`SourceRegistry` (both `Ownable + ReentrancyGuard`). `Pausable` + `SafeERC20.forceApprove` are present and unused so far. [VERIFIED: `lib/openzeppelin-contracts/package.json` version 5.0.2; grep confirmed `SafeERC20.forceApprove`, `Pausable`, `ReentrancyGuard.nonReentrant`] |
| Foundry (forge) | repo-pinned, `auto_detect_solc=true` → solc 0.8.28 for `src/` | Compile/test/deploy/verify `SequaExecutor.sol` | The entire contract toolchain. `src/` pragma is `^0.8.20`, auto-detect resolves 0.8.28 — **verify with `--compiler-version 0.8.28`** to byte-match. [VERIFIED: `foundry.toml`] |
| viem | 2.52.2 (pinned in `agent/package.json`, installed in `agent/node_modules`) | Engine chain layer: `getLogs`, `readContract`, `simulateContract` (QuoterV2), `writeContract` (executeTrade), `nonceManager` | Already the agent's exclusive chain lib. **Do NOT introduce ethers/hardhat.** [VERIFIED: `agent/node_modules/viem/package.json` 2.52.2; `nonceManager` option present on `privateKeyToAccount`] |
| Node | >=20 | Engine runtime (tsx) | `agent/package.json` `engines.node >=20`; the engine runs as a sibling tsx process. [VERIFIED: `agent/package.json`] |
| Uniswap V3 `SwapRouter` (vendored periphery 0.7.6) | self-deployed `0x3b8e…c1E0` | `exactInputSingle` (8-field struct **with deadline**, selector `0x414bf389`) | The live venue. **Original SwapRouter, NOT SwapRouter02.** [VERIFIED: `VerifyPhase1.sh` deploys `SwapRouter.sol:SwapRouter`; `swapRouterAbi` in `abis.ts`; `cast code`/`cast sig` on chain 5003] |
| Uniswap V3 `QuoterV2` (vendored periphery 0.7.6) | self-deployed `0x9CaC…87cf` | `quoteExactInputSingle` (NON-VIEW, selector `0xc6a5026a`) for per-follower re-quote | Already wired in `quote.ts` via `simulateContract`. [VERIFIED: `abis.ts` quoterV2Abi; `cast sig`] |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| tsx | ^4.19.2 (agent devDep) | Run the engine + extended reconciler as TS directly | `npm run engine` script, mirroring `npm run agent`/`npm run reconcile`. [VERIFIED: `agent/package.json`] |
| vitest | ^2.1.8 (agent devDep) | Unit-test the pure scaling math + the extended reconcile classifier | The pure-function test discipline from `reconcile.test.ts`. [VERIFIED: `agent/package.json`] |
| forge-std | `lib/forge-std` | `Test`, `Script`, `console2`, cheatcodes (`vm.prank`, `vm.expectRevert`, `vm.expectEmit`) | `SequaExecutor.t.sol` + `DeploySequaExecutor.s.sol`. [VERIFIED: `foundry.toml` remapping; `test/FollowRegistry.t.sol`] |
| dotenv | ^16.6.1 (agent dep) | Load `RELAYER_PRIVATE_KEY` + executor address into the engine | One `import 'dotenv/config'` in the engine's config module, mirroring `config.ts`. [VERIFIED: `agent/package.json`] |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| OZ `Pausable` for kill switch | A bare `bool paused` + custom modifier | `Pausable` gives `whenNotPaused`/`paused()` for free and is already vendored; a bare bool is fewer lines but reinvents a battle-tested primitive. Use `Pausable` (`kill()` calls `_pause()`, an owner-only `unpause()` calls `_unpause()`). |
| `SafeERC20.forceApprove` for the transient router approval | raw `approve(router, amountIn)` | Mock tokens are standard ERC-20s so raw approve works, but `forceApprove` is approve-race-safe and the same number of lines via SafeERC20. Use `forceApprove` for correctness habit + non-standard-token safety. |
| Engine as a sibling module in `agent/` | A separate top-level package | A sibling reuses `reconcile-shared.ts`/`quote.ts`/`clients.ts`/`config.ts`/`health.ts` by relative import with zero duplication and one `npm install`. A separate package would need to re-export or copy the codec (violates D-40/D-60 "same code, not reimplemented"). **Strongly prefer sibling.** |
| Engine `getLogs` poll (D-56) | `watchEvent` / ws subscription | Already decided against in D-56 (subscriptions silently drop). Poll is the locked approach. |
| Persisted cursor as JSON file | SQLite / Redis | A small JSON artifact (akin to `addresses.json`) is restart-safe, git-ignorable, zero new deps, and matches the project's file-as-state convention. SQLite/Redis are over-engineering for a single-source demo. |

**Installation:** No new packages required. Everything is already installed/vendored. The only "install" is generating the relayer EOA (a key, not a dependency) and adding `RELAYER_PRIVATE_KEY` + `sequaExecutor` to `agent/.env`/`addresses.json`.

**Version verification:** All versions confirmed against the installed/vendored tree (not training data):
- OZ Contracts **5.0.2** — [VERIFIED: `lib/openzeppelin-contracts/package.json`]
- viem **2.52.2** — [VERIFIED: `agent/node_modules/viem/package.json`]
- Foundry solc resolution → **0.8.28** for `src/` — [VERIFIED: `foundry.toml` comment + Phase-1 verify script]

## Architecture Patterns

### System Architecture Diagram

```
                          ON-CHAIN (Mantle Sepolia 5003)
   ┌──────────────────┐   recordSignal(agentId,5-field tuple)   ┌─────────────────────┐
   │  Source Agent    │ ───────────────────────────────────────▶│  SourceRegistry     │
   │  (Phase-1, live  │   then exactInputSingle (operator swap)  │  0x9D23…F090        │
   │   operator EOA)  │                                          │  emits:             │
   └──────────────────┘                                          │   SignalRecorded ●  │
                                                                 │   SignalDecoded     │
                                                                 │   SignalInvalidated │
                                                                 └─────────┬───────────┘
                                                                           │ ● chunked getLogs poll
                                                                           │   from persisted cursor
                                                                           ▼   (start block 39799266)
   ┌──────────────────────────────────────── MIRROR ENGINE (Node 20 + viem, co-hosted) ────────────┐
   │                                                                                                │
   │  (A) ingest: getLogsChunked(SignalRecorded, args:{agentId}) over [cursor, latest]              │
   │       └─ decodeSignal(log.signal)  →  {tokenIn, tokenOut, amountIn, minAmountOut, fee}         │
   │           └─ direction = (tokenIn==USDC ? BUY : tokenOut==USDC ? SELL : skip)                  │
   │                                                                                                │
   │  (B) follower discovery: FollowRegistry.followersOf(147) + followState(147, f)                 │
   │       └─ filter to active && mirroredAt <= signal.recordBlock-time (D-62 forward-only)         │
   │                                                                                                │
   │  (C) PER FOLLOWER (sequential, one relayer nonce at a time):                                   │
   │       BUY : amtIn = floor(sourceAmountIn × capital / sourceBaseline); clamp to capital         │
   │       SELL: amtIn = follower.balanceOf(tokenIn)  (zero/dust ⇒ no-op skip)                      │
   │       └─ QuoterV2.quoteExactInputSingle(amtIn) → minOut = quote × (1 - slippageBps)            │
   │       └─ SequaExecutor.executeTrade(follower, encodeSignal(tokenIn,tokenOut,amtIn,minOut,fee)) │
   │            (relayer EOA signs; bounded retry on transient; isolate+skip on revert — D-61)      │
   │                                                                                                │
   │  (D) cursor advances past the signal block ONLY after every active follower attempted          │
   │  (E) /healthz {lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused}              │
   └────────────────────────────────────────────────┬───────────────────────────────────────────┘
                                                     │ executeTrade(follower, signal)  [onlyRelayer]
                                                     ▼
   ┌────────────────────────────────────────────────────────────────────────────────────────────┐
   │  SequaExecutor.sol  (NEW — Ownable + ReentrancyGuard + Pausable)                              │
   │   1. whenNotPaused (kill switch, D-58)        ┌──────────────────────────────────────────┐   │
   │   2. onlyRelayer (allowlist, D-52)            │ checks → effects → interactions (CEI)     │   │
   │   3. decode 5-field tuple; require router-whitelisted; require amountIn <= ceiling[token] │   │
   │   4. SafeERC20.safeTransferFrom(follower → executor, amountIn)   ◀── needs follower's     │   │
   │   5. SafeERC20.forceApprove(router, amountIn)                        approve(executor,cap) │   │
   │   6. ISwapRouter.exactInputSingle({..., recipient: FOLLOWER, deadline, amountOutMinimum})  │   │
   │      └─ output token settles DIRECTLY in follower wallet (non-custodial invariant)         │   │
   └─────────────────────────────────────────────────┬──────────────────────────────────────────┘
                                                      │ exactInputSingle (selector 0x414bf389, WITH deadline)
                                                      ▼
              UniV3-fork SwapRouter 0x3b8e…c1E0  →  pool Swap event (recipient == follower)
                                                      │
                                                      ▼  ● walked by extended reconcile.ts (D-60)
   ┌────────────────────────────────────────────────────────────────────────────────────────────┐
   │  reconcile.ts (EXTENDED): pair each follower Swap (recipient==follower) with its source       │
   │  signal via matchKey; classify matched / capped / zero-no-op / isolated-skip / orphan;        │
   │  --assert exits non-zero on any TRUE orphan  ← PHASE 2 ACCEPTANCE GATE (D-65)                  │
   └────────────────────────────────────────────────────────────────────────────────────────────┘
```

### Recommended Project Structure

```
src/
├── SequaExecutor.sol            # NEW — the non-custodial executor (ITradeExecutor impl)
├── interfaces/ISwapRouter.sol   # NEW or reuse vendored — minimal exactInputSingle-with-deadline surface
├── FollowRegistry.sol           # UNCHANGED (D-55)
├── SourceRegistry.sol           # UNCHANGED
└── config/SequaConstants.sol    # extend: add SEQUA_EXECUTOR_SEPOLIA + relayer note at deploy

script/
├── DeploySequaExecutor.s.sol    # NEW — mirrors DeployPhase1 pattern (forge script + write-back)
└── VerifySequaExecutor.sh       # NEW — mirrors VerifyPhase1.sh (--compiler-version 0.8.28, Etherscan V2 URL)

test/
└── SequaExecutor.t.sol          # NEW — Forge tests incl. the MANDATORY non-relayer-revert negative test

agent/
├── src/
│   ├── engine/
│   │   ├── cursor.ts            # NEW — persisted block-cursor read/write (JSON artifact)
│   │   ├── scaling.ts           # NEW — PURE: floor(sourceAmountIn × capital / sourceBaseline), clamp, cap flag
│   │   ├── followers.ts         # NEW — followersOf + followState reads; active && mirroredAt filter (D-62)
│   │   ├── dispatch.ts          # NEW — per-follower executeTrade via relayer, bounded retry, isolate+skip
│   │   └── engineConfig.ts      # NEW — assertEngineConfig() fail-closed guard (relayer key + executor addr)
│   ├── chain/
│   │   ├── reconcile-shared.ts  # REUSED verbatim (encodeSignal/decodeSignal/matchKey)
│   │   ├── quote.ts             # REUSED (QuoterV2 simulateContract re-quote, D-54)
│   │   ├── clients.ts           # REUSED + add makeRelayerWalletClient / requireRelayerKey / sequaExecutor
│   │   ├── abis.ts              # REUSED + add sequaExecutorAbi (executeTrade, kill, allowlist, setCeiling, events)
│   │   └── health.ts            # REUSED pattern; new engine health shape
│   └── index.ts                 # UNCHANGED (the source agent)
├── scripts/
│   ├── engine.ts               # NEW — the daemon entry (poll loop, ~5–10s, D-67)
│   └── reconcile.ts            # EXTENDED in place (D-60): + follower-swap walk + side-by-side classify
└── engine.cursor.json          # NEW — persisted cursor artifact (gitignored)
```

### Pattern 1: Non-Custodial Scoped-Allowance Executor (the core contract)

**What:** `SequaExecutor.executeTrade(follower, signal)` pulls exactly `amountIn` of the input token from the follower (who pre-approved the executor), routes a single-hop swap, and sends the **output directly to the follower** so the executor never holds value across transactions.

**When to use:** This IS the Phase-2 executor (DEC-003, REQ-03).

**Example (the canonical token-pull flow, Claude's Discretion item):**
```solidity
// Source: derived from src/interfaces/ITradeExecutor.sol (in-repo) + the vendored
//         lib/v3-periphery ISwapRouter.ExactInputSingleParams struct (8 fields WITH deadline).
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ITradeExecutor} from "./interfaces/ITradeExecutor.sol";

contract SequaExecutor is ITradeExecutor, Ownable, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    address public immutable router;        // the WHITELISTED UniV3-fork router (0x3b8e…c1E0) — D-52/D-54
    mapping(address => bool) public isRelayer;        // D-52 rotatable allowlist
    mapping(address => uint256) public perTokenCeiling; // D-59 layer-2 owner ceiling (raw units)
    uint16 public maxSlippageBps;           // D-54 defense-in-depth slippage ceiling

    error NotRelayer(address caller);
    error AmountExceedsCeiling(address token, uint256 amountIn, uint256 ceiling);
    error SlippageFloorTooLow(uint256 minOut, uint256 floor);

    event TradeMirrored(address indexed follower, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut);
    event RelayerSet(address indexed relayer, bool allowed);

    constructor(address router_) Ownable(msg.sender) {
        router = router_;
    }

    modifier onlyRelayer() {
        if (!isRelayer[msg.sender]) revert NotRelayer(msg.sender);
        _;
    }

    function setRelayer(address relayer, bool allowed) external onlyOwner {
        isRelayer[relayer] = allowed;          // logged on change (D-52)
        emit RelayerSet(relayer, allowed);
    }
    function setPerTokenCeiling(address token, uint256 ceiling) external onlyOwner { perTokenCeiling[token] = ceiling; }
    function setMaxSlippageBps(uint16 bps) external onlyOwner { maxSlippageBps = bps; }

    function kill() external override onlyOwner { _pause(); }      // D-58 trip
    function unkill() external onlyOwner { _unpause(); }           // D-58 owner-only clear

    /// @dev signal = abi.encode(tokenIn, tokenOut, amountIn, minAmountOut, fee) — the D-07 5-field tuple.
    function executeTrade(address follower, bytes calldata signal)
        external
        override
        nonReentrant
        whenNotPaused          // kill switch (D-58)
        onlyRelayer            // relayer gate (D-52)
    {
        (address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut, uint24 fee) =
            abi.decode(signal, (address, address, uint256, uint256, uint24));

        // ---- CHECKS (CEI) ----
        uint256 ceiling = perTokenCeiling[tokenIn];
        if (ceiling != 0 && amountIn > ceiling) revert AmountExceedsCeiling(tokenIn, amountIn, ceiling); // D-59 layer-2
        // OPTIONAL D-54 floor sanity: the relayer-supplied minAmountOut must not undercut a max-slippage
        // floor the executor would compute from its own ceiling. (Executor does NOT call QuoterV2 — D-54
        // keeps it lean; the engine supplies minAmountOut; the executor only rejects an obviously-too-low one.)

        // ---- INTERACTIONS ----
        // Pull exactly amountIn from the follower (requires follower's approve(executor, cap) — D-63).
        IERC20(tokenIn).safeTransferFrom(follower, address(this), amountIn);
        // Transient approval to the whitelisted router only (approve-race-safe).
        IERC20(tokenIn).forceApprove(router, amountIn);

        // recipient = FOLLOWER → output settles in the follower's wallet (non-custodial invariant, REQ-03).
        ISwapRouter.ExactInputSingleParams memory p = ISwapRouter.ExactInputSingleParams({
            tokenIn: tokenIn,
            tokenOut: tokenOut,
            fee: fee,
            recipient: follower,                       // <<< the load-bearing non-custodial line
            deadline: block.timestamp,                 // SwapRouter (NOT 02) REQUIRES deadline — selector 0x414bf389
            amountIn: amountIn,
            amountOutMinimum: minAmountOut,            // slippage floor (D-54)
            sqrtPriceLimitX96: 0
        });
        uint256 amountOut = ISwapRouter(router).exactInputSingle(p);

        emit TradeMirrored(follower, tokenIn, tokenOut, amountIn, amountOut);
    }
}
```

**Critical contract notes:**
- `recipient: follower` is the non-custodial invariant. The input token transits the executor for exactly the duration of the swap call; nothing is ever left in the executor (other than a possible 1-wei rounding dust the swap doesn't consume — `forceApprove(router, amountIn)` for an *exact* amount means the router pulls all of it). The negative-test surface should assert the executor's post-call token balances are ~0.
- The router is pinned via an `immutable router` set at deploy from the **UniV3-fork** address (`0x3b8e…c1E0`) — **never** the dead FusionX router (D-43). Whitelisting = "the only router this contract can ever call is the constructor-pinned one." This is stricter (and simpler) than a mutable allowlist for a single-venue demo.
- `kill()` matches the `ITradeExecutor.kill()` signature; it calls OZ `_pause()`. An owner-only `unkill()` calls `_unpause()` (D-58: owner trips AND clears).
- Follower self-revocation (`approve(executor, 0)`) is an ERC-20 action on the token, entirely outside this contract — so it works even while paused (custody flex, D-58).

### Pattern 2: Deterministic proportional scaling (PURE, unit-tested)

**What:** `followerAmountIn = floor(sourceAmountIn × followerCapital / sourceBaseline)`, clamped to committed capital, in raw base units, no float.

**When to use:** Every BUY dispatch (D-50). Keep it a pure function (`agent/src/engine/scaling.ts`) so `vitest` can fixture-test it like `reconcile.test.ts` does the classifier.

**Example:**
```typescript
// Source: derived from D-50 + the BigInt-only discipline in reconcile-shared.ts (in-repo).
/** All amounts are raw on-chain base units (bigint). sourceBaseline is in USDC 6-dec units (D-64). */
export function scaleBuyAmount(
  sourceAmountIn: bigint,   // the source's USDC amountIn (6-dec) from the decoded signal
  followerCapital: bigint,  // FollowRegistry.followState(...).capital, USDC 6-dec (D-64)
  sourceBaseline: bigint,   // the pinned ≈10_000_000000 constant (D-50/D-11)
): { amountIn: bigint; capped: boolean } {
  // Integer math only → deterministic, no float drift (feeds on-chain call + verifiability record).
  // floor is automatic with BigInt division.
  let amountIn = (sourceAmountIn * followerCapital) / sourceBaseline;
  let capped = false;
  // Clamp: a mirrored BUY must never exceed the follower's committed capital (D-50).
  if (amountIn > followerCapital) {
    amountIn = followerCapital;
    capped = true;
  }
  return { amountIn, capped };
}
```
Note: for BUY, both `sourceAmountIn` and `followerCapital`/`sourceBaseline` are USDC (6-dec), so the ratio is unit-consistent. The **clamp-to-capital** guard makes the `capped` flag a classification input for the reconciler (D-65 classifies capped, not orphan). SELL has no scaling — it reads `balanceOf` and sells 100% (D-51), so `scaling.ts` is BUY-only.

### Pattern 3: Per-follower dispatch with serialized nonce management

**What:** A single relayer EOA signs every `executeTrade`. To avoid nonce collisions (the documented viem footgun), dispatch **sequentially** (`for … await`), and attach viem's `nonceManager` to the relayer account for atomic nonce increments.

**When to use:** The engine's per-signal inner loop (D-53, D-61).

**Example:**
```typescript
// Source: viem 2.52.2 privateKeyToAccount({ nonceManager }) [VERIFIED: installed type defs]
//         + viem nonce-collision guidance (see Sources).
import { privateKeyToAccount, nonceManager } from 'viem/accounts';
import { createWalletClient, http } from 'viem';

const relayer = privateKeyToAccount(requireRelayerKey(), { nonceManager }); // atomic nonce increments
const wallet  = createWalletClient({ account: relayer, chain: mantleSepolia, transport: http(RPC) });

// Per signal: iterate active followers SEQUENTIALLY (never Promise.all — that races the nonce).
for (const follower of activeFollowers) {
  try {
    const dispatched = await dispatchToFollower(wallet, relayer, executor, signal, follower); // awaited
    if (!dispatched) continue; // zero/dust SELL no-op (D-51) — classified, not an error
  } catch (err) {
    // D-61: bounded retry on transient already happened inside dispatchToFollower; here we isolate+skip.
    log({ event: 'follower_dispatch_skipped', follower, signalId, err: String(err) });
    continue; // one follower's failure never blocks the rest
  }
}
// Only AFTER every active follower attempted: advance the cursor past this signal's block (D-56/D-61).
```
**Why sequential, not parallel:** viem explicitly documents that many/parallel txs from one account can produce nonce collisions, and that a *failed* `writeContract` (e.g. gas-estimation revert) still increments the manager's nonce, creating a gap that stalls subsequent txs. Sequential `await` with a per-call try/catch sidesteps both: each tx confirms (or is retried/skipped) before the next is signed. This also matches the project's one-process-per-key rule (D-53) — the engine is the only process using the relayer key.

### Pattern 4: Chunked getLogs cursor poll (reuse the proven reconciler discipline)

**What:** The engine's ingest loop is the same bounded-scan pattern as `reconcile.ts`'s `getLogsChunked` — page `eth_getLogs` in ≤9000-block windows from a persisted cursor to `latest`, decode each `SignalRecorded`, dispatch, then persist the new cursor.

**When to use:** The engine main loop (D-56, D-67).

**Example:**
```typescript
// Source: agent/scripts/reconcile.ts getLogsChunked + DEFAULT_RECONCILE_BLOCK_CHUNK (in-repo, D-56).
import { getAbiItem, decodeEventLog } from 'viem';
const signalRecordedEvent = getAbiItem({ abi: sourceRegistryAbi, name: 'SignalRecorded' });

async function pollOnce(pub, cfg, cursor: bigint): Promise<bigint> {
  const latest = await pub.getBlockNumber();
  if (latest < cursor) return cursor; // RPC reorg/lag guard
  const logs = await getLogsChunked(pub, cursor, latest, BLOCK_CHUNK, {
    address: cfg.sourceRegistry,
    event: signalRecordedEvent,
    args: { agentId: cfg.agentId },
  });
  for (const log of logs) {
    const { args } = decodeEventLog({ abi: sourceRegistryAbi, data: log.data, topics: log.topics });
    const decoded = decodeSignal(args.signal); // SHARED codec (D-40/D-56) — never reimplement
    await dispatchSignalToAllFollowers(decoded, log.blockNumber, cfg);
    // persist AFTER all followers attempted for THIS signal (D-61) — finer-grained than once-per-poll
    await writeCursor(log.blockNumber + 1n);
  }
  return latest + 1n;
}
```
Cursor granularity tradeoff: persisting after **each signal's** followers complete (rather than once per poll) bounds re-execution on restart to at most the in-flight signal. Because `executeTrade` is **not** idempotent for BUYs (re-dispatching re-pulls capital), the cursor must be conservative — advance only past fully-attempted signals. SELLs are idempotent (D-51: re-selling a zero balance is a no-op), so a SELL re-fire is safe; BUYs are the case that mandates careful cursor discipline.

### Pattern 5: Follower discovery — active + forward-only filter

**What:** Read `followersOf(147)` → `address[]`, then `followState(147, follower)` per follower → `(capital, executor, mirroredAt, active)`; keep only `active == true` AND `executor == sequaExecutor` AND the signal is at/after the follower's `mirroredAt` (D-62).

**When to use:** Before dispatching each signal (D-55, D-62).

**Example:**
```typescript
// Source: src/FollowRegistry.sol followersOf/followState surface (in-repo, D-55).
const followers = await pub.readContract({ address: followRegistry, abi: followRegistryAbi,
  functionName: 'followersOf', args: [agentId] }) as Address[];

const active = [];
for (const f of followers) {
  const [capital, executor, mirroredAt, isActive] = await pub.readContract({
    address: followRegistry, abi: followRegistryAbi, functionName: 'followState', args: [agentId, f],
  }) as [bigint, Address, bigint, boolean];
  // D-62 forward-only: mirroredAt is a block.timestamp (uint64). The signal carries a timestamp too
  // (SignalRecorded.timestamp). Compare timestamps, not block numbers (mirroredAt is a timestamp).
  if (isActive && getAddress(executor) === sequaExecutor && mirroredAt <= signalTimestamp) {
    active.push({ follower: f, capital });
  }
}
```
**Discovery mechanism (Claude's Discretion):** For a 1–2 follower demo, a **periodic `followersOf` re-read each poll** is simplest and correct (the array is tiny). Event-driven tracking of `Mirrored`/`Unmirrored` is the scale answer but unnecessary here; recommend periodic re-read with a note that event-driven is the Phase-4/scale path. **IMPORTANT:** `mirroredAt` from `followState` is a `uint64` **block.timestamp** (see `FollowRegistry.mirror`: `mirroredAt: uint64(block.timestamp)`), so D-62's forward-only gate must compare against the signal's **timestamp** (`SignalRecorded.timestamp`), not its block number. This is a real correctness subtlety the planner must surface.

### Anti-Patterns to Avoid

- **Using SwapRouter02's struct (no `deadline`).** The live router is the original SwapRouter (`0x414bf389`). Omitting `deadline` from `ExactInputSingleParams` produces an ABI mismatch and the call reverts. Always include `deadline`.
- **Parallel `Promise.all` dispatch over followers on the relayer key.** Races the nonce; viem documents this footgun. Dispatch sequentially.
- **Re-implementing the signal codec or the `matchKey` join in the engine/extended reconciler.** D-40/D-56/D-60 mandate importing `reconcile-shared.ts`. A second encoder is a divergence bug waiting to happen.
- **Advancing the cursor before all followers of a signal are attempted.** Loses the un-attempted followers' mirror on restart (violates D-61 / criterion #4).
- **Letting the executor hold funds between txs.** Any flow other than pull→swap-with-`recipient=follower` breaks the non-custodial invariant (REQ-03).
- **Comparing `mirroredAt` (timestamp) against a block number.** D-62 gate must be timestamp-vs-timestamp.
- **Sharing the operator/noise-bot key with the relayer.** Violates D-53 + the one-process-per-key nonce rule; would collide with the agent's `recordSignal→swap` loop.
- **Whitelisting the FusionX router from `SequaConstants` (`FUSIONX_*_SEPOLIA`).** Those are codesize-0 dead addresses (D-43). Pin the `UNIV3_SWAP_ROUTER_SEPOLIA`.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Access control / ownership | A custom owner mapping | OZ `Ownable` (already inherited by both registries) | Battle-tested, `onlyOwner` + 2-step transfer available, consistent with repo. |
| Reentrancy protection | A custom mutex bool | OZ `ReentrancyGuard.nonReentrant` | Already the repo baseline; CONTEXT mandates `nonReentrant` on `executeTrade`. |
| Kill switch state machine | A bare `bool paused` + custom modifiers | OZ `Pausable` (`_pause`/`_unpause`/`whenNotPaused`/`paused()`) | Vendored, fewer bugs, matches `kill()`/`unkill()` cleanly (D-58). |
| ERC-20 transfer/approve safety | raw `transferFrom`/`approve` | OZ `SafeERC20` (`safeTransferFrom`, `forceApprove`) | Handles non-standard/no-return tokens + approve-race; `forceApprove` present in 5.0.2. |
| Signal encode/decode + match | A new codec in the engine | `agent/src/chain/reconcile-shared.ts` (`encodeSignal`/`decodeSignal`/`matchKey`) | D-40/D-56/D-60: one codec, byte-asserted against `cast abi-encode`. |
| QuoterV2 read | A view/static `readContract` | `agent/src/chain/quote.ts` (`simulateContract`) | QuoterV2 is NON-VIEW — a static read reverts (the documented Pitfall 2). |
| Chunked log scanning | A fresh paginator | `getLogsChunked` exported from `reconcile.ts` | The public Mantle RPC caps the getLogs range; 9000-block chunking is proven. |
| Fail-closed boot config | Ad-hoc env reads | The `assertConfig()` pattern from `config.ts` | W3 fail-closed: refuse to boot on unset relayer key / executor address. |
| `/healthz` server | A new HTTP framework | The `health.ts` `startHealthServer` pattern | Tiny `node:http` server, already proven, just a new response shape. |
| Receipt-wait with timeout | Bare `waitForTransactionReceipt` | The `waitForReceipt` bounded-timeout+retry helper in `recordSignal.ts` | A stuck tx must not wedge the dispatch loop (the Phase-1 Pitfall-5 lesson). |
| Deploy + verify + write-back | Manual `forge create` + manual JSON edit | The `DeployPhase1.s.sol` + `VerifyPhase1.sh` + `deployments/sepolia.json` pattern | Write-back keeps `addresses.json` the single source of truth the engine/reconciler/Phase-4 read. |

**Key insight:** Phase 2 is almost entirely *composition of existing, verified primitives*. The genuinely new logic is (a) the `executeTrade` token-pull-and-route body, (b) the pure scaling function, and (c) the per-follower dispatch loop. Everything else — codec, quote, log-scan, config guard, health, deploy/verify scaffolding — is reuse. The risk is in *wiring*, not invention; treat any urge to write a new codec/paginator/quoter-read as a red flag.

## Common Pitfalls

### Pitfall 1: Wrong router variant (SwapRouter vs SwapRouter02)
**What goes wrong:** Building `executeTrade` against SwapRouter02's `ExactInputSingleParams` (no `deadline`) → the live router (original SwapRouter, `0x414bf389`) rejects the calldata; every mirror reverts.
**Why it happens:** Most current Uniswap docs/examples show SwapRouter02. This venue is the *original* SwapRouter.
**How to avoid:** Include `deadline` in the struct (use `block.timestamp` or `block.timestamp + buffer`). Confirmed selector `0x414bf389`. [VERIFIED on chain 5003 + `swapRouterAbi` + `ISwapRouter.sol`]
**Warning signs:** `executeTrade` reverts with no clear ERC-20/router reason; the calldata selector you encode is `0x04e45aaf` (the 02 variant) instead of `0x414bf389`.

### Pitfall 2: QuoterV2 read as a view call
**What goes wrong:** `readContract('quoteExactInputSingle')` reverts — QuoterV2 is non-view; it reverts internally and ABI-decodes the revert.
**Why it happens:** The function *looks* like a getter.
**How to avoid:** Reuse `quote.ts` (`simulateContract`). Don't write a new quoter read.
**Warning signs:** "execution reverted" on what looks like a price read.

### Pitfall 3: Cursor advanced too early → lost or double mirrors on restart
**What goes wrong:** Persisting the cursor once per poll (not per fully-attempted signal) means a crash mid-signal either skips un-attempted followers (advance-before) or re-pulls capital from already-mirrored followers (advance-after, BUY not idempotent).
**Why it happens:** Coarse cursor granularity.
**How to avoid:** Advance only past a signal whose every active follower has been attempted (D-61). Persist after each signal completes. SELL re-fires are safe (idempotent, D-51); BUYs are the hazard.
**Warning signs:** A follower mirrored twice for one source signal, or a follower silently missing a mirror after an engine restart.

### Pitfall 4: nonce collision / nonce gap on the relayer key
**What goes wrong:** Parallel dispatch races nonces; a failed `writeContract` (gas-estimation revert) increments the nonce manager and stalls all subsequent txs forever.
**Why it happens:** viem's documented limitations on many/parallel txs from one account.
**How to avoid:** Sequential `await` dispatch + `nonceManager` on the relayer account + per-call try/catch so a failure is isolated, not a permanent gap. The engine is the sole process on the relayer key (D-53).
**Warning signs:** "nonce too low"/"nonce too high" errors; later followers' txs hang indefinitely after one earlier failure.

### Pitfall 5: `mirroredAt` is a timestamp, not a block number (D-62)
**What goes wrong:** Comparing the follower's `mirroredAt` (uint64 **block.timestamp**) against a signal's **block number** for the forward-only filter → wildly wrong inclusion (timestamps ≈ 1.7e9, block numbers ≈ 4e7), so the gate is effectively "always include" or "never include."
**Why it happens:** Both are uint64; easy to conflate.
**How to avoid:** Compare `mirroredAt` against `SignalRecorded.timestamp` (also a uint64 block.timestamp), not `log.blockNumber`.
**Warning signs:** A late-joining follower mirrors backfilled signals (D-62 violation) or never mirrors anything.

### Pitfall 6: Forgetting the follower-side approval (D-63)
**What goes wrong:** `safeTransferFrom(follower → executor)` reverts with insufficient-allowance because the follower never approved the executor on that token.
**Why it happens:** Phase 2's demo must set up `approve(executor, cap)` on all 4 tokens (D-63) before any mirror; easy to skip in a manual demo.
**How to avoid:** The demo/setup script approves USDC + WMNT + mETH + WETH for each follower up front. The engine should treat an allowance revert as a per-follower isolate+skip (D-61), not a crash, and ideally pre-check `allowance` to log a clear "follower not approved" diagnostic.
**Warning signs:** Every dispatch to a given follower reverts identically; `allowance(follower, executor) == 0`.

### Pitfall 7: Verify with the wrong compiler version
**What goes wrong:** `forge verify-contract` byte-mismatch because `src/` deploys at solc 0.8.28 (auto-detect) but verify is attempted at 0.8.20 or 0.8.24.
**How to avoid:** Pass `--compiler-version 0.8.28` and the Etherscan **V2** URL (`https://api.etherscan.io/v2/api?chainid=5003`). Mirror `VerifyPhase1.sh`.
**Warning signs:** "Bytecode does not match" on an otherwise-correct source.

## Runtime State Inventory

> Phase 2 is **greenfield-additive** (a new contract + a new daemon), not a rename/refactor. This section is included because Phase 2 introduces new runtime state (a relayer key, a cursor file, an executor address) and reads pre-existing live on-chain state. No string-rename audit applies.

| Category | Items Found | Action Required |
|----------|-------------|------------------|
| Stored data | **Persisted block cursor** (new JSON artifact, e.g. `agent/engine.cursor.json`) — the only new datastore. Initialized to `sourceRegistryDeployBlock 39799266` on first run. | Create + gitignore; document init value. The reconciler reads the same deploy-block default. |
| Live service config | **FollowRegistry follow graph** (`0x8d55…`) — pre-existing live on-chain state the engine reads (`followersOf`/`followState`); not in git. **Two demo followers must call `mirror(147, capital, sequaExecutor)`** on this live contract, and `approve(sequaExecutor, cap)` on all 4 tokens (D-63), before the demo. These authorizations live on-chain, not in the repo. | Demo setup script: per follower, 4× `approve` + 1× `mirror`. Document as a runbook step. |
| OS-registered state | None. The engine is a plain tsx process (no Task Scheduler / pm2 / launchd registration in scope; VPS hosting deferred per D-66). | None — verified by D-66 (co-hosted local process, no OS registration this phase). |
| Secrets / env vars | **`RELAYER_PRIVATE_KEY`** (new, in gitignored `agent/.env`) — the dedicated relayer EOA (D-53), separate from `OPERATOR_PRIVATE_KEY` / `NOISE_BOT_PRIVATE_KEY`. Engine `assertEngineConfig()` must fail-closed if unset. | Generate a fresh throwaway key; fund with gas only; add to `.env`; add to `SequaExecutor` allowlist via `setRelayer`. |
| Build artifacts | **`addresses.json`** gains `sequaExecutor` + relayer address (deploy-time write-back). **`SequaConstants.sol`** optionally gains `SEQUA_EXECUTOR_SEPOLIA`. **`deployments/sepolia.json`** gains a `sequaExecutor` entry (verify status). Foundry `out/` recompiles (mechanical). | Deploy script writes back; commit the address artifacts (not the key). |

**The canonical question (adapted):** After the executor is deployed and the engine is running, what off-repo state must exist for a mirror to settle? Answer: (1) the relayer EOA is funded + on the allowlist, (2) each follower has `mirror`ed + `approve`d on-chain, (3) the executor's per-token ceilings are set (owner), (4) the cursor file exists. All four are runbook steps, none are source edits.

## Code Examples

### Decode a SignalRecorded log + derive direction (engine ingest)
```typescript
// Source: reconcile-shared.ts decodeSignal (in-repo) + Claude's-Discretion direction rule.
import { decodeEventLog, getAddress } from 'viem';
import { decodeSignal } from '../chain/reconcile-shared';

const { args } = decodeEventLog({ abi: sourceRegistryAbi, data: log.data, topics: log.topics });
const sig = decodeSignal(args.signal); // {tokenIn, tokenOut, amountIn, minAmountOut, fee}
const usdc = getAddress(cfg.tokens.usdc);
const direction =
  getAddress(sig.tokenIn)  === usdc ? 'BUY'
: getAddress(sig.tokenOut) === usdc ? 'SELL'
: 'SKIP'; // non-USDC-quoted: out of the locked pair set; skip (should never happen for this agent)
const signalTimestamp = args.timestamp as bigint; // uint64 block.timestamp (for the D-62 forward-only gate)
```

### Per-follower SELL amount = full on-chain balance (D-51)
```typescript
// Source: index.ts deriveSwapAmounts SELL branch + D-51 (in-repo pattern, adapted to per-follower).
async function sellAmountForFollower(pub, tokenIn: Address, follower: Address, baseDecimals: number) {
  const held = await pub.readContract({ address: tokenIn, abi: erc20Abi, functionName: 'balanceOf', args: [follower] }) as bigint;
  const dustFloor = 10n ** BigInt(baseDecimals); // 1 whole base token (matches the agent's dust floor)
  if (held <= 0n || held < dustFloor) return null; // graceful no-op (D-51) — classified, not an error
  return held; // sell 100% of the follower's on-chain balance
}
```

### Per-follower minAmountOut re-quote (D-54)
```typescript
// Source: quote.ts (in-repo, simulateContract) + D-54 slippage band.
import { quote } from '../chain/quote';
const SLIPPAGE_BPS = 100n, BPS = 10_000n; // 1% — same band as the agent's deriveSwapAmounts
const expectedOut = await quote(pub, cfg.quoterV2, tokenIn, tokenOut, amountIn, cfg.fee);
const minAmountOut = (expectedOut * (BPS - SLIPPAGE_BPS)) / BPS;
const encodedSignal = encodeSignal(tokenIn, tokenOut, amountIn, minAmountOut, cfg.fee); // SHARED codec → executeTrade
```

### Extended reconciler — walk follower swaps (D-60)
```typescript
// Source: reconcile.ts fetchOperatorSwaps (in-repo) — same code, recipient == FOLLOWER instead of operator.
// The existing fetchOperatorSwaps already filters pool Swap logs by `args: { recipient }`. The Phase-2
// extension calls it once per demo follower address (recipient == follower) to recover each follower's
// settled mirror swaps, then reuses classify()/matchKey to pair them against the SAME SignalRecorded set
// (scaled): a follower's swap matches a source signal when (tokenIn, tokenOut) agree and amountIn equals
// the deterministically-scaled followerAmountIn (D-50). Capped / zero-no-op / forward-only-excluded /
// isolated-skip are classified buckets, NOT orphans (D-65); --assert exits non-zero only on a TRUE orphan.
```

### Forge negative test — non-relayer reverts (MANDATORY, D-52)
```solidity
// Source: test/FollowRegistry.t.sol vm.prank/vm.expectRevert pattern (in-repo).
function test_executeTrade_revertsForNonRelayer() public {
    bytes memory signal = abi.encode(address(usdc), address(wmnt), 100e6, 0, uint24(3000));
    vm.expectRevert(abi.encodeWithSelector(SequaExecutor.NotRelayer.selector, address(this)));
    executor.executeTrade(follower, signal); // caller is NOT on the allowlist → reverts (D-52)
}
function test_executeTrade_succeedsForRelayer() public {
    vm.prank(owner); executor.setRelayer(relayer, true);
    // ... follower approve + ceiling setup ...
    vm.prank(relayer);
    executor.executeTrade(follower, signal); // authorized → settles
    // assert: follower received tokenOut; executor token balances are ~0 (non-custodial invariant).
}
function test_executeTrade_revertsWhenPaused() public {
    vm.prank(owner); executor.kill();
    vm.prank(relayer); vm.expectRevert(); executor.executeTrade(follower, signal); // D-58
}
```

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `SafeERC20.safeApprove` | `SafeERC20.forceApprove` | OZ v5 | `safeApprove` removed in v5; use `forceApprove` for the transient router approval. [VERIFIED: forceApprove present in vendored 5.0.2] |
| `Ownable()` (implicit `msg.sender`) | `Ownable(address initialOwner)` | OZ v5 | The constructor takes an explicit owner; `SequaExecutor` must pass `Ownable(msg.sender)` (matches the registries). [VERIFIED: `Ownable.sol` constructor signature] |
| Uniswap V3 `SwapRouter` (deadline) | SwapRouter02 (no deadline) — *industry default now* | 2021+ | **This venue is the OLD SwapRouter** — the industry-default 02 does NOT apply here. Use deadline. |
| Etherscan API V1 per-chain endpoints | Etherscan **V2** unified endpoint (`chainid` in URL) | 2024 | Verify with `https://api.etherscan.io/v2/api?chainid=5003`. [VERIFIED: `foundry.toml`/`VerifyPhase1.sh`] |
| viem manual nonce tracking | `nonceManager` on the account | viem 2.x | Attach `nonceManager` to the relayer account for atomic increments; still dispatch sequentially. [VERIFIED: installed type defs] |

**Deprecated/outdated:**
- `SafeERC20.safeApprove` — gone in OZ v5; do not use.
- The dead FusionX Sepolia router/quoter/factory (`FUSIONX_*_SEPOLIA`) — codesize 0 on chain 5003 (D-43); never reference.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `sourceBaseline` should be pinned to **10,000 mUSDC = `10_000_000000`** (6-dec), per D-11's "≈10k mUSDC source starting USDC". CONTEXT explicitly says *the planner pins and documents the exact value* — this is the recommended value, flagged for confirmation. | Pattern 2 / D-50 | The D-50 ratio (hence every BUY size) is off by the wrong baseline. Low risk if the planner confirms against the actual operator USDC start (`OPERATOR_USDC_START = 10_000e6` in `Phase1Deployer.sol` corroborates 10k). |
| A2 | A **single immutable constructor-pinned router** (not a mutable allowlist) satisfies D-52's "router check" for this single-venue demo. CONTEXT says "swaps route only through the pinned verified UniV3-fork router." | Pattern 1 | If the planner wants a mutable router allowlist for symmetry with the relayer allowlist, the contract needs a `setRouter`/mapping instead. Immutable is simpler + stricter; flagged as a design choice. |
| A3 | The executor should **not** call QuoterV2 on-chain (D-54 "keeps the executor lean; no on-chain QuoterV2 staticcall"); the engine supplies `minAmountOut` and the executor only enforces a coarse `maxSlippageBps` ceiling. | Pattern 1 | If on-chain re-quote were wanted, the executor would need a QuoterV2 reference. D-54 explicitly rejects this, so risk is low. |
| A4 | Periodic `followersOf` re-read (not event-driven `Mirrored`/`Unmirrored` tracking) is sufficient for the 1–2 follower demo (D-57). | Pattern 5 | At demo scale the array is tiny; correct either way. Event-driven is the scale path (Phase 4). Low risk. |
| A5 | The engine lives as a **sibling module inside `agent/`** (not a separate package). CONTEXT lists "extend `agent/` vs a sibling package" as Claude's Discretion. | Project Structure | A separate package would force re-exporting/copying the shared codec (anti-pattern per D-40/D-60). Sibling is strongly indicated; flagged because it is explicitly discretionary. |
| A6 | The `maxSlippageBps` executor ceiling and the engine's `SLIPPAGE_BPS` should both be ~1% (100 bps), matching the agent's existing `deriveSwapAmounts` band. Exact value is Claude's Discretion. | Pattern 1 / Code Examples | Too tight → mirrors revert on normal pool movement; too loose → weak protection. 1% matches the proven agent band. Low risk; flagged for the planner to pin. |
| A7 | `block.timestamp` (or `+ small buffer`) is an acceptable `deadline` for `exactInputSingle` since the executor settles atomically in one tx. The agent uses `now + 120s`. | Pattern 1 | A zero/past deadline reverts; `block.timestamp` is safe because the check is `deadline >= block.timestamp` evaluated in the same tx. Using `+120` matches the agent exactly. Low risk. |

**Confirmation needed before locking:** A1 (sourceBaseline exact value) and A6/A2 (slippage ceiling + router-pinning style) are the items most worth a one-line confirmation in discuss/plan — all are corroborated by in-repo evidence but explicitly left to the planner by CONTEXT.

## Open Questions

1. **Exact `sourceBaseline` constant value and home.**
   - What we know: D-11 says ≈10k mUSDC; `Phase1Deployer.OPERATOR_USDC_START = 10_000e6` corroborates exactly 10,000 USDC (6-dec) seeded to the operator. The signal's `amountIn` for a BUY is a fraction (0.30) of the operator's *current* USDC balance, not the baseline — so the baseline is the *reference denominator* for the ratio, not a per-signal value.
   - What's unclear: Whether the auditable baseline should be the literal seed (`10_000_000000`) or the operator's USDC balance at the moment of each signal (which drifts as the agent trades). D-50 wants determinism, which argues for a fixed constant.
   - Recommendation: Pin a **fixed constant `SOURCE_BASELINE = 10_000_000000`** in the engine config (mirroring `config.ts` locked constants) and document it as "the source's reference starting USDC (D-11)." A fixed denominator keeps the ratio deterministic and auditable (D-50). The planner should confirm this matches the intended "proportional shape" semantics.

2. **Per-token executor ceiling values (D-59 layer 2).**
   - What we know: Must be "demo-small" and owner-settable; bounds per-trade damage from a compromised relayer.
   - What's unclear: Exact numbers per token.
   - Recommendation: Set ceilings comfortably above the largest expected demo mirror (e.g. a few hundred USDC for USDC-in BUYs; the full expected mirrored token balance for SELLs) but well below the standing allowance. The planner pins exact values at deploy; the engine should surface a clear `AmountExceedsCeiling` diagnostic.

3. **Reconciler scaled-amount matching (D-60/D-65).**
   - What we know: The Phase-1 reconciler matches on exact `(tokenIn, tokenOut, amountIn)`. For followers, `amountIn` is the *scaled* amount, deterministically derived from `(sourceAmountIn, capital, sourceBaseline)`.
   - What's unclear: The extended classifier must recompute the expected scaled amount per follower to build the match key (the follower's swap `amountIn` won't equal the source's).
   - Recommendation: The extended reconciler imports `scaleBuyAmount` (the same pure function the engine uses) to compute the expected per-follower `amountIn`, then `matchKey`s the follower's pool `Swap` against it — "same code, not reimplemented" (D-60). SELL matches on the follower's full balance at signal time (harder to reconstruct historically; classify SELLs by presence of a follower USDC-out swap on the pair at/after the signal). Flag SELL reconciliation as the trickier classifier branch.

4. **Cursor persistence atomicity.**
   - What we know: A JSON cursor file, advanced after each fully-attempted signal.
   - What's unclear: Crash between dispatch and cursor write.
   - Recommendation: Write the cursor with a write-temp-then-rename (atomic on the same filesystem) so a crash never leaves a half-written cursor. Accept at-most-once re-attempt of the in-flight signal on restart; rely on SELL idempotency and BUY conservatism (only advance past fully-attempted signals).

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Foundry (forge/cast) | Deploy + verify + test `SequaExecutor` | ✓ | repo-pinned (auto_detect_solc → 0.8.28) | — |
| OZ Contracts 5.0.2 (Ownable/ReentrancyGuard/Pausable/SafeERC20) | `SequaExecutor.sol` | ✓ (vendored) | 5.0.2 | — |
| viem | Engine chain layer | ✓ (installed) | 2.52.2 | — |
| Node ≥20 + tsx | Engine + extended reconciler runtime | ✓ | node ≥20, tsx ^4.19.2 | — |
| Mantle Sepolia RPC (`rpc.sepolia.mantle.xyz`) | All chain I/O | ✓ (live; `cast code` succeeded) | chain 5003 | Chunked getLogs + bounded retry already mitigate flakiness (D-56/D-61) |
| Live UniV3-fork router `0x3b8e…c1E0` | `exactInputSingle` | ✓ (codesize > 0 verified) | original SwapRouter (`0x414bf389`) | — |
| Live QuoterV2 `0x9CaC…87cf` | Per-follower re-quote | ✓ | `0xc6a5026a` | — |
| Live FollowRegistry `0x8d55…` | Follower discovery | ✓ (verified) | unchanged (D-55) | — |
| Live SourceRegistry `0x9D23…F090` | Signal ingest | ✓ (verified, from block 39799266) | extended (D-31) | — |
| Relayer EOA + gas | `executeTrade` dispatch (D-53) | ✗ (must be generated + funded) | — | **No fallback — blocking.** A fresh key must be created and gas-funded before any live mirror. |
| Funded follower wallets (2, different capital) | Demo (D-57) | ✗ (must be funded + mirror + approve) | — | 1-follower fallback documented (D-57) |
| MANTLESCAN_API_KEY | Contract verification | ✓ (used in Phase 1) | — | Best-effort verify; deploy still succeeds |

**Missing dependencies with no fallback:**
- **Relayer EOA, funded with gas, on the executor allowlist** — required before any live `executeTrade`. This is a runbook/setup step, not a code dependency, but it blocks the live demo until done.

**Missing dependencies with fallback:**
- **Second funded follower** — D-57 documents a 1-follower fallback that still satisfies every success criterion (a follower set of one).

## Validation Architecture

> `workflow.nyquist_validation` is absent from `.planning/config.json` → treated as **enabled**. Section included.

### Test Framework
| Property | Value |
|----------|-------|
| Framework (contracts) | Foundry `forge test` (forge-std `Test`) |
| Framework (engine) | vitest ^2.1.8 |
| Config file | `foundry.toml` (contracts); no separate vitest config (uses defaults, as Phase 1) |
| Quick run command | `forge test --match-contract SequaExecutorTest` (contracts) / `cd agent && npx vitest run engine/` (engine pure units) |
| Full suite command | `forge test` (all 31+ Forge tests) + `cd agent && npx vitest run` (all 119+ TS tests) |

### Phase Requirements → Test Map
| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| REQ-03 | `executeTrade` reverts for non-relayer (MANDATORY, D-52) | unit (Forge) | `forge test --match-test test_executeTrade_revertsForNonRelayer` | ❌ Wave 0 |
| REQ-03 | `executeTrade` succeeds for relayer; output lands in follower wallet; executor balances ~0 | unit (Forge) | `forge test --match-test test_executeTrade_succeedsForRelayer` | ❌ Wave 0 |
| REQ-03 | Per-token ceiling enforced (D-59) | unit (Forge) | `forge test --match-test test_executeTrade_revertsAboveCeiling` | ❌ Wave 0 |
| REQ-03 | Kill switch halts execution; `approve(executor,0)` still revokes (D-58) | unit (Forge) | `forge test --match-test test_executeTrade_revertsWhenPaused` | ❌ Wave 0 |
| REQ-03 | Slippage floor honored (amountOutMinimum) | unit (Forge) | `forge test --match-test test_executeTrade_respectsMinOut` | ❌ Wave 0 |
| REQ-05 | Proportional scaling is deterministic, floors, clamps, sets `capped` (D-50) | unit (vitest) | `npx vitest run engine/scaling.test.ts` | ❌ Wave 0 |
| REQ-05 | SELL of zero/dust balance → no-op skip (D-51) | unit (vitest) | `npx vitest run engine/dispatch.test.ts` | ❌ Wave 0 |
| REQ-05 | Cursor advances only after all followers attempted (D-61) | unit (vitest) | `npx vitest run engine/cursor.test.ts` | ❌ Wave 0 |
| REQ-05 | Forward-only filter uses timestamp, not block number (D-62) | unit (vitest) | `npx vitest run engine/followers.test.ts` | ❌ Wave 0 |
| REQ-02/05 | Per-follower 1:1 reconcile classifier (matched/capped/no-op/skip/orphan) | unit (vitest) | `npx vitest run reconcile.test.ts` (extended) | ⚠️ exists, extend |
| REQ-03/05 | **End-to-end live mirror** acceptance gate | integration (CLI) | `cd agent && npx tsx scripts/reconcile.ts --assert` (orphan == 0) | ⚠️ extend in place (D-65) |

### Sampling Rate
- **Per task commit:** `forge test --match-contract SequaExecutorTest` (contract changes) or `npx vitest run engine/` (engine changes) — both < 30s.
- **Per wave merge:** `forge test` + `cd agent && npx vitest run` (full suites green).
- **Phase gate:** Full suites green **AND** the live `reconcile.ts --assert` per-follower 1:1 gate passes (orphan == 0) for the 2-follower demo (D-65) before `/gsd-verify-work`.

### Wave 0 Gaps
- [ ] `test/SequaExecutor.t.sol` — covers REQ-03 (relayer gate negative test, ceiling, pause, slippage, non-custodial balance assertion). The mandatory `test_executeTrade_revertsForNonRelayer` is non-negotiable (D-52).
- [ ] `agent/src/engine/scaling.test.ts` — covers REQ-05 D-50 pure scaling (determinism/floor/clamp/capped).
- [ ] `agent/src/engine/cursor.test.ts` + `followers.test.ts` + `dispatch.test.ts` — cover D-61/D-62/D-51 pure logic.
- [ ] Extend `agent/scripts/reconcile.test.ts` — source-vs-follower classifier buckets (D-60/D-65).
- [ ] No new framework install needed (Forge + vitest already present).

## Security Domain

> `security_enforcement` absent from `.planning/config.json` → treated as **enabled**. This phase moves funds via a delegated allowance — security is central.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | On-chain: `onlyRelayer` allowlist + `onlyOwner` for admin (D-52). Engine: fail-closed `assertEngineConfig()` for the relayer key. |
| V3 Session Management | no | Stateless on-chain calls; no sessions. The relayer key is the only credential (one-process-per-key, D-53). |
| V4 Access Control | yes | Layered: relayer gate (who) ⊥ allowance + per-token ceiling (how much) ⊥ router whitelist + slippage (where/price) ⊥ owner-only kill (availability). Each independent (D-52/D-58/D-59). |
| V5 Input Validation | yes | `abi.decode` the 5-field tuple; require `amountIn <= ceiling`; require router == pinned; engine validates direction (USDC in/out) and skips non-pair signals. |
| V6 Cryptography | yes (key handling) | viem `privateKeyToAccount` (never hand-rolled signing); relayer key in gitignored `.env`; throwaway Sepolia-only key (D-53). No custom crypto. |
| V7 Error Handling/Logging | yes | Per-follower isolate+skip with structured logs (D-61); `/healthz` liveness; typed custom errors on-chain for clear reverts. |

### Known Threat Patterns for this stack (relayer-gated fund-pulling executor)

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Reentrancy on `executeTrade` (callback during swap) | Elevation/Tampering | OZ `ReentrancyGuard.nonReentrant` + strict checks→effects→interactions ordering. |
| Compromised relayer drains full standing allowance | Elevation | D-59 layer-2 per-token owner ceiling bounds damage **per trade**, not just per cumulative allowance. |
| Malicious/incorrect router (fund redirect) | Tampering | Immutable constructor-pinned router (the verified UniV3-fork only); never the dead FusionX router (D-43). |
| Output redirected away from follower (custody breach) | Tampering | `recipient = follower` hard-coded; negative test asserts executor post-call balances ~0. |
| Approve-race / stale router approval | Tampering | `SafeERC20.forceApprove(router, amountIn)` for the exact amount per call. |
| Sandwich / slippage extraction | Tampering | Per-follower `minAmountOut` re-quote (D-54) + executor `maxSlippageBps` ceiling (defense-in-depth). |
| Unauthorized trigger | Spoofing | `onlyRelayer` allowlist; mandatory non-relayer-revert test (D-52). |
| Denial via stuck/paused executor trapping funds | Denial of Service | Kill switch only halts Sequa; `approve(executor, 0)` self-revoke always works independent of pause (D-58). Funds are never trapped. |
| Nonce-gap DoS on the relayer | Denial of Service | Sequential dispatch + `nonceManager` + per-call isolation (Pitfall 4). |
| Non-standard ERC-20 (no return value) | Tampering | `SafeERC20` for transfer/approve (mocks are standard, but the habit is correct). |

## Sources

### Primary (HIGH confidence)
- In-repo source (read in full): `src/interfaces/ITradeExecutor.sol`, `src/FollowRegistry.sol`, `src/SourceRegistry.sol`, `src/config/SequaConstants.sol`, `agent/src/chain/reconcile-shared.ts`, `agent/scripts/reconcile.ts`, `agent/src/chain/recordSignal.ts`, `agent/src/chain/quote.ts`, `agent/src/chain/clients.ts`, `agent/src/chain/abis.ts`, `agent/src/config.ts`, `agent/src/health.ts`, `agent/src/index.ts`, `test/FollowRegistry.t.sol`, `script/Phase1Deployer.sol`, `script/DeployPhase1.s.sol`, `script/VerifyPhase1.sh`, `foundry.toml`, `addresses.json`, `deployments/sepolia.json` — the authoritative interface + pattern set.
- On-chain verification (chain 5003 via `cast`): router `0x3b8e…c1E0` codesize > 0; `exactInputSingle` selector `0x414bf389` (WITH deadline) vs SwapRouter02 `0x04e45aaf`; QuoterV2 `quoteExactInputSingle` `0xc6a5026a`.
- Vendored libraries: `lib/openzeppelin-contracts` 5.0.2 (`Ownable`, `ReentrancyGuard`, `Pausable`, `SafeERC20.forceApprove` all confirmed present); `lib/v3-periphery/contracts/interfaces/ISwapRouter.sol` (8-field struct with deadline); installed `agent/node_modules/viem` 2.52.2 (`nonceManager` option confirmed).
- CONTEXT.md (D-50…D-67), REQUIREMENTS.md (REQ-02/03/05), STATE.md (DEC-001…006), Phase-1 01-CONTEXT.md handoff (D-07/D-11/D-33/D-34/D-40).

### Secondary (MEDIUM confidence)
- [viem `writeContract` / nonce management docs + discussion](https://viem.sh/docs/contract/writeContract) — confirmed via WebSearch, corroborated by installed type defs: sequential dispatch + `nonceManager`; failed `writeContract` can leave a nonce gap.
- [viem nonce-collision discussion #1338](https://github.com/wevm/viem/discussions/1338) and [issue #3142](https://github.com/wevm/viem/issues/3142) — the parallel-tx footgun + estimateGas-failure-increments-nonce behavior.

### Tertiary (LOW confidence)
- None. Every claim in this research is grounded in in-repo source, on-chain verification, or vendored library inspection.

## Metadata

**Confidence breakdown:**
- Standard stack: **HIGH** — every library is vendored/installed and version-verified against the tree, not training data.
- Architecture: **HIGH** — the executor flow and engine structure compose existing, on-chain-verified interfaces; the one historically-ambiguous point (router variant) is triple-verified.
- Pitfalls: **HIGH** — all seven are either on-chain-confirmed (router variant), in-code-confirmed (QuoterV2 non-view, mirroredAt timestamp), or documented (viem nonce).
- Security: **HIGH** — controls map directly to vendored OZ primitives + the layered defenses already specified in CONTEXT.

**Research date:** 2026-06-12
**Valid until:** 2026-06-26 (14 days — the entire dependency set is pinned/vendored and on-chain-immutable for the demo window, so currency risk is minimal; the deadline is 2026-06-15 regardless).
