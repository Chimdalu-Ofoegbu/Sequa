---
phase: 02-mirror-execution
plan: 06
subsystem: infra
tags: [foundry, forge-script, deploy, mantlescan, etherscan-v2, sequa-executor, address-write-back, non-custodial, sepolia]

# Dependency graph
requires:
  - phase: 02-mirror-execution
    provides: "Plan 02-03 SequaExecutor.sol GREEN (the contract this deploys — constructor(router) + setRelayer/setPerTokenCeiling/setMaxSlippageBps owner surface, recipient=follower non-custodial CEI, D-43/D-52/D-54/D-59); Plan 02-04 abis.sequaExecutorAbi + clients relayer triple + RuntimeAddresses.{sequaExecutor,relayer,followRegistry} + loadAddresses parsing + assertEngineConfig fail-close (W3); Plan 02-05 engine.ts daemon (boots once assertEngineConfig passes)"
  - phase: 01-source-signals
    provides: "script/DeployPhase1.s.sol + Phase1Deployer.sol (run() shape, named-constants discipline), script/VerifyPhase1.sh (Etherscan V2 chainid=5003, solc-version, --constructor-args, j() jq helper), agent/scripts/registerIdentity.ts persistAgentIdToAddresses (the writeFileSync JSON-merge write-back pattern), deployments/sepolia.json manifest shape, addresses.json single source of truth (W2)"
provides:
  - "script/DeploySequaExecutor.s.sol — Forge deploy: new SequaExecutor(ROUTER) (UniV3-fork pinned, never FusionX) + setRelayer(D-52) + 4×setPerTokenCeiling(D-59) + setMaxSlippageBps(D-54); named internal constants, no inline magic; simulate-first doc note"
  - "script/VerifySequaExecutor.sh — Mantle Explorer source verification at solc 0.8.28 / Etherscan V2 chainid=5003, --constructor-args via cast abi-encode, j() jq helper reads deployments/sepolia.json"
  - "script/persistSequaExecutor.ts — merge-write-back: sequaExecutor + relayer + followRegistry into addresses.json (2-space + trailing newline, keep the rest) + contracts.sequaExecutor block into deployments/sepolia.json"
  - "LIVE: SequaExecutor 0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a deployed + source-VERIFIED on Mantle Sepolia (chain 5003) — router-pinned, relayer allowlisted, per-token ceilings + maxSlippageBps set on-chain"
  - "addresses.json.sequaExecutor + addresses.json.relayer + deployments/sepolia.json contracts.sequaExecutor (verified=true) — the single source of truth the engine + reconciler + Phase-4 one-tap flow read"
affects: [02-07-reconcile-classifier, 04-frontend-wireup]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Composition-over-invention: the deploy/verify/write-back trio mirrors Phase-1's DeployPhase1.s.sol + VerifyPhase1.sh + persistAgentIdToAddresses verbatim — same run() shape, same Etherscan V2 verification, same merge-one-field-keep-the-rest JSON write-back"
    - "Owner-setup-at-deploy: the constructor pins the router immutably, then setRelayer + setPerTokenCeiling×4 + setMaxSlippageBps run in the SAME broadcast (6 owner txs after the 1 CREATE) so the trust controls are live the instant the contract exists — no unconfigured window"
    - "Named internal constants with D-xx comments (ROUTER, USDC_CEILING/WMNT/METH/WETH, MAX_SLIPPAGE_BPS) — no inline magic numbers, the Phase1Deployer discipline"
    - "Address write-back persists ONLY public addresses (executor + relayer EOA), never private keys (T-02-21) — keys stay in gitignored agent/.env"

key-files:
  created:
    - "script/DeploySequaExecutor.s.sol"
    - "script/VerifySequaExecutor.sh"
    - "script/persistSequaExecutor.ts"
  modified:
    - "addresses.json"
    - "deployments/sepolia.json"

key-decisions:
  - "Per-token ceilings sized demo-small above the largest expected demo mirror (02-RESEARCH Open Q2): USDC 500e6 (BUY side), WMNT 1e21, mETH 1e18, WETH 1e18 — all non-zero so the D-59 ceiling guard is armed, all comfortably above the demo mirror sizes"
  - "maxSlippageBps = 100 (1%, D-54/A6) — defense-in-depth only; the router's amountOutMinimum floor enforces slippage, the executor stores the bound but does not call QuoterV2"
  - "Router pinned to the live UniV3-fork 0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0 (addresses.json venue.swapRouter), NEVER the dead FusionX router (D-43/DEC-001) — confirmed by on-chain router() read + a grep -c FUSIONX == 0 gate on the deploy script"
  - "followRegistry 0x8d55…6aec (the live Phase-0 skeleton, D-55) reused VERBATIM — written into addresses.json alongside sequaExecutor/relayer so the engine reads all three from the single source of truth"

patterns-established:
  - "Build-then-go-live split honored: 02-04/02-05 type-checked + unit-greened the engine BUILD-ONLY behind assertEngineConfig's W3 fail-close; this plan supplies the missing live executor address + sets RELAYER_PRIVATE_KEY in agent/.env, so npm run engine now boots (assertEngineConfig stops throwing)"
  - "Verified-on-chain trust story (CON-anti-patterns): the executor is source-verified (green check) so the non-custodial recipient=follower / scoped-allowance / kill-switch code is publicly auditable, not asserted"

requirements-completed: [REQ-03]

# Metrics
duration: ~12 min
completed: 2026-06-12
---

# Phase 2 Plan 06: Deploy + verify SequaExecutor Summary

**One-liner:** Deployed + Mantlescan-source-VERIFIED `SequaExecutor` on Mantle Sepolia at `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a` — router pinned to the UniV3-fork, relayer allowlisted, per-token ceilings + maxSlippageBps set on-chain in the same broadcast, and the executor + relayer addresses written back to `addresses.json` / `deployments/sepolia.json` so the engine, reconciler, and Phase-4 one-tap flow read the live executor from the single source of truth.

## Performance

- **Duration:** ~12 min
- **Tasks:** 2 (1 auto scaffold + 1 blocking human-action live deploy)
- **Files modified:** 5 (3 created scripts + 2 write-back JSONs)

## Accomplishments

- **3 deploy scripts** (`DeploySequaExecutor.s.sol` / `VerifySequaExecutor.sh` / `persistSequaExecutor.ts`) — mirror the Phase-1 deploy/verify/write-back trio: router-pinned + owner-setup-at-deploy, Etherscan V2 solc-0.8.28 verification, merge-one-field JSON write-back.
- **LIVE deploy + source verification** — `SequaExecutor` at `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a` is deployed and shows a green source-verified check on Mantle Explorer (solc 0.8.28, Etherscan V2 chainid=5003).
- **Owner controls live in one broadcast** — 1 CREATE + 6 owner-setup txs (`setRelayer`, `setPerTokenCeiling`×4, `setMaxSlippageBps`) all succeeded, so the trust controls (D-52/D-54/D-59) were live the instant the contract existed.
- **Address write-back** — `addresses.json` now carries `sequaExecutor` + `relayer` + `followRegistry`; `deployments/sepolia.json` carries the `contracts.sequaExecutor` block with `verified: true` — the engine + reconciler + Phase-4 read these.
- **Engine unblocked** — `assertEngineConfig` (the W3 fail-close from 02-04) stops throwing now that a real executor address exists + `RELAYER_PRIVATE_KEY` is set in `agent/.env`; `npm run engine` boots and mirrors live.

## Live Deploy Details

| Field | Value |
|---|---|
| **SequaExecutor address** | `0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a` |
| **Chain** | Mantle Sepolia (5003) |
| **Deploy tx** | `0x71cd930814535932105b398a4654b8a50920619baed3aef68465fa7bf4523f8e` |
| **Compiler / verifier** | solc 0.8.28, Etherscan V2 (chainid=5003) |
| **Explorer (verified)** | https://sepolia.mantlescan.xyz/address/0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a#code |
| **Owner-setup txs** | setRelayer `0x164d607c…`; setPerTokenCeiling ×4 (`0x5848217e…`, `0x98957932…`, `0x3685368a…`, `0x14013842…`); setMaxSlippageBps `0x40b82507…` |
| **Relayer (allowlisted)** | `0x28071D753010D01E1E4F1b9b98585520fD316675` |
| **FollowRegistry (reused, D-55)** | `0x8d5593076161321af5433742f7514172f2786aec` |

### On-chain confirmation (read back live)

| Read | Value | Why it matters |
|---|---|---|
| `router()` | `0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0` | UniV3-fork pinned, NOT the dead FusionX router (D-43/DEC-001, T-02-19 mitigated) |
| `isRelayer(0x28071D75…)` | `true` | The engine's relayer EOA is allowlisted (D-52, T-02-20 mitigated) |
| `owner()` | `0x0C837aDA52E8Dd4b16Ae39D864FD5eEB82B80b21` | The Phase-1 deployer = owner (only it can run owner-setup) |
| `maxSlippageBps()` | `100` | 1% slippage bound set (D-54/A6) |
| `paused()` | `false` | Kill switch armed but not tripped — live |
| `perTokenCeiling(USDC)` | `500000000` (500e6) | BUY-side ceiling, non-zero → D-59 guard armed (T-02-20) |
| `perTokenCeiling(WMNT)` | `1e21` | Non-zero ceiling |
| `perTokenCeiling(mETH)` | `1e18` | Non-zero ceiling |
| `perTokenCeiling(WETH)` | `1e18` | Non-zero ceiling |

## Task Commits

1. **Task 1: Deploy + verify + write-back scripts** — `ca7eaa2` (feat) — committed by the prior agent (`script/DeploySequaExecutor.s.sol`, `script/VerifySequaExecutor.sh`, `script/persistSequaExecutor.ts`).
2. **Task 2: Live deploy + verify + write-back** — `b85a138` (feat) — the address write-back (`addresses.json` + `deployments/sepolia.json`, `verified=true`) after the orchestrator ran the blocking human-action live broadcast + Mantlescan verification. The broadcast artifacts live under the gitignored `broadcast/` dir.

**Plan metadata:** this commit (docs: complete plan summary + STATE/ROADMAP).

## Files Created/Modified

- `script/DeploySequaExecutor.s.sol` — Forge deploy: `new SequaExecutor(ROUTER)` + 6 owner-setup calls; named `internal constant`s (ROUTER, the 4 ceilings, MAX_SLIPPAGE_BPS) with D-xx comments; reads the relayer ADDRESS from env; simulate-first doc note.
- `script/VerifySequaExecutor.sh` — Mantle Explorer verification: `--compiler-version 0.8.28`, Etherscan V2 `chainid=5003`, `--constructor-args "$(cast abi-encode 'constructor(address)' "$ROUTER")"`, `MANTLESCAN_API_KEY` + the deployed address via the `j()` jq helper.
- `script/persistSequaExecutor.ts` — merge `sequaExecutor`/`relayer`/`followRegistry` into `addresses.json` (2-space + trailing newline, keep the rest) + add the `contracts.sequaExecutor` block to `deployments/sepolia.json`; takes the executor address + deploy tx as CLI args.
- `addresses.json` — gained `sequaExecutor` + `relayer` (`followRegistry` already present from 02-04).
- `deployments/sepolia.json` — gained the `contracts.sequaExecutor` block (address / deployTx / explorerUrl / verificationUrl / verified=true / note).

## REQ-03 mapping (Non-custodial execution)

REQ-03's **on-chain portion** is now fully LIVE + publicly verified:
- **Scoped per-token allowance** — the executor pulls exactly `amountIn` via `safeTransferFrom(follower→this)` then `forceApprove(router, amountIn)` (zero residual); the follower's `approve(executor, cap)` is the only authorization.
- **Whitelisted router** — `router()` constructor-pinned to the UniV3-fork (confirmed on-chain), never FusionX.
- **Per-token caps** — 4 non-zero `perTokenCeiling`s set (confirmed on-chain).
- **Slippage bound** — `maxSlippageBps()=100` (the router's `amountOutMinimum` floor enforces it).
- **Kill switch** — `paused()=false`, the owner can `kill()`/`unkill()`.
- **recipient = follower** — the non-custodial invariant (executor residual == 0), proven by the 02-03 suite + now auditable on the verified source.

The remaining REQ-03 surface — the UI `approve(executor, 0)` one-tap revocation + the "Sequa never holds your funds" disclosure — is **Phase 4** (REQUIREMENTS.md tracks REQ-03 as "on-chain complete, UI → Phase 4").

## Decisions Made

- Ceilings sized demo-small but non-zero (USDC 500e6 / WMNT 1e21 / mETH 1e18 / WETH 1e18) — resolves 02-RESEARCH Open Q2; arms the D-59 guard without throttling the demo mirror.
- `maxSlippageBps = 100` (1%) — D-54/A6 defense-in-depth; router floor does the actual enforcement.
- Reused the live FollowRegistry `0x8d55…6aec` VERBATIM (D-55) — written into addresses.json, no redeploy.

## Deviations from Plan

None — plan executed exactly as written. Task 1's scripts compiled/linted clean (forge build + `bash -n` + `tsc --noEmit`); Task 2's live deploy, verification, and write-back all succeeded on the first broadcast with no reverts. No auto-fixes (Rules 1–3), no architectural decisions (Rule 4).

## Authentication / Human-Action Gates

Task 2 was a `checkpoint:human-action` (blocking) by design — the live broadcast requires the gitignored deployer + relayer keys + the Mantlescan API key, which only the human/orchestrator can supply. This is normal flow, not a failure: the human generated/funded the throwaway relayer EOA (D-53), exported its ADDRESS for `setRelayer`, and the orchestrator ran the simulate → broadcast → verify → write-back sequence. All verified on-chain (table above).

## Threat Mitigations Confirmed Live

| Threat ID | Mitigation | Confirmed |
|---|---|---|
| T-02-19 (wrong/dead router) | router = UniV3-fork constructor arg; grep clean of FusionX | `router()` = `0x3b8e…c1E0` on-chain ✓ |
| T-02-20 (wrong relayer / unbounded ceilings) | setRelayer + demo-small ceilings at deploy | `isRelayer`=true, 4 ceilings non-zero ✓ |
| T-02-21 (key committed) | write-back persists only public ADDRESSES; keys in gitignored agent/.env | only `sequaExecutor`+`relayer` (public) written ✓ |
| T-02-22 (unverified contract) | VerifySequaExecutor.sh solc 0.8.28 / Etherscan V2 | Explorer green check ✓ |

## Known Stubs

None. The executor is live + verified; the scripts are wired against real addresses (no placeholder/empty data). The Phase-1 `deployments/sepolia.json` `testTransaction.executorPlaceholder` field is an unrelated, documented Phase-0/1 sentinel (it explicitly says "Real SequaExecutor lands in Phase 2") — now superseded by the live `contracts.sequaExecutor` entry; left untouched as a historical record.

## Next Phase Readiness

- **02-07 (reconcile classifier + live 2-follower mirror gate):** The executor is live + configured, so `npm run engine` boots (assertEngineConfig passes, `RELAYER_PRIVATE_KEY` set in agent/.env). 02-07 can now run the live 2-follower mirror acceptance gate: each follower `mirror`s + `approve`s the executor, the engine dispatches scaled executions, and the extended reconciler (`classifyFollowerSwaps`, reusing 02-04's `scaleBuyAmount`/`isForwardOnlyActive` + 02-05's `sellAmountOrSkip`) verifies the source-vs-follower side-by-side. The cursor file initializes to the SourceRegistry deploy-block floor (39799266) on first run.
- **Phase 4 (frontend):** the one-tap flow reads `addresses.json.sequaExecutor` for the `approve(executor, cap)` / `FollowRegistry.mirror()` calls + the `approve(executor, 0)` revocation; the verified Explorer URL backs the "verified on-chain" badge.

## Self-Check: PASSED

- Files verified on disk: `script/DeploySequaExecutor.s.sol`, `script/VerifySequaExecutor.sh`, `script/persistSequaExecutor.ts` (FOUND, committed in `ca7eaa2`); `addresses.json`, `deployments/sepolia.json` (FOUND, write-back committed in `b85a138`); `.planning/phases/02-mirror-execution/02-06-SUMMARY.md` (this file, FOUND).
- Commits verified in git log: `ca7eaa2` (Task 1 scripts), `b85a138` (Task 2 write-back) — both FOUND.
- Live on-chain: `SequaExecutor` 0x802ad7…Ca05a source-VERIFIED (Etherscan V2, solc 0.8.28); router/isRelayer/owner/maxSlippageBps/paused/ceilings all confirmed (table above).

---
*Phase: 02-mirror-execution*
*Completed: 2026-06-12*
