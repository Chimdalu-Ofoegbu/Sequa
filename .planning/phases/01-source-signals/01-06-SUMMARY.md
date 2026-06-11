---
phase: 01-source-signals
plan: 06
subsystem: infra
tags: [mantle-sepolia, erc-8004, uniswap-v3, deployment, reconciler, healthz, live-agent, docker]

# Dependency graph
requires:
  - phase: 01-source-signals (01-02)
    provides: "extended SourceRegistry contract (invalidateSignal, signalAt, typed SignalDecoded) + DeploySourceRegistryV1 script + VerifyPhase1.sh"
  - phase: 01-source-signals (01-04)
    provides: "registerIdentity.ts (live ERC-8004 mint + registerSource), recordSignalThenSwap, the UniV3 venue + mock tokens + pools"
  - phase: 01-source-signals (01-05)
    provides: "agent poll loop (index.ts), reconcile.ts --assert (D-40 gate), noiseBot.ts, /healthz, thesisStore via GitHub Contents API"
provides:
  - "Live, verified Phase 1 SourceRegistry at 0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090 (the address Phase 5 cites — D-31)"
  - "Minted ERC-8004 identity agentId=147 (ownerOf==operator), wired into registerSource + the runtime"
  - "First live recordSignal(147)→exactInputSingle swap end-to-end on the seeded venue (REQ-06)"
  - "D-40 acceptance gate PASSED: reconcile.ts --assert → {matched:2, invalidated:0, orphan:0, orderingViolations:0}, exit 0"
  - "RUN.md (reproducibility + <3-min local failover, D-39/D-42), agent/Dockerfile (D-35), DEPLOYMENT.md Phase 1 section"
affects: [02-mirror-execution (consumes SignalRecorded from this registry), 04-frontend (agent card reads agentId 147 + the same classifier), 05-demo (cites THIS registry address + the live track record)]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "Single-process orphan-resilient runtime: node --import tsx src/index.ts (a bare npx-tsx wrapper orphaned children across restarts; --import keeps one process so nonces serialize cleanly)"
    - "All on-chain addresses (registry, venue, tokens, pools, agentId) read from addresses.json — never hard-coded, never the dead FusionX constants (D-43)"
    - "Off-chain thesis publishing via the GitHub Contents API (not a git push of the Sequa repo HEAD) — theses/ is gitignored and never enters the Sequa repo history"

key-files:
  created:
    - RUN.md
    - agent/Dockerfile
    - .planning/phases/01-source-signals/01-06-SUMMARY.md
  modified:
    - .planning/phases/00-lock/DEPLOYMENT.md
    - addresses.json
    - agentURI.json
    - deployments/sepolia.json

key-decisions:
  - "Phase 5 cites the Phase 1 SourceRegistry 0x9D23…F090 (extended ABI), NOT the superseded Phase 0 skeleton 0x97a724ca… (D-31)"
  - "agentId captured from the mint event = 147 (NOT 1 — Pitfall 6); ownerOf(147)==operator asserted before registerSource"
  - "Run the agent with node --import tsx (single process) to avoid orphaned tsx children accumulating across restarts"
  - "mETH/WETH pools seeded at ~25k USDC depth (not D-19's literal 5k) so a $3200 asset has mainnet-like single-token spot"
  - "Mock-token Mantlescan 'Similar Match' + cosmetic Constructor warning reviewed + ACCEPTED — all 4 are source-verified; no redeploy"

patterns-established:
  - "Runtime entry: node --import tsx src/index.ts | scripts/noiseBot.ts | scripts/reconcile.ts --assert — npm scripts work too; all call assertConfig() fail-closed first"
  - "D-40 gate is the phase proof: reconcile.ts --assert exits 0 iff orphan==0 over the full live signal history"

requirements-completed: [REQ-01, REQ-06]

# Metrics
duration: live-execution (docs wrap-up)
completed: 2026-06-11
---

# Phase 1 Plan 06: Take the source agent live + close the D-40 acceptance gate Summary

**The Phase 1 source agent is LIVE on Mantle Sepolia: the extended SourceRegistry redeployed + verified at `0x9D23…F090` (the address Phase 5 cites), the ERC-8004 identity minted live as `agentId 147` (ownerOf==operator), the first real `recordSignal(147)→exactInputSingle` BUY of WMNT/USDC landed end-to-end on the seeded venue with a real Claude thesis, and `reconcile.ts --assert` closed the D-40 acceptance gate at `{matched:2, invalidated:0, orphan:0}` (exit 0).**

## Performance

- **Duration:** live on-chain execution (this document is the docs wrap-up; the live mint/redeploy/first-signal + gate were completed interactively)
- **Completed:** 2026-06-11
- **Tasks:** 4 (1 auto + 3 blocking checkpoints — all cleared live)
- **Files:** 4 wrap-up docs (RUN.md, agent/Dockerfile, this SUMMARY, DEPLOYMENT.md update); manifest/addresses/agentURI updated during live execution

## Accomplishments

- **Extended SourceRegistry redeployed + verified** at `0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` (deployTx `0x89425595…ecfa6a`, block 39799266). This **supersedes** the Phase 0 skeleton `0x97a724ca…` and is the single address Phase 5 cites (D-31). The `signalAt`/`invalidateSignal`/typed `SignalDecoded` ABI is live.
- **ERC-8004 identity minted live** on the canonical IdentityRegistry `0x8004A818…BD9e` (DEC-004): `agentId = 147` captured from the mint event (**not 1** — Pitfall 6), `ownerOf(147) == operator 0xd813506F…5304`, `tokenURI(147)` resolves to the published AGENT_URI. Mint tx `0x850a9440…532f98`; `registerSource(147)` tx `0xa613ee96…451726`.
- **First live `recordSignal → swap` (REQ-06):** signal #1 = **BUY WMNT/USDC**, spent 3,000 mUSDC (`buyFraction 0.30`) → ~2,869 mWMNT after the noise bot pumped WMNT and triggered the 5/20 momentum crossover. recordSignal tx `0xb9af78c1…dace4`; swap `exactInputSingle` tx `0xa33b92bb…f3070f06`.
- **Real Claude narration** (`claude-haiku-4-5`, `fallbackRate 0`): _"The short average just punched above the long on WMNT/USDC, so I'm stepping in with the trend — this is the confirmation I was waiting for."_ Published to `https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/theses/147/1.json`.
- **D-40 acceptance gate PASSED:** `cd agent && node --import tsx scripts/reconcile.ts --assert` → `{matched: 2, invalidated: 0, orphan: 0, orderingViolations: 0}`, **exit 0**.
- **Reproducibility shipped:** RUN.md (strategy, commands, env names, `/healthz`, the D-40 gate, and the <3-min local failover), agent/Dockerfile (Node 20, `/healthz` :8080, env-at-runtime), and the DEPLOYMENT.md Phase 1 section.

## The Phase 1 SourceRegistry (the address Phase 5 cites)

`0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` — extended ABI, source-verified, deployTx `0x89425595559bb003db543f7c9b0cac2f00c67bfc91d1c66a8de40b1c14ecfa6a`, block 39799266. Supersedes the Phase 0 skeleton `0x97a724ca8d70aee206b8d56925a735511d3cd5c8` (D-31). The `FollowRegistry` (`0x8d5593076161321af5433742f7514172f2786aec`) is unchanged.

## Live venue + tokens + pools

- **UniV3 fork (D-43 — FusionX V3 is not on chain 5003):** factory `0xee00d96A…eca93`, swapRouter `0x3b8eA15B…b7c1E0`, quoterV2 `0x9CaC7a2a…87e87cf`, nonfungiblePositionManager `0xd825FA1f…5071b2`.
- **Mocks (source-verified):** mUSDC `0xAa606f12…C680E` (6dec), mWMNT `0x55dAF03C…F74da` (18), mMETH `0xEDD7219b…7Bd3B` (18), mWETH `0xc4a88aca…688C4` (18).
- **Pools (fee 3000):** WMNT/USDC `0xD622570D…D4DE`, mETH/USDC `0xC5732031…78481`, WETH/USDC `0xAaEeA6b4…81235C`.

## Runtime entry points

| Command | What it does |
|---|---|
| `cd agent && node --import tsx src/index.ts` (or `npm run agent`) | The 30s poll loop — the always-on runtime. |
| `cd agent && node --import tsx scripts/noiseBot.ts` (or `npm run noise`) | The ambient noise bot on a SEPARATE EOA (D-24). |
| `cd agent && node --import tsx scripts/reconcile.ts --assert` (or `npm run reconcile -- --assert`) | The D-40 acceptance gate (exit 0 iff orphan==0). |

`/healthz`: `GET http://<host>:8080/healthz` → `{lastTickAt, lastSignalAt, fallbackRate, paused}` (D-38). All entry points call `assertConfig()` fail-closed first.

## Task Commits

The live mint / redeploy / first-signal / gate work and the manifest/addresses/agentURI updates were committed during interactive execution (Tasks 1–4). This plan's docs wrap-up — RUN.md, agent/Dockerfile, the DEPLOYMENT.md Phase 1 section, and this SUMMARY — is in the final docs commit (see the completion report).

## Files Created/Modified

- `RUN.md` (new) — strategy, live addresses, env names, commands, `/healthz`, the D-40 gate, and the <3-min local-run failover (D-39/D-42).
- `agent/Dockerfile` (new) — Node 20 base, `npm ci/install`, `CMD node --import tsx src/index.ts`, `EXPOSE 8080`; documents env-at-runtime + build-from-repo-root (addresses.json in context) + noise bot as a separate command.
- `.planning/phases/00-lock/DEPLOYMENT.md` (modified) — added the Phase 1 live section: minted agentId 147, the UniV3 venue, the 4 mocks, the 3 pools, the first recordSignal→swap pair, and the D-40 gate result. FollowRegistry row untouched (D-31).
- `addresses.json`, `agentURI.json`, `deployments/sepolia.json` (updated during live execution) — the Phase 1 registry, agentId 147, venue, tokens, pools, persona.

## Decisions Made

- Phase 5 cites the Phase 1 registry `0x9D23…F090`, not the superseded Phase 0 skeleton (D-31).
- agentId is 147 (captured from the mint event, not 1 — Pitfall 6); `ownerOf(147)==operator` asserted before registerSource (T-1-13).
- Run with `node --import tsx` (single process) to avoid orphaned tsx children across restarts.
- mETH/WETH pools seeded at ~25k USDC depth (not D-19's literal 5k) for mainnet-like single-token spot on a $3200 asset.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] registerIdentity entry-guard used %20-encoded `import.meta.url` vs literal `argv[1]`**
- **Found during:** Task 2 (first live run of registerIdentity.ts — the entry scripts had never actually been executed; offline tests couldn't catch it)
- **Issue:** The entry guard compared a `%20`-encoded `import.meta.url` against the literal `process.argv[1]` — on a Windows path with a space (the repo lives under `Mantle - Turing`) they never matched, so the script's `main()` silently no-op'd and the mint never fired.
- **Fix:** Switched to the shared `isEntry()` helper (the correct `resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])` check from Plan 05).
- **Files modified:** agent/scripts/registerIdentity.ts
- **Committed in:** `42febe8`

**2. [Rule 1 - Bug] registerIdentity .env path used `new URL().pathname` (invalid Windows fs path)**
- **Found during:** Task 2
- **Issue:** Deriving the `.env` path from `new URL(...).pathname` yields a leading-slash, percent-encoded string that is not a valid Windows filesystem path, so dotenv couldn't find `.env`.
- **Fix:** Used `fileURLToPath()` to derive a real OS path.
- **Files modified:** agent/scripts/registerIdentity.ts
- **Committed in:** `42febe8`

**3. [Rule 1 - Bug] registerIdentity never loaded dotenv → AGENT_URI / OPERATOR_PRIVATE_KEY undefined**
- **Found during:** Task 2
- **Issue:** The mint script read `AGENT_URI`/`OPERATOR_PRIVATE_KEY` from `process.env` but never called `dotenv.config()`, so both were undefined and the mint couldn't sign or set the URI.
- **Fix:** Loaded dotenv at the top of the script (before reading env).
- **Files modified:** agent/scripts/registerIdentity.ts
- **Committed in:** `d689df7`

**4. [Rule 1 - Bug] noiseBot never loaded dotenv → NOISE_BOT_PRIVATE_KEY undefined, died at boot**
- **Found during:** Task 3 (first live noise-bot run)
- **Issue:** The noise bot read `NOISE_BOT_PRIVATE_KEY` but never loaded dotenv, so the key was undefined and the bot threw at boot.
- **Fix:** Loaded dotenv at the top of noiseBot.ts.
- **Files modified:** agent/scripts/noiseBot.ts
- **Committed in:** `6872193`

**5. [Rule 1 - Bug] thesisStore git-committed theses/ INTO the Sequa repo and pushed its HEAD to the sequa-agent remote**
- **Found during:** Task 3 (first live thesis publish)
- **Issue:** The thesis store ran `git add/commit` of `theses/` inside the Sequa repo and tried to push the Sequa repo HEAD to the `sequa-agent` remote — polluting Sequa history and failing the push (wrong repo HEAD).
- **Fix:** Rewrote thesisStore to publish each thesis JSON via the **GitHub Contents API** (PUT to the dedicated repo) and gitignored `theses/`, so theses never enter the Sequa repo history.
- **Files modified:** agent/src/store/thesisStore.ts (+ .gitignore)
- **Committed in:** `656e3b4`

### Accepted / operational deviations (no code fix)

- **Pool depth (D-19 deviation):** mETH/WETH pools seeded at ~25k USDC depth (not the literal 5k) so a $3200 asset has mainnet-like spot under real single-token trades.
- **Mock verification:** mWMNT/mMETH/mWETH show Mantlescan "Similar Match" + a cosmetic Constructor warning (identical MockERC20 bytecode to mUSDC). Reviewed + **accepted** — all 4 are source-verified and functionally correct; a redeploy would change every token+pool address for zero functional gain.
- **Operational:** multiple orphaned agent/noise processes accumulated from the npx-tsx wrapper orphaning across restarts; cleaned to exactly one of each via `node --import tsx` (single process). On-chain state was unaffected (nonce serialization → the 2 clean matched signals).

---

**Total deviations:** 5 runtime bugs auto-fixed (all Rule 1 — caught only because the entry scripts were executed live for the first time; offline tests could not reach them) + 3 accepted operational/seed deviations.
**Impact on plan:** All 5 fixes were necessary to make the live mint, noise bot, and thesis publish work; no scope creep. The accepted deviations are documented in addresses.json and do not affect correctness.

## Issues Encountered

The five runtime bugs above were the core issue: Plan 05 was build-only by design (`tsc`/`vitest` green, no live chain run), so the entry-point scripts (`registerIdentity.ts`, `noiseBot.ts`, `thesisStore.ts`'s push path) had never actually executed until this plan. Running them live surfaced the Windows-path entry guard, the missing dotenv loads, and the wrong-repo git push — each fixed and re-run until the mint, the first signal, the noise bot, and the thesis publish all succeeded.

## User Setup Required

**DEFERRED (the only remaining 01-06 work — handled interactively by the orchestrator):** always-on VPS hosting + an UptimeRobot monitor on `/healthz` (D-35 / D-38). The agent currently runs **locally** and is **already accruing the live track record**; the VPS will be its durable home before the Phase 5 demo. The `<3-min local-run failover` (RUN.md) means any machine with the operator key continues the same track record (same operator EOA / same SourceRegistry `0x9D23…F090` / same agentId 147) if a host dies — there is no per-host state.

## Next Phase Readiness

- **Phase 2 (mirror execution):** consumes `SignalRecorded` from the live SourceRegistry `0x9D23…F090`; agentId 147 is the source; the recordSignal→swap path is proven (REQ-06).
- **Phase 4 (frontend):** the agent card reads agentId 147 + reuses the reconciler's `classify()` behind the Verify badge; the published AGENT_URI + thesis JSON are resolvable.
- **Phase 5 (demo):** cites THIS registry address + the live, growing track record. The longer the agent runs, the stronger the demo.
- **Open item:** the deferred VPS + UptimeRobot hosting (above). No blockers — the agent is live locally and the gate is green.

---

## Self-Check: PASSED

All deliverable files verified present on disk:
- `RUN.md` (repo root) — FOUND
- `agent/Dockerfile` — FOUND
- `.planning/phases/00-lock/DEPLOYMENT.md` (updated: Phase 1 section added, FollowRegistry untouched) — FOUND
- `.planning/phases/01-source-signals/01-06-SUMMARY.md` (this file) — FOUND
- `addresses.json` (sourceRegistry `0x9D23…F090`, agentId 147, venue, tokens, pools) — FOUND
- `agentURI.json` (name/persona/strategy) — FOUND

No on-chain broadcast, no chain queries, no agent/noise restart performed by this docs task.

---
*Phase: 01-source-signals*
*Completed: 2026-06-11*
