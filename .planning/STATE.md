---
gsd_state_version: 1.0
milestone: v1.0
milestone_name: milestone
status: Ready to execute
last_updated: "2026-06-12T19:30:00.000Z"
progress:
  total_phases: 6
  completed_phases: 2
  total_plans: 18
  completed_plans: 17
  percent: 94
---

# STATE: Sequa

## Project Reference

- **Project**: Sequa — Follow a proven AI trading agent in one tap. Mirror its moves to your wallet; you keep custody; the agent's track record is on-chain.
- **Core value**: Verifiable on-chain copy-trading. Every source signal and every settled result is recorded on Mantle. The screenshot is replaced with proof.
- **Hackathon**: Mantle Turing Test Hackathon 2026 (Phase 2 — AI Awakening).
- **Primary track**: Consumer & Viral DApps.
- **Prize stack targeted**: Consumer & Viral ($8.5K) + Best UI/UX ($3K) + Community Voting (2 × $8.5K) + 20 Project Deployment Award ($1K).
- **Deadline**: 2026-06-15.
- **Today**: 2026-06-07 (8-day runway).
- **Current focus**: Phase 1 COMPLETE + verified (2026-06-11) — source agent LIVE on Mantle Sepolia (ERC-8004 agentId 147, extended SourceRegistry `0x9D23…F090`), first recordSignal→swap landed, D-40 reconcile gate passed (orphan 0). Agent + noise bot running locally accruing the track record; VPS hosting + UptimeRobot deferred by user decision (`01-HUMAN-UAT.md`). Ready for Phase 2 (mirror execution).

## Current Position

Phase: 2
Plan: 02-06 complete (Wave 2 — deploy + VERIFY SequaExecutor LIVE on Mantle Sepolia: `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a`, source-verified green check (solc 0.8.28 / Etherscan V2 chainid=5003). Deploy tx `0x71cd9308…`; 1 CREATE + 6 owner-setup txs (setRelayer + 4×setPerTokenCeiling + setMaxSlippageBps) all succeeded. On-chain CONFIRMED: router()=UniV3-fork `0x3b8e…c1E0` (NOT FusionX, D-43), isRelayer(`0x28071D75…`)=true, owner()=`0x0C83…0B21`, maxSlippageBps=100, paused=false, ceilings non-zero (USDC 500e6 / WMNT 1e21 / mETH 1e18 / WETH 1e18). 3 deploy scripts (DeploySequaExecutor.s.sol / VerifySequaExecutor.sh / persistSequaExecutor.ts) + write-back: addresses.json gained sequaExecutor+relayer, deployments/sepolia.json gained contracts.sequaExecutor verified=true. ENGINE UNBLOCKED — assertEngineConfig (W3) stops fail-closing now a real executor address + RELAYER_PRIVATE_KEY (in agent/.env) exist; npm run engine boots. REQ-03 on-chain portion LIVE+verified); next 02-07 (extend reconciler classifyFollowerSwaps + live 2-follower mirror acceptance gate, checkpointed)
  **PRE-LAUNCH AUDIT (2026-06-11):** ran a 4-reviewer adversarial audit of ALL Phase 1 code (chain-layer ABI/mismatch, Solidity, runtime, strategy/narration/eval). Contract↔ABI mismatches = **ZERO** (verified against live deployed contracts). Found + FIXED 3 launch-blockers — reconciler scanned from genesis (D-40 gate could never pass) → bounded log-based scan from deploy block 39799266 + chunked getLogs; recordSignal left orphans + aborted the tick on a decode throw → robust decode + per-signal isolation; same-tick multi-BUY double-spent USDC → sized off running balance — plus ~9 HIGH/MED (SELL dust-skip, UTC-day cap, noise-bot directional crossing, signalFidelity inversion fail-closed, format gate ≤2-sentence + leakage, /healthz error handler, tx-receipt timeouts, matchKey, thesis-push rebase) and LOWs, across **13 atomic fix commits**. Gates green: forge 31, tsc clean, vitest 119. NO deployed-contract source changed (preserves verified on-chain bytecode); documented-only: Ownable-unused, registerSource front-run (Phase-2), encodePriceSqrt approx.

- **Phase 1 — Source + signals — COMPLETE (2026-06-11)** — 6/6 plans, D-40 acceptance gate passed (`reconcile --assert` matched 2 / orphan 0). Live-launch summary: 01-01 live venue + mocks + pools; 01-02 extended SourceRegistry; 01-03 built the `agent/` TypeScript cores (pure strategy + narration + eval); 01-04 built the chain bridge (`agent/src/chain/*` + `agent/scripts/registerIdentity.ts`) — the 5-field codec (D-40), QuoterV2 simulate read, the 2-tx hot path, the ERC-8004 mint one-shot (live mint DEFERRED to Plan 06); 01-05 assembled the runtime — `agent/src/index.ts` 30s poll loop (await recordSignalThenSwap then void narrateAndStore, NEVER awaited), `config.ts` fail-closed `assertConfig()` (W3), `store/thesisStore.ts` (D-09/D-37), `health.ts` /healthz (D-38), `scripts/reconcile.ts` (--assert D-40 acceptance gate, pure classifier), `scripts/noiseBot.ts` (separate EOA, D-24). Build-only: tsc clean + 81 tests green, no live chain run. Plan 06 has REDEPLOYED + verified the extended SourceRegistry (`0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090`) and written it to addresses.json; the remaining 01-06 steps — publish AGENT_URI, live ERC-8004 mint + registerSource (so `assertConfig()` stops throwing), first live recordSignal→swap, `reconcile.ts --assert` orphan==0 acceptance gate (D-40), and always-on VPS hosting + UptimeRobot — are DONE: AGENT_URI published, ERC-8004 agentId 147 minted + registerSource, first live recordSignal→swap (`0xb9af78c1` → `0xa33b92bb`), `reconcile --assert` orphan==0 PASSED (D-40). Only always-on VPS hosting + UptimeRobot is DEFERRED by user decision (tracked in `01-HUMAN-UAT.md` / `01-VERIFICATION.md`). 5 runtime bugs fixed taking it live (registerIdentity entry-guard/.env-path/dotenv, noiseBot dotenv, thesisStore→Contents-API); verified 4/4 ROADMAP + 29/29 must-haves, forge 31 / vitest 119.
- **Phase**: 0 — Lock — Complete
- **Plans**: 5 plans across 4 waves (00-01 → 00-02/03 → 00-04 → 00-05) — all complete
- **Status**: Complete (5/5 plans; 3 of 3 official Technical Deployment criteria cleared; submission packet `.planning/phases/00-lock/DEPLOYMENT.md` ready for Phase 5 paste-into-DoraHacks)
- **Progress**: `[█████████░] 94% — 17 plans complete (2/6 phases: 0 + 1 done; Phase 2: Wave-0 02-01/02-02 RED scaffolds + Wave-1 02-03 SequaExecutor GREEN + 02-04 engine pure+read foundation GREEN + Wave-2 02-05 dispatch + mirror daemon GREEN + 02-06 SequaExecutor DEPLOYED + VERIFIED LIVE on Sepolia landed)`
- **Last activity**: Plan 00-05 completed (2026-06-08) — end-to-end `registerSource → recordSignal → mirror` tx sequence submitted live on Mantle Sepolia from independent deployer + follower EOAs; DEPLOYMENT.md packet committed.
  - SourceRegistry: `0x97a724ca8d70aee206b8d56925a735511d3cd5c8` — [verified](https://sepolia.mantlescan.xyz/address/0x97a724ca8d70aee206b8d56925a735511d3cd5c8#code)
  - FollowRegistry: `0x8d5593076161321af5433742f7514172f2786aec` — [verified](https://sepolia.mantlescan.xyz/address/0x8d5593076161321af5433742f7514172f2786aec#code)
  - registerSource tx: [`0x0ebb8ba0...`](https://sepolia.mantlescan.xyz/tx/0x0ebb8ba06db5a30521c06adc08ba7a9cad0777fbf892ee3d32a5063c63c468c0)
  - recordSignal tx (AI-callable on-chain function): [`0x58eda28a...`](https://sepolia.mantlescan.xyz/tx/0x58eda28ab912bbeb29d3329e546f00914919f62f4d1f9b2f56bbc9fb7eba4e1e)
  - mirror tx (from follower `0xeC31...B615`): [`0x23bed06b...`](https://sepolia.mantlescan.xyz/tx/0x23bed06b125f90a62ed6f2072952eda239f219612627bb43a07679d927c331d2)

## Phase Status Overview

| Phase | Name | Status | Non-negotiable |
|---|---|---|---|
| 0 | Lock | Complete (2026-06-08) — 5/5 plans, 4/4 waves | Yes |
| 1 | Source + signals | Complete (2026-06-11) — 6/6 plans, D-40 gate passed (orphan 0); VPS hosting deferred | Yes |
| 2 | Mirror execution | In progress (6/7 — Wave-0 02-01/02-02 RED scaffolds + Wave-1 02-03 SequaExecutor GREEN + 02-04 engine pure+read foundation GREEN + Wave-2 02-05 dispatch + mirror daemon GREEN + 02-06 SequaExecutor deployed + VERIFIED LIVE on Sepolia `0x802ad7…Ca05a`) | Yes |
| 3 | ERC-8004 + reputation | Not planned | No (first to cut) |
| 4 | Frontend wire-up + share card | Not planned | Yes |
| 5 | Ship | Not planned | Yes |

## Performance Metrics

- **Requirements covered**: 14/14 mapped to phases (REQ-01 completed in Plan 01-02).
- **ADR decisions locked**: 6/6 (DEC-001 venue, DEC-002 pair set, DEC-003 executor pattern, DEC-004 ERC-8004 deployments, DEC-005 ERC-8004 surface, DEC-006 prize + panel + dates).
- **SPEC constraints active**: 13.
- **Conflicts**: 0 blockers, 0 warnings, 5 INFO auto-resolved.

### Plan execution metrics

| Phase | Plan | Duration | Tasks | Files | Completed |
|---|---|---|---|---|---|
| 1 | 02 | ~22 min | 2 | 3 | 2026-06-10 |
| 1 | 03 | 33 min | 3 | 29 | 2026-06-10 |
| 1 | 04 | ~75 min | 3 | 10 | 2026-06-11 |
| 1 | 05 | ~16 min | 3 | 10 | 2026-06-11 |
| 2 | 01 | ~3 min | 2 | 2 | 2026-06-12 |
| 2 | 02 | ~14 min | 2 | 5 | 2026-06-12 |
| 2 | 03 | ~4 min | 2 | 1 | 2026-06-12 |
| 2 | 04 | ~13 min | 3 | 8 | 2026-06-12 |
| 2 | 05 | ~10 min | 2 | 5 | 2026-06-12 |
| 2 | 06 | ~12 min | 2 | 5 | 2026-06-12 |

## Accumulated Context

### Decisions (locked, do not re-litigate)

- DEC-001 — FusionX V3 is the sole DEX venue.
- DEC-002 — Three USDC-quoted pairs only: WMNT/USDC, mETH/USDC, WETH/USDC.
- DEC-003 — Non-custodial executor pattern is scoped ERC-20 allowance + `SequaExecutor.sol` behind an `ITradeExecutor` interface. ERC-4337 session keys, personal vault, and Safe module are rejected for this timeline.
- DEC-004 — Use canonical Mantle ERC-8004 deployments. Skip ValidationRegistry. Self-feedback is impossible by construction. `clientAddresses[]` allowlist strategy must be resolved in Phase 3 planning.
- DEC-005 — Minimum ERC-8004 interface surface only: IdentityRegistry `register`/`getAgentWallet`/`ownerOf` + ReputationRegistry `giveFeedback`/`getSummary`.
- DEC-006 — Prize stack targeted: Consumer & Viral + Best UI/UX + Community Voting + 20 Project Deployment Award. Judging panel and key dates locked.

### Phase 1 execution decisions (Plan 01-03)

- `agent/` strategy core (`src/strategy/maCrossover.ts`) is PURE — only the types import, no network/fs/clock; identical inputs → identical `Signal[]` (mirror-fidelity premise, D-01). Exports `decideSignals` + `decideSignalsDetailed` + `DEFAULT_STRATEGY_CONFIG`.
- BUY sizing = 0.30 of available USDC (D-07 band); SELL flat-sells the holding. `minUsdc` floor = 100 for the D-13 skip. Crossover detected on the final tick vs the prior tick.
- `narrateSignalSafe` (the ONLY runtime entry) never throws/blocks — validate → one retry → deterministic fidelity-correct `fallbackThesis`. Locked params: `claude-haiku-4-5`, max_tokens 120, temperature 0.7; client timeout 8000, maxRetries 2.
- `eval:unit` (vitest over labeled fixtures + signalFidelity/bannedPhrases/thesisSchema) is the always-on offline CI gate — no `ANTHROPIC_API_KEY`. `eval:prompt`/`eval:ci` add the live promptfoo regression.
- REQ-06 remains Pending: Plan 01-03 built the off-chain cores; REQ-06's on-chain acceptance (real recorded signals, reconciler 100%) completes in Plan 05/06.

### Phase 1 execution decisions (Plan 01-04)

- The chain layer (`agent/src/chain/*`) reads EVERY venue/registry address + the agentId from `addresses.json` AT RUNTIME (W2). `requireSourceRegistry`/`requireAgentId` THROW rather than fall back to a stale dev address — Plan 06 fills `sourceRegistry`; `registerIdentity.ts` fills `agentId` at mint. `recordSignal.ts` has zero `0x` address literal.
- The D-07 5-field signal codec (`encodeSignal`/`decodeSignal`/`matchKey`) lives ONCE in `reconcile-shared.ts` (D-40), imported by both the runtime hot path and (Plan 05) the reconciler. A `cast abi-encode` fixture asserts byte-equality with the on-chain `abi.encode` — the 5-field tuple is kept distinct from the 8-field UniV3 router struct (derived at swap time).
- QuoterV2 is read EXCLUSIVELY via viem `simulateContract` (non-view, Pitfall 2) — no view/static read of the quoter in `quote.ts`.
- Hot path `recordSignalThenSwap`: 2-tx (recordSignal → exactInputSingle) from the operator EOA; `amountOutMinimum = minAmountOut` (slippage bound, T-1-12); on swap revert → `invalidateSignal` then return null (D-30). `ensureApprovals` = one-time idempotent `approve(SwapRouter, type(uint256).max)` per token (D-29).
- ERC-8004 mint: `registerIdentity.ts` captures the agentId from the `Transfer(0x0→owner)` mint log (NOT 1 — Pitfall 6), asserts `ownerOf==operator`, calls `registerSource`, persists agentId. BUILT + type-checked; the LIVE MINT is DEFERRED to Plan 06 (needs published AGENT_URI + redeployed SourceRegistry) — NOT run in this plan, no on-chain write.
- Pinned `viem@2.52.2` + `dotenv` as direct agent deps; extended tsconfig `include` with `scripts/**`.

### Phase 1 execution decisions (Plan 01-05)

- The runtime poll loop (`agent/src/index.ts`) enforces THE ordering invariant (AI-SPEC §4 / Pitfall 5): `const signalId = await recordSignalThenSwap(...)` (HOT PATH, awaited) → `if null return` → `void narrateAndStore(...).catch(...)` (NEVER awaited, belt-and-suspenders .catch). A slow/failed Claude can never delay the next 30s tick or the trade. Narration runs `narrateSignalSafe` → pre-publish guardrails (signalFidelity + bannedPhrases, substitute `fallbackThesis` on a trip) → `writeThesis` → one structured log line.
- `config.ts` `assertConfig()` is the W3 FAIL-CLOSED boot guard: throws on unset/zero agentId (positive int, Pitfall 6/T-1-13), sourceRegistry/swapRouter/quoterV2, the 4 token addresses, and OPERATOR_PRIVATE_KEY — invoked at the top of index/reconcile/noiseBot. Strategy constants live here as the single source of truth: pollMs 30_000, cooldownMs 240_000 (D-06 4-min midpoint), dailySoftCap 20 (D-10), buyFraction 0.30 (D-07), pairOrder [WMNT,mETH,WETH] (D-16), pause flag (D-11).
- `scripts/reconcile.ts` is BOTH the deliverable and the Phase 1 acceptance gate (D-40): walks SignalRecorded + SignalInvalidated, matches each non-invalidated signal to the operator's settled exactInputSingle swaps via the SHARED `matchKey` codec (imported from reconcile-shared.ts, not reimplemented); `--assert` exits non-zero on any orphan (orphan==0 to pass). An invalidated-without-swap counts `invalidated`, not orphan (D-30). The classifier `classify()` is PURE — unit-tested with fixture arrays (reconcile.test.ts, 9 tests).
- `store/thesisStore.ts` writes `theses/<agentId>/<signalId>.json` then DEBOUNCED git commit+push via GITHUB_PAT (D-37, commit-flood mitigation); `health.ts` /healthz → {lastTickAt,lastSignalAt,fallbackRate,paused} (D-38); `scripts/noiseBot.ts` uses a SEPARATE NOISE_BOT EOA (D-24), does real swaps, never records signals (grep -c recordSignal == 0), Math.random pair/amount/timing, mints via the public MockERC20 mint at startup.
- `src/isEntry.ts` is the correct ESM entry guard (resolve(argv[1]) compare) so importing a runnable script in a test never executes its main() — fixed a Rule-1 bug where a loose substring check ran reconcile.ts's main() during the unit test.
- Build-only by design: `tsc --noEmit` clean + 81 tests green; the agent/reconciler/noise bot were NOT run live (assertConfig() correctly fail-closes on the unset sourceRegistry/agentId until Plan 06's mint/redeploy). npm scripts added: `agent` (tsx src/index.ts), `reconcile` (tsx scripts/reconcile.ts), `noise` (tsx scripts/noiseBot.ts).

### Phase 2 execution decisions (Plan 02-01 — Wave-0 RED TDD scaffold)

- `test/SequaExecutor.t.sol` + `test/mocks/MockSwapRouter.sol` landed as the Wave-0 RED gate for REQ-03. The suite imports `src/SequaExecutor.sol` (lands in 02-03) so it is RED by design — the ONLY compile error is `Source "src/SequaExecutor.sol" not found` (confirmed: 1 error, 0 unrelated). This is the correct Wave-0 state; NO stub was added to force green.
- Six named tests exist by the exact names the validation map references: `test_executeTrade_revertsForNonRelayer` (MANDATORY, D-52), `_succeedsForRelayer` (recipient==follower + executor residual==0, the non-custodial invariant, D-50/D-52), `_revertsAboveCeiling` (D-59), `_revertsWhenPaused` (D-58 + follower `approve(executor,0)` self-revoke works while paused), `_respectsMinOut` (D-54, via `setRate(1,2)`), `test_router_isPinned` (D-43/DEC-001 — pinned == mockRouter, != dead FusionX `0x8fC0…6E36`).
- `MockSwapRouter` declares the 8-field `ExactInputSingleParams` WITH `deadline` (byte-identical to vendored `lib/v3-periphery/.../ISwapRouter.sol`, selector `0x414bf389`, NOT SwapRouter02 — D-43). It pulls `amountIn` from `msg.sender`, enforces the `amountOutMinimum` floor, and routes deterministic `amountOut` to `recipient` — enabling the follower-receives + residual==0 asserts and the minOut revert.
- The test's `_signal()` encodes the 5-field tuple `(usdc, wmnt, 100e6, 0, 3000)` — the SAME shape as `SIGNAL_TUPLE_PARAMS` in `reconcile-shared.ts`, deliberately distinct from the 8-field router struct (the executor derives that at swap time).
- 1 Rule-1 deviation auto-fixed pre-commit: an invalid hex address literal (`address(0xRELAYER)`) in a test actor would have added a second, unrelated compile error contaminating the "RED only because of the missing implementation" criterion → replaced with valid hex (`0xBEEF` / `0xF0110133`). Commits — Task 1 `81ed636` (test: MockSwapRouter); Task 2 `bfb8b78` (test: RED SequaExecutor suite).

### Phase 2 execution decisions (Plan 02-02 — Wave-0 engine + reconcile vitest RED scaffold)

- Four pure-logic vitest specs landed in `agent/src/engine/` (co-located with the source they test, matching the `vitest run src/engine/` validation filter): `scaling.test.ts` (D-50 `scaleBuyAmount` determinism/floor/clamp+capped, T-02-27), `cursor.test.ts` (D-61 `readCursor`/`writeCursor` deploy-block init `39799266n` + write-temp-then-rename atomic round-trip, T-02-30), `followers.test.ts` (D-62 `isForwardOnlyActive` `active && executor===sequaExecutor && mirroredAt<=signalTimestamp`, INCLUDING the Pitfall-5 timestamp-vs-block guard case ≈1.7e9 vs ≈3.98e7, T-02-28), `dispatch.test.ts` (D-51 `sellAmountOrSkip` zero/dust→null with `dustFloor=10n**BigInt(baseDecimals)`). All RED ONLY because they import unwritten modules (land in 02-04/02-05) — confirmed via `Failed to load url ./{scaling,cursor,followers,dispatch}`; NO stub added.
- `agent/test/reconcile.test.ts` EXTENDED (not rewritten) with `describe('source-vs-follower classifier (D-60/D-65)')` and 4 buckets: capped BUY (`scaleBuyAmount(...).capped===true`) → `capped` not orphan; zero-balance SELL → `zero-noop` not orphan; forward-only-excluded (signal.ts < mirroredAt) → `skip` not orphan; a TRUE orphan (active funded follower that should have mirrored but did not) STILL counted `orphan` so the D-65 `--assert` gate can fail. Reuses the existing `sig()`/`swap()` fixture helpers; imports the SAME `scaleBuyAmount` (D-60 "same code, not reimplemented"). The new entry point is named `classifyFollowerSwaps` (distinct from the green `classify`) and lands in 02-07.
- Rule-3 fix: a STATIC `import … from '../src/engine/scaling'` (an unwritten MODULE) crashed the ENTIRE reconcile.test.ts collection (`0 tests`), taking the 15 PRE-EXISTING green tests RED. Switched to a lazy `await import('../src/engine/scaling')` inside an async `loadFollowerClassifier()` per new `it` → the file collects, the 15 stay GREEN, only the 4 new cases are RED. Locally-declared `FollowerContext`/`FollowerReport` interfaces keep the tsc RED surface to exactly 5 genuine `Cannot find module` errors (02-04/02-05/02-07 targets), no spurious cast/type noise.
- Verification: `npx vitest run` → **119 passed / 4 failed** (the 4 intended RED follower-classifier cases); reconcile.test.ts alone → 15 passed / 4 RED. No pre-existing regression. REQ-05 (Mirror engine) remains Pending — RED specs don't deliver the requirement; it completes when 02-04/02-05/02-07 turn them GREEN. REQ-02 already Complete. Commits — Task 1 `348bed8` (test: engine specs); Task 2 `dda7b7a` (test: reconcile extension). NOTE: `gsd-sdk` at `/c/Users/Ben/bin/gsd-sdk` worked for `roadmap update-plan-progress 2` + `state update-progress`, but `state advance-plan`/`record-metric` couldn't parse this STATE.md's prose Current-Position format → position/metrics rows updated by direct edit (acceptable fallback per the tooling note).

### Phase 2 execution decisions (Plan 02-03 — Wave-1 SequaExecutor GREEN)

- `src/SequaExecutor.sol` (154 lines) implemented — the genuinely-new Phase-2 contract, the GREEN half of the cross-plan TDD cycle whose RED gate is Plan 02-01 (`81ed636` MockSwapRouter + `bfb8b78` RED suite). It implements `ITradeExecutor` (`executeTrade` + `kill` override) and inherits OZ v5 `Ownable, ReentrancyGuard, Pausable`. Compiles at solc 0.8.28 (auto-detect).
- `executeTrade(follower, signal)` decodes the **5-field** tuple `(tokenIn,tokenOut,amountIn,minAmountOut,fee)` (the SAME shape `reconcile-shared.ts` encodes, NOT the 8-field router struct), enforces the four controls — `onlyRelayer` (D-52, reverts `NotRelayer(caller)`), `whenNotPaused` (D-58), `nonReentrant`, per-token `amountIn` ceiling (D-59, reverts `AmountExceedsCeiling(token,amountIn,ceiling)` only when ceiling != 0) — then strict-CEI `safeTransferFrom(follower→this, amountIn)` → `forceApprove(router, amountIn)` (OZ v5, exact amount → zero residual; NOT the removed `safeApprove`) → `exactInputSingle({recipient: follower, deadline: block.timestamp, amountOutMinimum: minAmountOut, sqrtPriceLimitX96: 0})` → emit `TradeMirrored`.
- `ISwapRouter` declared **inline** (8-field `ExactInputSingleParams` WITH `deadline`, live original SwapRouter selector `0x414bf389`) rather than imported from `lib/v3-periphery` (solc 0.7.6, heavy) — plan-preferred, Pitfall-1-safe. The `router` is `immutable` constructor-pinned (D-43 — never the dead FusionX `0x8fC0…6E36`). `recipient: follower` is the load-bearing non-custodial line (executor residual == 0, asserted by the test). `maxSlippageBps` stored as D-54 defense-in-depth only — the executor does NOT call QuoterV2; the router's `amountOutMinimum` floor enforces slippage. `kill()`/`unkill()` = OZ `_pause()`/`_unpause()` (owner trips AND clears); follower `approve(executor,0)` self-revoke works while paused (outside this contract).
- Verification: `forge test --match-contract SequaExecutorTest` → **6/6 GREEN**; full `forge test` → **37/37 GREEN** (31 Phase-1 baseline + 6 new, zero regression). All 8 STRIDE threats (T-02-01..T-02-08) mitigated + proven by the suite. ZERO behavioral deviations — the body matches 02-RESEARCH Pattern 1 verbatim; one cosmetic doc-comment edit removed the literal `0x04e45aaf` to satisfy Task 1's own `grep -c == 0` AC. Single `feat` commit `de69fd1` (both TDD tasks target one cohesive file — no meaningful intermediate state to split). REQ-03 on-chain portion delivered (scoped allowance + kill + slippage floor + pinned router + `recipient=follower`); the UI revocation + "Sequa never holds your funds" disclosure remains Phase 4 → REQUIREMENTS.md REQ-03 marked "On-chain complete (UI → Phase 4)". `gsd-sdk roadmap update-plan-progress 2` ran (summary_count 3); STATE.md rows direct-edited (prose-format fallback).

### Phase 2 execution decisions (Plan 02-04 — Wave-1 engine pure+read foundation GREEN)

- Built the engine's PURE + read-only foundation: `agent/src/engine/scaling.ts` (`scaleBuyAmount` — PURE deterministic floor+clamp BUY scaler, BigInt division = floor, clamp to followerCapital sets `capped=true`, strict `>` so a scaled amount EQUAL to capital is not capped; no float/parseUnits — D-50), `engineConfig.ts` (`assertEngineConfig` fail-closed boot guard W3 + LOCKED constants `SOURCE_BASELINE=10_000_000000n`/`SLIPPAGE_BPS=100n`/`BPS`/`ENGINE_POLL_MS=7_000`/`BLOCK_CHUNK=9000n`/`AGENT_ID=147n`), `cursor.ts` (`readCursor`/`writeCursor` — atomic write `.tmp` then `renameSync`; absent/corrupt file defaults to the SourceRegistry deploy block 39799266, never genesis — D-56/D-61), `followers.ts` (`isForwardOnlyActive` = `active && getAddress(executor)===getAddress(sequaExecutor) && mirroredAt<=signalTimestamp`; `fetchActiveFollowers` reads followersOf + per-follower followState read-only — D-55/D-62).
- **D-62 / Pitfall 5 nailed:** `isForwardOnlyActive` compares `mirroredAt` (a uint64 **block.timestamp** from `followState`) to the SIGNAL timestamp, NEVER `log.blockNumber` — `grep -c blockNumber followers.ts == 0`. The 02-02 guard case (block-number-magnitude 39_800_000 vs timestamp 1_700_000_000 → excluded) passes.
- Extended the shared chain layer: `abis.ts` gains `sequaExecutorAbi` (executeTrade/kill/unkill/setRelayer/setPerTokenCeiling/setMaxSlippageBps + isRelayer/router/perTokenCeiling views + TradeMirrored/RelayerSet events + NotRelayer/AmountExceedsCeiling custom errors) and `followRegistryAbi` (followersOf/followState + Mirrored/Unmirrored). `clients.ts` gains the **relayer signing triple** `requireRelayerKey`/`relayerAccount`/`makeRelayerWalletClient` reading `RELAYER_PRIVATE_KEY` (D-53) with viem `nonceManager` for back-to-back tx sequencing; `RuntimeAddresses` gains `sequaExecutor?`/`relayer?`/`followRegistry?`; `loadAddresses` parses+checksums them; `requireSequaExecutor`/`requireFollowRegistry` guards mirror `requireSourceRegistry`. W2 grep gate clean (zero raw 0x40-hex literals in either chain module).
- **Single source of truth (W2):** added `followRegistry` `0x8d55…6aec` (the D-55 live Phase-0 skeleton) to `addresses.json` rather than pinning a constant — the engine reads it via `loadAddresses`. `sequaExecutor`/`relayer` are written by Plan 02-06's deploy + setRelayer; `assertEngineConfig` fail-closes (W3) until then.
- Verification: `scaling.test.ts` 6/6, `cursor.test.ts` 5/5, `followers.test.ts` 6/6 GREEN (the 02-02 RED specs); full `npx vitest run` **136 passed / 4 failed** = 119 Phase-1 baseline intact + 17 new, NO regression. `tsc --noEmit` clean except the single expected `src/engine/dispatch.test.ts → ./dispatch` (Plan 02-05 target). RED-by-design (correct): `dispatch.test.ts` (02-05) + the 4 `reconcile.test.ts` classifier buckets (`classifyFollowerSwaps`, 02-07). ZERO behavioral deviations (two in-scope cosmetic adjustments only: reword a `scaling.ts` comment to satisfy the float-token grep AC; chose the plan-preferred `addresses.json` branch over a constant). REQ-05 (Mirror engine) stays **Pending** — this plan delivers the Scale primitive + read foundation, not the Watch/Execute/Attribute daemon (02-05/02-06/02-07); REQ-02 already Complete. Commits — Task 1 `7d9e72f` (feat: scaler + engineConfig); Task 2 `f1bbadb` (feat: cursor + followers); Task 3 `ec4b89e` (feat: abis + clients relayer triple). `gsd-sdk roadmap update-plan-progress 2` (summary_count 4) + `state update-progress` (15/18, 83%) ran; Current-Position/metrics/decisions rows direct-edited (prose-format fallback per tooling note). `requirements mark-complete` reported not_found (REQUIREMENTS.md IDs carry label suffixes); no requirement flips Complete this plan by design.

### Phase 2 execution decisions (Plan 02-05 — Wave-2 dispatch + mirror daemon GREEN)

- Built the engine's signing dispatch path + the mirror daemon, turning the 02-02 `dispatch.test.ts` RED spec GREEN (6/6). `agent/src/engine/dispatch.ts`: `sellAmountOrSkip` (PURE D-51 SELL zero/dust no-op, `dustFloor=10^baseDecimals`) + `dispatchToFollower` (BUY `scaleBuyAmount`+minOut requote D-50/D-54; SELL `balanceOf`→`sellAmountOrSkip`; shared `encodeSignal` codec + `quote()` simulate + bounded `waitForReceipt`; transient-ONLY bounded retry, a revert throws immediately so the caller isolates+skips, D-61). `agent/scripts/engine.ts`: the daemon mirroring index.ts boot order — assertEngineConfig fail-closed FIRST (W3) → relayer client (nonceManager, D-53) → engine /healthz (port 8081, D-66 shape) → readCursor → chunked-getLogs SignalRecorded poll → SEQUENTIAL for...of per-follower dispatch with per-signal cursor advance ONLY after every active follower is attempted (D-61). Exported `waitForReceipt` from recordSignal.ts (reuse the ONE bounded helper); `startHealthServer` gained an optional generic `project` param (source /healthz unchanged). BUILD-ONLY by design: assertEngineConfig fail-closes until 02-06 deploys SequaExecutor + sets the relayer key. Verification: dispatch.test.ts 6/6 GREEN, tsc clean, full vitest 142/146 (only the 4 02-07 classifyFollowerSwaps buckets RED, NO regression). REQ-05, REQ-02 reported. Commits — Task 1 `dbc9a28` (feat dispatch), Task 2 `0261c12` (feat daemon+health+package); `6ad46bb` (docs complete).

### Phase 2 execution decisions (Plan 02-06 — Wave-2 deploy + VERIFY SequaExecutor LIVE)

- **LIVE deploy + source verification.** `SequaExecutor` deployed + source-VERIFIED (green check) on Mantle Sepolia at `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a` (chain 5003, solc 0.8.28, Etherscan V2 chainid=5003). Deploy tx `0x71cd930814535932105b398a4654b8a50920619baed3aef68465fa7bf4523f8e`; 1 CREATE + 6 owner-setup txs (setRelayer `0x164d607c…`; setPerTokenCeiling ×4 `0x5848217e…`/`0x98957932…`/`0x3685368a…`/`0x14013842…`; setMaxSlippageBps `0x40b82507…`) all succeeded in the SAME broadcast → the trust controls were live the instant the contract existed (no unconfigured window). Explorer: https://sepolia.mantlescan.xyz/address/0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a#code
- **On-chain reads CONFIRMED** (the checkpoint verification): `router()` = `0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0` (the UniV3-fork, NOT the dead FusionX — D-43/DEC-001, T-02-19 mitigated); `isRelayer(0x28071D753010D01E1E4F1b9b98585520fD316675)` = true (D-52, T-02-20); `owner()` = `0x0C837aDA52E8Dd4b16Ae39D864FD5eEB82B80b21` (the Phase-1 deployer); `maxSlippageBps()` = 100 (1%, D-54/A6); `paused()` = false; `perTokenCeiling` — USDC 500000000 (500e6), WMNT 1e21, mETH 1e18, WETH 1e18 (all non-zero → D-59 ceiling guard armed, T-02-20). Ceilings sized demo-small-but-non-zero resolves 02-RESEARCH Open Q2.
- **3 deploy scripts** mirror the Phase-1 trio verbatim: `script/DeploySequaExecutor.s.sol` (`new SequaExecutor(ROUTER)` + 6 owner calls; named `internal constant`s with D-xx comments, no inline magic; simulate-first doc note), `script/VerifySequaExecutor.sh` (solc 0.8.28 / Etherscan V2 chainid=5003 / `--constructor-args` via `cast abi-encode` / `j()` jq helper), `script/persistSequaExecutor.ts` (merge-one-field-keep-the-rest write-back, 2-space + trailing newline). Persists ONLY public addresses, never keys (T-02-21).
- **Write-back (single source of truth, W2):** `addresses.json` gained `sequaExecutor` + `relayer` (`followRegistry` `0x8d55…6aec` already present from 02-04, the D-55 live skeleton reused verbatim); `deployments/sepolia.json` gained the `contracts.sequaExecutor` block with `verified=true`. The engine + reconciler + Phase-4 one-tap flow read these.
- **ENGINE UNBLOCKED:** `assertEngineConfig` (the W3 fail-close from 02-04/02-05's build-only design) stops throwing now that a real executor address + `RELAYER_PRIVATE_KEY` (set in gitignored agent/.env) exist → `npm run engine` boots and mirrors live. The build-then-go-live split (mirroring Phase 1) is honored.
- **REQ-03 on-chain portion LIVE + verified** (scoped allowance via forceApprove exact-amount/zero-residual, whitelisted pinned router, per-token caps, slippage floor, kill switch, recipient=follower) — now publicly auditable on the verified source (CON-anti-patterns verified-on-chain trust story; T-02-22 mitigated). The UI `approve(executor,0)` revocation + "Sequa never holds your funds" disclosure remains Phase 4. ZERO deviations — Task 1 scripts compiled/linted clean, Task 2 live deploy/verify/write-back succeeded first try, no reverts. Commits — Task 1 `ca7eaa2` (feat scripts, prior agent), Task 2 `b85a138` (feat write-back). `gsd-sdk roadmap update-plan-progress 2` ran (summary_count 6, checked the 02-06 box + 6/7 table); STATE.md Current-Position/metrics/decisions/session direct-edited (prose-format fallback per the tooling note).

### Pre-existing assets (factor into planning)

- Full UI already built in Claude Design — Phase 4 is wire-up + Open Graph export, NOT greenfield.
- Phase 0 strategic groundwork already complete (venue, pair set, executor pattern, ERC-8004 status). Only the skeleton-contract deploy + verify remains for Day 1.

### Active todos

- Phase 1 planning: `/gsd-plan-phase 1` — Source + signals (one verifiable Claude-driven source agent on the locked FusionX V3 pair set, recording every decision on-chain).
- Carry the `.planning/phases/00-lock/DEPLOYMENT.md` paragraph forward to the DoraHacks submission packet (Phase 5).
- Re-confirm the deployment-award fine print on the DoraHacks portal at submission time (DEC-006); current Phase 0 packet matches the 7-item fine print verbatim as of 2026-06-08.

### Blockers

None.

### Risks (carry through every phase)

- **Mirror fidelity** — if follower trades drift from the source, the whole premise breaks. Mitigation: constrained deterministic source strategies + fixed pair set (DEC-002).
- **Regulatory optics** — copy-trading reads as money-management to compliance-aware judges (Hashed, Caladan). Mitigation: lead with non-custodial-by-design + scoped/revocable authorization + framing as "follow a verifiable strategy," not "we manage your money."
- **Sui Overflow attention split** — deadline 2026-06-16, one day after Sequa. Protect non-negotiable phases (0, 1, 2, 4, 5); Phase 3 is the designated absorber if attention drifts.
- **Shallow-to-institutional-panel perception** — mitigation: lead every conversation with on-chain verifiability and portable reputation; visuals win the side prizes, verifiability wins the track.

### Scope cut lines (apply in order if forced)

1. Drop multiple source agents → ship one strong verifiable source.
2. Drop the live reputation accrual loop → present reputation as designed view backed by on-chain performance.
3. Drop personal-vault execution → already the default per DEC-003.
4. Drop risk-cap configuration → mirror at fixed scale.
5. Reduce pair set to a single pair → overrides part of DEC-002, document explicitly.

### Ship-core minimum

One verifiable source agent + on-chain signals + non-custodial mirror into a follower wallet + leaderboard + agent card + one-tap follow + shareable card.

## Session Continuity

- **This session**: Finalized Plan 02-06 (2026-06-12) — Phase 2 Wave-2 LIVE: `SequaExecutor` DEPLOYED + source-VERIFIED on Mantle Sepolia at `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a` (solc 0.8.28 / Etherscan V2 chainid=5003, green check). Deploy tx `0x71cd9308…`; 1 CREATE + 6 owner-setup txs (setRelayer + 4×setPerTokenCeiling + setMaxSlippageBps) all succeeded in one broadcast. On-chain CONFIRMED: router()=UniV3-fork `0x3b8e…c1E0` (NOT FusionX, D-43), isRelayer(`0x28071D75…`)=true, owner()=`0x0C83…0B21`, maxSlippageBps=100, paused=false, ceilings non-zero (USDC 500e6 / WMNT 1e21 / mETH 1e18 / WETH 1e18). 3 deploy scripts (`DeploySequaExecutor.s.sol` / `VerifySequaExecutor.sh` / `persistSequaExecutor.ts`, commit `ca7eaa2` from the prior agent) + write-back (`b85a138`): `addresses.json` gained sequaExecutor+relayer, `deployments/sepolia.json` gained `contracts.sequaExecutor` verified=true. ENGINE UNBLOCKED — assertEngineConfig (W3) stops fail-closing now a real executor address + `RELAYER_PRIVATE_KEY` (agent/.env) exist; `npm run engine` boots. REQ-03 on-chain portion LIVE+verified (UI revocation+disclosure → Phase 4). ZERO deviations (live deploy/verify/write-back succeeded first try). `02-06-SUMMARY.md` written, self-check PASSED. `gsd-sdk roadmap update-plan-progress 2` (summary_count 6, 6/7); STATE/ROADMAP direct-edited (prose fallback). The blocking human-action live-broadcast checkpoint was run by the orchestrator; this finalization committed the write-back + summary + state.
- **Next action**: Execute Plan 02-07 (extend reconciler `classifyFollowerSwaps` source-vs-follower side-by-side, reusing 02-04's `scaleBuyAmount`/`isForwardOnlyActive` + 02-05's `sellAmountOrSkip` — turns the 4 RED reconcile.test.ts buckets GREEN; SignalClass gains `'capped'|'zero-noop'|'skip'`) + the LIVE 2-follower mirror acceptance gate (each follower `mirror`s + `approve`s the executor; `npm run engine` dispatches scaled executions; reconcile --assert verifies the side-by-side). The executor is live + configured, so the engine boots. After 02-07 the orchestrator marks Phase 2 complete.

- **Last session (prior)**: Executed Plan 02-04 (2026-06-12) — Phase 2 Wave-1 GREEN: built the engine's PURE + read-only foundation, turning the 02-02 scaling/cursor/followers RED specs GREEN (17 new tests). `agent/src/engine/scaling.ts` (`scaleBuyAmount` PURE floor+clamp BUY scaler, BigInt-only, D-50), `engineConfig.ts` (`assertEngineConfig` fail-closed W3 + LOCKED `SOURCE_BASELINE=10_000_000000n`/`SLIPPAGE_BPS=100n`/etc.), `cursor.ts` (atomic temp-then-`renameSync` block cursor, deploy-block 39799266 default, D-56/D-61), `followers.ts` (`isForwardOnlyActive` compares mirroredAt timestamp to signal timestamp NEVER block number — D-62/Pitfall 5; `fetchActiveFollowers` read-only discovery). Extended `chain/abis.ts` (`sequaExecutorAbi` + `followRegistryAbi`) + `chain/clients.ts` (relayer triple `requireRelayerKey`/`relayerAccount`/`makeRelayerWalletClient` with viem `nonceManager` reading `RELAYER_PRIVATE_KEY` D-53; `RuntimeAddresses.{sequaExecutor,relayer,followRegistry}`; `loadAddresses` parsing; `requireSequaExecutor`/`requireFollowRegistry`). Added `followRegistry` `0x8d55…6aec` (D-55) to `addresses.json` as the single source of truth (W2 — no hard-coded literal). `scaling.test.ts` 6/6 + `cursor.test.ts` 5/5 + `followers.test.ts` 6/6 GREEN; full `npx vitest run` **136 passed / 4 failed** (119 baseline intact + 17 new, NO regression); `tsc --noEmit` clean except the single 02-05 `./dispatch` target. RED-by-design: `dispatch.test.ts` (02-05) + 4 reconcile classifier buckets (`classifyFollowerSwaps`, 02-07). ZERO behavioral deviations. Commits — Task 1 `7d9e72f`, Task 2 `f1bbadb`, Task 3 `ec4b89e` (all feat). `02-04-SUMMARY.md` written, self-check PASSED. `gsd-sdk roadmap update-plan-progress 2` (summary_count 4) + `state update-progress` (15/18, 83%) ran; Current-Position/metrics/decisions direct-edited (prose-format fallback). REQ-05 stays Pending (Scale primitive delivered; Watch/Execute/Attribute = 02-05/06/07); REQ-02 already Complete.
  _(Plan 02-05 + 02-06 are now COMPLETE — see "This session" above for the current next action: Plan 02-07.)_

- **Last session (prior)**: Executed Plan 01-05 (2026-06-11) — assembled the full agent runtime in `agent/src/` + `agent/scripts/`: `config.ts` (W3 fail-closed `assertConfig()` + locked strategy constants), `store/thesisStore.ts` (theses/<agentId>/<signalId>.json + debounced PAT push, D-09/D-37), `health.ts` (/healthz → {lastTickAt,lastSignalAt,fallbackRate,paused}, D-38), `index.ts` (the 30s poll loop — await recordSignalThenSwap HOT PATH then void narrateAndStore NEVER awaited, cooldown/cap/pause/pair-order enforced, pre-publish guardrails, structured logs), `isEntry.ts` (correct ESM entry guard), `scripts/reconcile.ts` (pure classifier + --assert D-40 acceptance gate, imports the shared codec), `scripts/noiseBot.ts` (separate NOISE_BOT EOA, real swaps, never records signals, Math.random). Commits — Task 1: `a50caf0` (feat); Task 2: `bb864cd` (feat); Task 3: `ba28de7` (feat). 3 auto-fixed deviations (2 Rule-1 bugs in this plan's own Task 2 code: loose entry guard ran main() in the test, stale operatorKeyToAddress ref; 1 Rule-2: documented new .env secrets). `tsc --noEmit` clean; reconcile.test 9/9; full suite 81/81. Build-only — no live chain run (assertConfig fail-closes until Plan 06). Documented in `01-05-SUMMARY.md`.
- **Stopped at**: Plan 01-05 complete + committed; `01-05-SUMMARY.md` written + self-check PASSED. The runtime is built and type-checks; the Phase 1 acceptance-gate command is `cd agent && npx tsx scripts/reconcile.ts --assert` (run live in Plan 06). Plan 06 redeploys SourceRegistry (writes `addresses.json.sourceRegistry`) + runs `registerIdentity.ts` (the live mint → writes `addresses.json.agentId`) + sets the agent/.env secrets, at which point `assertConfig()` stops throwing and `npm run agent` / `npm run noise` / `npm run reconcile -- --assert` go live.
- **Key Phase 1 decisions locked** (see `01-CONTEXT.md` for all 42):
  - Deterministic momentum/breakout rule (short 5 / long 20 MA @ 30s poll, 3–5 min cooldown) + Claude per-signal thesis; single confident-momentum-trader persona.
  - All 3 locked pairs; fixed-fraction USDC sizing; ~20 signals/day soft cap.
  - 4 mock ERC20s (6/18 decimals) + 3 full-range FusionX V3 Sepolia pools @ 0.30%, ~5k each, mainnet-like prices; ambient-noise bot keeps MAs crossing.
  - **SourceRegistry REDEPLOY** in Phase 1: add `invalidateSignal`, `signalAt`, typed decoded event; re-verify; update `DEPLOYMENT.md` (Phase 5 cites Phase 1 address).
  - **ERC-8004 identity mint pulled up to Phase 1** (Phase 3 keeps only reputation accrual). Single operator EOA; `recordSignal`-then-swap real execution.
  - Reconciler CLI = Phase 1 acceptance gate (100% non-invalidated signals matched). Always-on VPS, booted at smoke-pass for a multi-day track record. Sepolia-only.
- **Next action**: Execute Plan 01-06 (go live — redeploy + verify the extended SourceRegistry → write `addresses.json.sourceRegistry`; publish AGENT_URI + run `registerIdentity.ts` (live ERC-8004 mint) → write `addresses.json.agentId`; set OPERATOR_PRIVATE_KEY/NOISE_BOT_PRIVATE_KEY/GITHUB_PAT/ANTHROPIC_API_KEY in agent/.env; first live signal; host always-on; run the `reconcile.ts --assert` acceptance gate; write RUN.md). At that point assertConfig() stops throwing and the Plan 05 runtime goes live. 4 days of buffer remaining to 2026-06-15.
