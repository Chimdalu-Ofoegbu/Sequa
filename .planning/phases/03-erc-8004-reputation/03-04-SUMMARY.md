---
phase: 03-erc-8004-reputation
plan: 04
subsystem: chain
tags: [erc-8004, reputation, viem, keccak256, encodeAbiParameters, giveFeedback, getSummary, mantle-sepolia]

# Dependency graph
requires:
  - phase: 03-01
    provides: "reputation.test.ts RED spec (the independent feedbackHash recompute over the pinned fixture, the D-89 verifier discipline)"
  - phase: 03-02
    provides: "reputationRegistryAbi (giveFeedback/getSummary/NewFeedback) + followRegistryAbi (followersOf) + identityRegistryAbi (ownerOf); the follower signing triple (makeFollowerWalletClient/followerAccount/requireFollowerKey); requireReputationRegistry/requireFollowRegistry W2 guards; reputationRegistry 0x8004B663 in addresses.json"
  - phase: 03-03
    provides: "realizedPnlBps (the signed int128 value source) + positionKey/feedbackGuard (the idempotency gate the 03-06 runbook calls around giveFeedback)"
  - phase: 01-04
    provides: "waitForReceipt (the ONE bounded receipt helper) in recordSignal.ts"
provides:
  - "feedbackHash (D-88) — the reproducible keccak256(encodeAbiParameters(FEEDBACK_HASH_SCHEMA, ...)) commitment, byte-matching any verifier's independent recompute"
  - "FEEDBACK_HASH_SCHEMA + VALUE_DECIMALS — the canonical 6-field schema + the pinned valueDecimals=4, in ONE place (the D-89 verifier imports them)"
  - "giveFeedback (D-71/D-90/D-91) — the follower-signed write, self-feedback-guarded, tag/decimal-pinned, bounded by waitForReceipt"
  - "assertFollowerNotSelf — the off-chain ownerOf(147) self-feedback guard (Pitfall 1/T-03-11)"
  - "getReputationSummary (D-82/D-84/D-85/D-90) — the REQ-07/REQ-08 read-path helper returning DISTINCT {count, summaryValue, decimals, followerCount}, empty-followers-guarded"
affects: ["03-05", "03-06", "04-frontend-wireup"]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "ONE feedbackHash definition (schema + builder) imported by both the writer and the D-89 verifier — the D-40 'same code, not reimplemented' discipline"
    - "DISTINCT-value read-helper: getReputationSummary returns the four values un-combined, the caller renders the hierarchy / sorts on summaryValue (D-84/D-85)"
    - "off-chain self-feedback guard (assertFollowerNotSelf reads ownerOf BEFORE send) backing the on-chain isAuthorizedOrOwner revert"

key-files:
  created:
    - "agent/src/chain/reputation.ts"
  modified: []

key-decisions:
  - "FEEDBACK_HASH_SCHEMA field order/types are byte-identical to reputation.test.ts's independent recompute (the impl must match a verifier's recompute, not a baked constant) — the schema lives in ONE place so the D-89 verifier (03-06) imports it."
  - "getReputationSummary returns decimals=VALUE_DECIMALS (4) on the empty-followers path (an honest fixed-point scale, not 0) — slightly stricter than the research example's `decimals: 0`, following the PLAN's action verbatim."
  - "IDENTITY_REGISTRY (0x8004A818, DEC-004) is the ONE address read as a constant (via getAddress), mirroring registerIdentity.ts — the documented W2 exception; ReputationRegistry/FollowRegistry are read via the require* helpers."

patterns-established:
  - "Self-feedback fail-fast: assertFollowerNotSelf throws off-chain for the owner case so giveFeedback never burns gas on a guaranteed 'Self-feedback not allowed' revert."
  - "±1000% pnlBps sanity band in giveFeedback (V5) far inside the on-chain ±1e38 bound — catches a Pitfall-6 decimals-off bug before it lands on-chain."

requirements-completed: [REQ-04, REQ-07, REQ-08]

# Metrics
duration: ~9min
completed: 2026-06-14
---

# Phase 3 Plan 04: chain/reputation.ts Summary

**The one new signing path of Phase 3 — a reproducible `feedbackHash` (keccak256 over a fixed 6-field schema, byte-matching the verifier's independent recompute), the follower-signed `giveFeedback` write (self-feedback-guarded, `tag1='copy-trade'`/`tag2='settled'`/`valueDecimals=4`, bounded by `waitForReceipt`), and the `getReputationSummary` read-helper returning DISTINCT values with the headline `summaryValue` as the D-85 leaderboard sort key.**

## Performance

- **Duration:** ~9 min
- **Started:** 2026-06-14T06:37:42Z (prior plan baseline `7f132af`)
- **Completed:** 2026-06-14T06:45:00Z
- **Tasks:** 2
- **Files modified:** 1 created (`agent/src/chain/reputation.ts`, 294 lines)

## Accomplishments
- `feedbackHash(p)` turns the 4 RED cases in `reputation.test.ts` GREEN — including the load-bearing assertion that the impl's hash EQUALS an independent `keccak256(encodeAbiParameters(SCHEMA, ...))` recompute over the pinned fixture (the D-89 verifier discipline, T-03-02), reproducibility, collision-resistance, and the signed-int256 sign-flip.
- `getReputationSummary(pub, addrs, 147n)` reads `getSummary(147, followersOf(147), 'copy-trade', 'settled')` and returns `{count, summaryValue, decimals, followerCount}` DISTINCT (D-84); guards the empty-followers case by returning zeros WITHOUT calling (an empty `clientAddresses[]` reverts "clientAddresses required", Pitfall 2).
- `giveFeedback(args)` signs the write with the FOLLOWER account (`msg.sender == follower`, D-71), pins the tag/decimal/endpoint constants (D-90/D-91), clamps the pnlBps to a ±1000% sanity band (V5/Pitfall 6), and waits on the receipt via the ONE bounded `waitForReceipt` helper (T-03-14).
- `assertFollowerNotSelf` reads `ownerOf(147)` via the canonical IdentityRegistry and throws BEFORE send if the signer is the owner (Pitfall 1/T-03-11) — the off-chain backstop to the on-chain `isAuthorizedOrOwner` revert.
- Full suite **166 passed / 3 failed** (was 162/7 = **+4 newly GREEN**, ZERO regression in the prior 162); the 3 remaining RED are EXACTLY the `reconcile.test.ts` `report.realized` bucket (03-05). `tsc --noEmit` exit 0.

## Task Commits

Each task was committed atomically:

1. **Task 1: feedbackHash builder + getReputationSummary read-helper** - `88244e6` (feat) — TDD GREEN against the 03-01 RED spec (`1a10900`, the `test(...)` commit per the wave discipline)
2. **Task 2: follower-signed giveFeedback write + self-feedback guard** - `f860d51` (feat)

**Plan metadata:** _(this SUMMARY's docs commit)_

_Note: this `type: tdd` Task 1's RED `test(...)` commit lives in the 03-01 Wave-0 scaffold (`1a10900 test(03-01): reputation + reconcile D-80`); the RED→GREEN sequence is intact in the log (same discipline as 03-03)._

## Files Created/Modified
- `agent/src/chain/reputation.ts` (created, 294 lines) — exports `feedbackHash`, `FEEDBACK_HASH_SCHEMA`, `VALUE_DECIMALS`, `FeedbackHashInput`, `getReputationSummary`, `ReputationSummary`, `giveFeedback`, `GiveFeedbackArgs`, `assertFollowerNotSelf`, `FEEDBACK_TAG1`, `FEEDBACK_TAG2`, `FEEDBACK_ENDPOINT`. Composes the 03-02 ABIs + the `require*` address guards + the `waitForReceipt` helper; no raw address literal except the canonical immutable IdentityRegistry constant (DEC-004, the documented W2 exception).

## Decisions Made
- **Schema in ONE place, no baked constant:** `FEEDBACK_HASH_SCHEMA` field order/types are verbatim from 03-RESEARCH Pattern 2 and byte-identical to the test's inline recompute. The test asserts `feedbackHash(FIXTURE) === expectedHash(FIXTURE)` (an independent viem recompute), proving the impl uses the SAME canonical encoding a judge would (T-03-02), not merely that it equals itself. The D-89 verifier (03-06) imports THIS definition.
- **Empty-followers `decimals: VALUE_DECIMALS`:** on the empty-followers path the helper returns `decimals: 4` (an honest fixed-point scale) rather than the research example's `decimals: 0` — following the PLAN's `<action>` verbatim (Task 1 specifies `{ count: 0n, summaryValue: 0n, decimals: 4, followerCount: 0 }`). No behavioral impact (the value is 0n either way); it keeps the decimals field meaningful for a UI that reads it before any follower exists.
- **IDENTITY_REGISTRY as a constant:** the one 0x40-hex literal in the file is the canonical, immutable ERC-8004 IdentityRegistry (`0x8004A818…`, DEC-004), read via `getAddress` and used only for the `ownerOf` self-feedback read — the PLAN's explicit, documented W2 exception (mirroring `registerIdentity.ts`). ReputationRegistry + FollowRegistry are read via `requireReputationRegistry`/`requireFollowRegistry`.

## Deviations from Plan

None - plan executed exactly as written. Both tasks' acceptance criteria, verification commands, and grep gates passed on the first implementation pass; zero auto-fixes were required.

## Issues Encountered
None. (One tooling note, not an issue: the Bash tool routes to bash, not PowerShell, so the PLAN's `Select-String` verification greps were run via the Grep tool instead — equivalent output, all AC patterns matched.)

## Known Stubs
None. `giveFeedback` and `getReputationSummary` are fully wired to the live ABIs + address helpers; they are exercised live in 03-06 (the read-helper) / the accrual runbook (the write). No empty/placeholder data sources; no UI stubs (this is a chain-layer module).

## Threat Flags
None. The file introduces no new network endpoint, auth path, or schema beyond the 03-04-PLAN `<threat_model>` register (T-03-11..T-03-15), all of which are mitigated in this implementation:
- **T-03-11 (self-feedback):** `assertFollowerNotSelf` reads `ownerOf(147)` and throws BEFORE send; `giveFeedback` only accepts a follower `Account`.
- **T-03-12 (forged backing):** `feedbackHash` binds `(follower, 147, signalId, pnlBps, buyTx, sellTx)` reproducibly via `encodeAbiParameters`; the D-89 verifier imports the SAME schema.
- **T-03-13 (empty array / mean-as-sum):** `getReputationSummary` guards `followers.length === 0` (returns zeros without calling); the type/comment label `summaryValue` as the MEAN + the D-85 sort key.
- **T-03-14 (stuck tx DoS):** `giveFeedback` is bounded by `waitForReceipt` — a stuck tx rejects rather than hangs.
- **T-03-15 (decimals-off / out-of-band):** `feedbackHash` validates 32-byte tx hashes; `giveFeedback` clamps pnlBps to the ±1000% band (V5).

## TDD Gate Compliance
This plan's Task 1 is `tdd="true"`. Per the codebase's cross-plan wave discipline, the RED `test(...)` gate lives in the Wave-0 scaffold plan (03-01 `1a10900`); the GREEN `feat(...)` gate is this plan's `88244e6`. The RED→GREEN sequence is intact in `git log` (RED `1a10900` precedes GREEN `88244e6`). No REFACTOR commit was needed (the implementation was clean on the first pass). No gate-compliance warning required.

## Next Phase Readiness
- **03-05 (reconciler realized-records):** unblocked — `realizedPnlBps` (03-03) + `feedbackHash` (this plan) are the inputs the extended `classifyFollowerSwaps` populates into `report.realized`. The 3 remaining RED `reconcile.test.ts` cases (`report.realized`) are 03-05's target.
- **03-06 (live accrual loop + D-89 verify):** unblocked — `giveFeedback` (check feedbackGuard → send → markFedBack after receipt) + `getReputationSummary` + the `FEEDBACK_HASH_SCHEMA`/`feedbackHash` the verifier recomputes are all in place. The live write needs the gitignored `FOLLOWER_n_PRIVATE_KEY` env (already wired in `clients.ts`) + funded follower EOAs.
- **04 (frontend wire-up):** `getReputationSummary` is the REQ-07/REQ-08 read-path deliverable the leaderboard sorts on (`summaryValue` PRIMARY, D-85) and the card renders (showing N = `followerCount`, D-86).

## Self-Check: PASSED

- FOUND: `agent/src/chain/reputation.ts` (294 lines)
- FOUND: `.planning/phases/03-erc-8004-reputation/03-04-SUMMARY.md`
- FOUND: commit `88244e6` (Task 1 — feat feedbackHash + getReputationSummary)
- FOUND: commit `f860d51` (Task 2 — feat giveFeedback + assertFollowerNotSelf)

---
*Phase: 03-erc-8004-reputation*
*Completed: 2026-06-14*
