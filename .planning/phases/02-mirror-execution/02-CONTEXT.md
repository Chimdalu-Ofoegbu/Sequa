# Phase 2: Mirror execution - Context

**Gathered:** 2026-06-12
**Status:** Ready for planning

<domain>
## Phase Boundary

**Goal:** Source signals recorded by the live agent (ERC-8004 `agentId 147`, extended `SourceRegistry 0x9D23…F090`) are mirrored into follower wallets **non-custodially at scaled capital**, through a new `SequaExecutor.sol` (the live `ITradeExecutor` implementer) plus a TypeScript mirror-engine daemon that listens for `SignalRecorded`, scales each signal to each follower's committed capital, and dispatches a settled FusionX-style swap into the follower's own wallet.

**In scope (Phase 2):**
- `contracts/SequaExecutor.sol` — non-custodial scoped-allowance executor (DEC-003), deployed + verified on Mantle Sepolia. Implements `ITradeExecutor` (`executeTrade(follower, signal)` + `kill()`). Enforces: relayer-gated `executeTrade`, whitelisted-router check (the self-deployed UniV3-fork router `0x3b8e…c1E0` — **not** the dead FusionX Sepolia router), per-token allowance + owner-settable per-token absolute ceiling, slippage ceiling, global kill switch.
- TypeScript **mirror engine** daemon (Node 20+, lives in / beside the existing `agent/` workspace) — chunked `getLogs` poll of `SignalRecorded` from a persisted block cursor, per-follower proportional scaling, QuoterV2 re-quote per follower, dispatch via the dedicated relayer EOA, per-follower failure isolation.
- Extend `agent/scripts/reconcile.ts` to pair each follower `executeTrade` swap with its source signal (source-vs-follower fill side-by-side) — the **mirror-fidelity acceptance gate** (per-follower 1:1) and the Phase-4 "Verify" backbone.
- End-to-end mirror demo on Sepolia with **2 funded followers at different committed capital** (engine built for N).
- `/healthz` for the engine; co-hosted with the agent as a separate process + separate relayer key.

**Explicitly NOT in scope (deferred):**
- **No FollowRegistry change** — the Phase-0 skeleton (`0x8d5593076161321af5433742f7514172f2786aec`) is reused untouched as the mirror-trigger + authorization surface (D-55). REQ-02's `mirror`/`unmirror`/`followersOf`/`following`/`followState` already work.
- Live ERC-8004 reputation accrual (`giveFeedback`/`getSummary`, `clientAddresses[]` allowlist) → **Phase 3**. Phase 2 produces the *settled trades* Phase 3 will give feedback on.
- Frontend / one-tap mirror UI / agent card "Verify" button → **Phase 4** (consumes the Phase 2 executor address, approval set, capital unit, and extended reconciler).
- Mainnet → Phase 5 if at all. Phase 2 is Sepolia + mocks only.

**Scope-cut awareness:** Scope-cut #3 (personal-vault) is already the DEC-003 default — no change. Scope-cut #4 (drop risk-cap config) → mirror at the proportional scale clamped to committed capital only (the per-follower risk-cap field is optional; see D-50).
</domain>

<decisions>
## Implementation Decisions

> Phase 2 decisions are numbered **D-50…D-67** to stay non-colliding with Phase 0/1 (which used D-01…D-43). The six LOCKED ADRs (DEC-001…DEC-006) and the Phase-1 handoff decisions (D-07 codec, D-33 typed event, D-34 best-effort ordering) are upstream and immutable here.

### Capital scaling + SELL reconstruction (REQ-05 core)
- **D-50 — BUY sizing is proportional to committed capital.** `followerAmountIn = sourceAmountIn × (followerCapital / sourceBaseline)`. `followerCapital` is read from the on-chain `FollowRegistry.followState(sourceId, follower).capital`. `sourceBaseline` is the source's reference starting USDC (≈10,000 mUSDC per D-11; **planner pins and documents the exact value** so the ratio is auditable — auditability is the point). Scale in the **token's own decimals**; **round DOWN** (a mirrored BUY must never exceed the follower's committed capital due to rounding). **Clamp** to committed capital (and the per-follower risk cap *if configured* — scope-cut #4 may drop the cap); when clamped, **record that the trade was capped** so the mirror degrades gracefully rather than reverting or overspending. Sizing is **deterministic** given `(sourceAmountIn, followerCapital, sourceBaseline)` — no floating-point drift (it feeds the on-chain execution + the verifiability record). Surface the proportional shape in the UI/card (Phase 4) as a trust signal.
- **D-51 — SELL flat-sells the follower's on-chain balance.** On a source full-sell signal, for each follower the engine reads their **current on-chain balance** of that token and sells **100%** of it back to USDC via the scoped executor. **No off-chain position ledger** — because followers acquire these tokens only via mirrored BUYs, "full balance" *is* "mirrored position," which is what makes this restart-safe. **Zero/dust balance → graceful no-op** (a follower whose BUY never executed or already sold must skip, never revert). Sell the exact full balance in token decimals (close fully, no un-sellable dust). **Idempotent by construction** — re-selling an already-zero balance is a safe no-op (covers watcher + retry double-fire); confirm the executor doesn't choke on a zero-value path.

### Executor authorization + relayer model (REQ-03 + dispatch)
- **D-52 — `executeTrade` is relayer-gated (`onlyRelayer`).** `msg.sender` must be an allowlisted Sequa relayer; the allowlist is **updatable owner-controlled state** (rotatable without redeploy if the relayer key leaks; owner-gated + logged on change). Three layered defenses are kept **explicit and independent**: (1) relayer gate (*who* triggers), (2) scoped per-token allowance + cap (*what / how much* can move — D-59), (3) slippage bound + whitelisted-router check (*at what price, through which venue*). The router check is tight: swaps route **only** through the pinned verified UniV3-fork router. **Mandatory negative test:** `executeTrade` reverts for any non-relayer caller and succeeds for the authorized relayer.
- **D-53 — Dedicated relayer EOA.** A fresh throwaway Sepolia key, **gas-only funding**, **separate from the agent operator and the noise-bot keys**. Required by the one-process-per-key nonce rule — the mirror engine is a separate long-running process; sharing the operator key would collide nonces with the agent's `recordSignal→swap` loop. This address is the one placed on `SequaExecutor`'s relayer allowlist. Sepolia-only throwaway; never reused on mainnet.
- **D-54 — Engine re-quotes slippage per follower.** The source's `minAmountOut` was computed for the source's size; the engine calls **QuoterV2 (reuse `agent/src/chain/quote.ts`)** for each follower's scaled `amountIn`, derives a fresh `minAmountOut` at the locked slippage band, and passes it into `executeTrade`. `SequaExecutor` enforces a hard **max-slippage ceiling** as defense-in-depth (it doesn't blindly trust the relayer-supplied floor). Keeps the executor lean (no on-chain QuoterV2 staticcall).

### FollowRegistry (REQ-02 mirror-trigger surface)
- **D-55 — Reuse the Phase-0 FollowRegistry skeleton untouched.** `0x8d5593076161321af5433742f7514172f2786aec` stays canonical. The engine reads the follow graph via `followersOf(sourceId)` + `followState(sourceId, follower)`; followers authorize by calling the existing `mirror(147, capital, SequaExecutorAddress)`. **No redeploy / re-verify / manifest churn** — protects the runway for the genuinely hard executor + engine work. The `ITradeExecutor` unused-import lint stays a documented, accepted **info-level** note (it never ships a bug); the `followregistry-itradeexecutor-anchor.md` TODO remains open (reviewed, not folded). Rejected: redeploying a hardened FollowRegistry (sourceId validation against the live SourceRegistry, executor pinning) — real value but not worth the redeploy churn + Phase-4 address propagation under the deadline.

### Mirror engine ingestion + demo (REQ-05 ops + demo)
- **D-56 — Chunked `getLogs` poll + persisted block cursor.** The engine ingests `SignalRecorded` via chunked `eth_getLogs` from a **persisted last-processed block**, starting at `sourceRegistryDeployBlock 39799266` — mirroring the proven `reconcile.ts` bounded-scan discipline. **Restart-safe idempotency:** resume from the cursor, never double-execute or miss a signal. Robust against flaky Sepolia RPC. Reuses the shared `decodeSignal` codec. (Rejected: live `watchEvent` — ws/filter subscriptions silently drop on RPC hiccups and need a catch-up scan anyway = strictly more moving parts.) The cursor advances past a signal only after every active follower has been attempted (see D-61).
- **D-57 — Demo exercises 2 followers at different committed capital.** Two funded follower wallets committing **different** capital so the recorded demo visibly proves proportional scaling (D-50's trust signal) and "dispatch to every active follower" (criterion #4) on camera. The engine is built to loop over **N** followers regardless. **Documented 1-follower fallback** if funding/time gets tight (still satisfies every success criterion literally — a follower set of one).

### Kill switch (DEC-003 risk mitigation)
- **D-58 — Global kill switch, owner-controlled.** `kill()` flips a single `paused` flag; while paused, **all** `executeTrade` calls revert. One lever, trivially demoable, matches the `ITradeExecutor.kill()` surface. **Owner-only** trips *and* clears the pause (reuses the inherited `Ownable`; the hot relayer key is kept out of availability control). **Custody invariant:** followers can **always** fully self-revoke via `approve(executor, 0)` on the ERC-20 — independent of any executor pause. The kill switch only ever halts Sequa, never traps funds. (Rejected: per-token kill granularity — overkill for a 3-pair Sepolia demo.)

### Per-token cap (DEC-003 "per-user caps")
- **D-59 — Two-layer cap: follower allowance + executor per-token ceiling.** Layer 1: the follower's `approve(executor, capPerToken)` is the follower-controlled cumulative cap. Layer 2: `SequaExecutor` enforces an **owner-settable per-token absolute ceiling** on each `executeTrade`'s `amountIn` (kept demo-small). A compromised relayer therefore can't drain the full standing allowance in one adversarial trade — damage is bounded **per-trade**, not just by the cumulative allowance. This is the concrete realization of DEC-003's "key compromise drains up to the cap" mitigation.

### Mirror verifiability artifact (D-34 / CON-demo-moments #4)
- **D-60 — Extend `reconcile.ts` in Phase 2 for source-vs-follower side-by-side.** The reconciler is extended to also walk follower `executeTrade` swaps and pair each with its source signal (source fill vs follower fill, using the same `matchKey` codec). This is the **literal proof the mirror is faithful** and Phase 2's acceptance artifact (CLI now; the Phase-4 frontend renders it behind the agent-card "Verify" badge). Reuses proven Phase-1 code — same code, not reimplemented.

### Failure isolation + mid-stream joins (REQ-05 ops)
- **D-61 — Per-follower isolation + skip (bounded transient retry).** When one follower's `executeTrade` reverts (insufficient allowance, slippage trip, transient RPC), the engine does a **bounded retry on transient errors**, then **logs + skips that follower and continues** dispatching to the rest — mirroring the agent's per-signal isolation precedent. The block cursor advances past a signal only once **every active follower has been attempted**. One follower's failure never blocks the others or stalls the stream. (Rejected: retry-then-halt — a single stuck follower would block the whole mirror stream.)
- **D-62 — Forward-only mirroring from `mirroredAt`.** A follower mirrors only signals recorded **at/after their `FollowRegistry` `mirroredAt` block** — no backfill. The engine dispatches a signal at block B only to active followers whose `mirroredAt <= B`. Consistent with D-51 (a late joiner who never mirrored a BUY has zero balance → a SELL is a clean no-op). (Rejected: backfill-to-current-position — adds a position-reconstruction path + gas + live-failure modes not worth the runway.)

### Approval set + capital unit (Phase 2 ↔ Phase 4 contract)
- **D-63 — Follower approves the executor on all 4 tokens up front.** BUYs need the executor to pull USDC; SELLs need it to pull the traded token. So the one-tap flow (Phase 4) approves `SequaExecutor` on **USDC + WMNT + mETH + WETH** at follow time, each scoped to `capPerToken` and revocable. The follower can mirror any signal immediately — **no just-in-time mid-stream approval** that could fail on camera. This clarifies REQ-09's "three tradeable tokens" to **4 including the USDC quote**.
- **D-64 — `FollowRegistry.capital` is denominated in USDC 6-decimal base units.** `capital` = committed USDC in raw 6-dec base units (e.g. 500 USDC = `500_000000`), the **same unit as `sourceBaseline`** and every on-chain amount, so the D-50 ratio is exact and unit-consistent. The Phase-4 UI converts the user's dollar input to base units when calling `mirror()`.

### Acceptance gate (Phase 2 "done", parallel to D-40)
- **D-65 — Per-follower 1:1 reconcile is the Phase 2 acceptance gate.** For each demo follower, **every signal at/after their `mirroredAt` where they had capital/balance reconciles to exactly one settled follower swap**; capped, zero-balance-no-op, and isolated-skip cases are **classified** (not orphans); the extended `reconcile --assert` **exits non-zero on any true orphan**. This is the Phase-2 analogue of Phase-1's D-40 and the Phase-4 "Verify" backbone.

### Hosting + latency (ops)
- **D-66 — Co-host the engine with the agent.** The mirror engine runs on the **same box** as the live agent (currently local; always-on VPS deferred per the Phase-1 user decision), as a **separate Node process** with its **own relayer EOA** (D-53) and its **own `/healthz`** (reuse the `agent/src/health.ts` pattern → e.g. `{lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused}`). The ~2026-06-13 "do we need a VPS?" trigger now covers **both** the agent and the engine as a single deploy.
- **D-67 — Faster ~5–10s engine poll for an on-camera-snappy mirror.** The engine polls every ~5–10s so the source→follower mirror lands within ~10–30s — the "live mirror side-by-side" beat (CON-demo-moments #4) feels genuinely live. The source agent stays at its 30s cadence; the engine is cheap read-only polling + dispatch, so a faster loop is fine and well within D-34's best-effort ~30s envelope.

### Claude's Discretion (implementation details — planner/researcher detail these under the decisions above)
- **Token-pull mechanics inside `executeTrade`:** `transferFrom(follower → executor, amountIn)` → transient `approve(router, amountIn)` → `router.exactInputSingle({recipient: follower, …})` so the swap **output lands directly in the follower's wallet** (non-custodial; the input token only sits in the executor within the single tx). Preserve the `recipient = follower` invariant.
- **Signal direction derivation:** BUY when `tokenIn == USDC`, SELL when `tokenOut == USDC`, from the decoded D-07 tuple.
- Engine repo layout (extend `agent/` vs a sibling package), cursor persistence mechanism (small JSON artifact akin to `addresses.json`), `assertConfig`-style fail-closed boot guard for the relayer key + executor address + follower discovery, exact bounded-retry counts/backoff, exact per-token executor ceiling values, exact `sourceBaseline` constant, `/healthz` field set, poll-chunk size, how the engine discovers the active follower set (event-driven from `Mirrored`/`Unmirrored` vs periodic `followersOf` re-read).
- `SequaExecutor` deploy/verify script style (mirror the Phase-0/1 Foundry deploy+verify patterns); writing the executor + relayer addresses back into `addresses.json` / `SequaConstants.sol` as deploy-time output.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Locked decisions + requirements (immutable)
- `.planning/PROJECT.md` §"Locked decisions" — **DEC-003** (non-custodial executor pattern: scoped ERC-20 allowance + `SequaExecutor`, `ITradeExecutor` migration architecture, risk mitigations), **DEC-001** (FusionX/UniV3 venue + router whitelist), **DEC-002** (3 USDC-quoted pairs + token decimals).
- `.planning/REQUIREMENTS.md` — **REQ-02** (FollowRegistry mirror trigger surface), **REQ-03** (non-custodial execution acceptance criteria), **REQ-05** (mirror engine: watch/scale/execute/attribute); scope-cut lines #3, #4.
- `.planning/ROADMAP.md` Phase 2 section (lines 91-118) — goal, 5 success criteria, deliverables, contingency annotations.
- `.planning/intel/constraints.md` — CON-fusionx-router (single-hop `exactInputSingle` only, router whitelisted in the executor), CON-smart-contract-stack (Foundry + verified on Mantle), CON-mirror-engine-stack (TypeScript `SignalRecorded` listener), CON-anti-patterns (verified-on-chain mandatory).

### Phase 1 outputs Phase 2 builds on (the handoff contract)
- `.planning/phases/01-source-signals/01-CONTEXT.md` — **D-07** signal tuple, **D-33** (`signalAt` view + typed `SignalDecoded` event for indexing), **D-34** (best-effort mirror ordering invariant — the explicit Phase-1→2 handoff), **D-40** (reconciler-as-acceptance-gate pattern Phase 2 extends), D-11 (source ~10k mUSDC starting balance = `sourceBaseline`).
- `agent/src/chain/reconcile-shared.ts` — the **single** D-07 5-field codec (`encodeSignal`/`decodeSignal`/`matchKey`); the mirror engine + extended reconciler reuse it (never reimplement).
- `agent/src/chain/quote.ts` — QuoterV2 `simulateContract` read; reused for per-follower `minAmountOut` re-quote (D-54).
- `agent/scripts/reconcile.ts` — chunked-scan + cursor pattern (D-56) and the classifier extended for source-vs-follower side-by-side (D-60).
- `agent/src/chain/recordSignal.ts` — the source 2-tx hot path (`recordSignal` → `exactInputSingle`) the engine mirrors on the follower side; the 8-field `ExactInputSingleParams` derivation lives here.
- `agent/src/health.ts` — `/healthz` pattern for the engine (D-66). `agent/src/config.ts` — `assertConfig()` fail-closed boot-guard + locked-constants pattern to mirror for the engine.

### Contracts being built on / against
- `src/interfaces/ITradeExecutor.sol` — the surface `SequaExecutor` implements (`executeTrade(address,bytes)` + `kill()`); signal is the D-07 tuple.
- `src/FollowRegistry.sol` — **reused untouched** (D-55); engine reads `followersOf`/`followState`; `Mirrored`/`Unmirrored` events for follower discovery.
- `src/config/SequaConstants.sol` — the live venue is `UNIV3_*_SEPOLIA` (router `0x3b8eA15B…c1E0`, QuoterV2 `0x9CaC7a2a…87cf`); **`FUSIONX_*_SEPOLIA` are DEAD — DO NOT whitelist** (D-43). Mock token pins (USDC 6-dec, WMNT/mETH/WETH 18-dec) + fee tier 3000.
- `addresses.json` — single source of truth: `sourceRegistry 0x9D23…F090`, `sourceRegistryDeployBlock 39799266`, `agentId 147`, venue router/quoter, the 4 mock tokens + decimals, the 3 pools. Extend with `sequaExecutor` + relayer address at deploy.
- `src/SourceRegistry.sol` — emits `SignalRecorded` + typed `SignalDecoded` (D-33) the engine ingests.

### External canonical (read-only references)
- Uniswap V3 `ISwapRouter.exactInputSingle` / `IQuoterV2.quoteExactInputSingle` ABIs — identical surface to the self-deployed fork (the executor's router call + the engine's re-quote).
- Mantle Sepolia: Chain ID 5003, RPC `https://rpc.sepolia.mantle.xyz`, Explorer `https://sepolia.mantlescan.xyz/` (SequaExecutor verification surface).
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **`reconcile-shared.ts`** — D-07 codec (`encodeSignal`/`decodeSignal`/`matchKey`) reused verbatim by both the mirror engine (decode incoming `SignalRecorded`) and the extended reconciler (D-60).
- **`reconcile.ts`** — chunked `getLogs` scan + classifier; the engine copies its bounded-scan/cursor discipline (D-56) and the reconciler is extended in place for source-vs-follower pairing (D-60, D-65).
- **`quote.ts`** — QuoterV2 `simulateContract` read reused for per-follower `minAmountOut` (D-54).
- **`recordSignal.ts`** — the source-side `exactInputSingle` builder; the executor/engine mirror its `ExactInputSingleParams` derivation (with `recipient = follower`).
- **`config.ts` / `health.ts`** — fail-closed boot guard + `/healthz` patterns reused for the engine (D-66).
- **Foundry deploy+verify scripts** (`script/DeployPhase1.s.sol`, `VerifyPhase1.sh`) — the deploy+verify+write-back pattern for `SequaExecutor`.
- **`ITradeExecutor.sol`** — the interface `SequaExecutor` implements (already declared since Phase 0).
- **`FollowRegistry.sol`** — reused untouched as the on-chain follow graph + authorization (D-55).

### Established Patterns
- **One-process-per-key nonce discipline** — agent operator + noise-bot keys are already each single-process; the engine adds a **third** dedicated relayer EOA (D-53). Never share a key across concurrent processes.
- **Foundry-first contracts** — deploy via `forge script`, verify on Mantle Explorer, pin addresses in `addresses.json`/`SequaConstants.sol` as deploy-time output. `Ownable` + `ReentrancyGuard` baseline (FollowRegistry/SourceRegistry precedent) → `SequaExecutor` inherits both; `nonReentrant` on `executeTrade`.
- **Reconciler-as-acceptance-gate** (D-40 → D-65) — the same CLI that proves correctness is the gate and later the UI "Verify" path.
- **Best-effort mirror ordering** (D-34) — no on-chain ordering guarantee; the reconciler's side-by-side fill comparison *is* the verifiability story, not a tight coupling.

### Integration Points
- `SourceRegistry.SignalRecorded` / `SignalDecoded` (`0x9D23…F090`, from block 39799266) → mirror engine ingest.
- `FollowRegistry.followersOf` / `followState` / `Mirrored` / `Unmirrored` (`0x8d55…`) → engine follower discovery + per-follower `capital`.
- `SequaExecutor.executeTrade` ← dedicated relayer EOA (the engine's dispatcher) calls it per active follower per signal.
- UniV3-fork `SwapRouter.exactInputSingle` (`0x3b8e…c1E0`) ← `SequaExecutor` routes the follower's scoped swap (output `recipient = follower`).
- `QuoterV2` (`0x9CaC…87cf`) ← engine re-quote per follower.
- `addresses.json` ← extended with `sequaExecutor` + relayer; consumed by the engine, the reconciler, and the Phase-4 one-tap flow (executor address + the 4-token approval set, D-63).
</code_context>

<specifics>
## Specific Ideas

- **The proportional shape is itself the trust signal.** Showing a follower's position is the same *percentage shape* as the source's (D-50) visually proves the mirror is faithful — design the Phase-4 card to surface it.
- **Determinism discipline carries from the source strategy to the mirror math** — same `(sourceAmountIn, followerCapital, sourceBaseline)` always yields the same `followerAmountIn`, no float drift, because this feeds the on-chain execution + the verifiability record the whole product rests on.
- **Layered, independent defenses** (D-52/D-59/D-58): relayer gate ⊥ scoped allowance+ceiling ⊥ slippage+router check ⊥ kill switch — none subsumes another. Prove the `executeTrade`-reverts-for-non-relayer negative case explicitly.
- **"We don't trap funds"** — the kill switch only halts Sequa; `approve(executor, 0)` self-revocation always works (D-58). This is the custody flex for the institutional panel, paired with Phase 1's "we don't hide misses" (`invalidateSignal`).
- **The side-by-side reconcile (D-60) is the on-camera mirror proof**, not just a test — it is CON-demo-moments #4.
</specifics>

<deferred>
## Deferred Ideas

- **Harden/redeploy FollowRegistry** (validate `sourceId` against the live SourceRegistry; pin the official executor; resolve the `ITradeExecutor` lint by wiring the type) → deferred; real value but not worth the redeploy + Phase-4 address-propagation churn under the deadline (D-55).
- **Per-token kill granularity** and **backfill for late joiners** → rejected for this timeline (D-58, D-62).
- **Always-on VPS for agent + engine** → still deferred per the Phase-1 user decision; ~2026-06-13 is the "decide" trigger and now covers both processes (D-66, `01-HUMAN-UAT.md`).
- **Live ERC-8004 reputation accrual** (`giveFeedback` from follower address on settled mirrored trades, `getSummary`, `clientAddresses[]` allowlist) → **Phase 3**; Phase 2 produces the settled trades it feeds on.
- **One-tap mirror UI, agent-card "Verify" button, your-follows view** → **Phase 4**; consumes the Phase 2 executor address, the 4-token approval set (D-63), the capital unit (D-64), and the extended reconciler (D-60).

### Reviewed Todos (not folded)
- `followregistry-itradeexecutor-anchor.md` (`resolves_phase: 2`, info-level cleanup) — **reviewed, not folded.** Resolving it requires touching `FollowRegistry`, but D-55 reuses the skeleton untouched. The `ITradeExecutor` unused-import lint therefore stays an accepted, documented info-level note (it ships no bug). The TODO remains open in `.planning/todos/pending/`.
</deferred>

---

*Phase: 02-mirror-execution*
*Context gathered: 2026-06-12*
