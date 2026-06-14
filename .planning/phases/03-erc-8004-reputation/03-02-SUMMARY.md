---
phase: 03-erc-8004-reputation
plan: 02
subsystem: chain
tags: [erc-8004, reputation, viem, abi, follower-signing, addresses, adr]

# Dependency graph
requires:
  - phase: 01-source-and-signals
    provides: "the chain layer (abis.ts/clients.ts/addresses.json), the operator + W2 single-source-of-truth patterns"
  - phase: 02-mirror-execution
    provides: "the RELAYER signing triple (the verbatim analog mirrored here), followRegistryAbi (followersOf), sequaExecutor/relayer/followRegistry in addresses.json"
provides:
  - "reputationRegistryAbi (giveFeedback 0x3c036a7e + getSummary 0x81bbba58 + NewFeedback event) in abis.ts"
  - "the FOLLOWER signing triple requireFollowerKey(n)/followerAccount(n)/makeFollowerWalletClient(n) in clients.ts — msg.sender == follower (D-71/D-74)"
  - "reputationRegistry 0x8004B663… in addresses.json (canonical immutable proxy, DEC-004) + requireReputationRegistry guard (W2)"
  - "03-ADR-clientAddresses.md — the clientAddresses[] allowlist = followersOf(147) (closes ROADMAP Phase-3 success-criterion #3)"
affects: ["03-03 feedback.ts/feedbackGuard.ts", "03-04 reputation.ts (feedbackHash + follower-signed giveFeedback + getReputationSummary)", "03-05 classifyFollowerSwaps realized records", "03-06 giveFeedback runbook + D-89 verify", "Phase 4 leaderboard + agent card read path"]

# Tech tracking
tech-stack:
  added: []  # no new libraries — pure composition of the existing viem chain layer
  patterns:
    - "Follower signing triple (parameterized by index n): mirrors the relayer triple but reads FOLLOWER_n_PRIVATE_KEY with nonceManager; lazy (module import reads no secret)"
    - "ABI trimmed to exactly the Phase-3 reputation-accrual surface (giveFeedback/getSummary/NewFeedback), wired straight from the live-verified selectors"

key-files:
  created:
    - ".planning/phases/03-erc-8004-reputation/03-ADR-clientAddresses.md"
  modified:
    - "agent/src/chain/abis.ts"
    - "agent/src/chain/clients.ts"
    - "addresses.json"

key-decisions:
  - "clientAddresses[] allowlist = FollowRegistry.followersOf(147), NEVER [] (empty REVERTS 'clientAddresses required', VERIFIED live) — UI-curated subset / client-side weighting (ROADMAP options a/b) rejected to keep the headline reproducible (D-83)"
  - "Follower triple parameterized by index n (FOLLOWER_n_PRIVATE_KEY) to support multi-follower provenance (D-74), agreeing with setupFollowers.ts discoverFollowers mapping"
  - "reputationRegistry lives ONCE in addresses.json (W2) — requireReputationRegistry throws if unset; no 0x40-hex literal in any chain module (grep gate: 0 in clients.ts)"
  - "Event is NewFeedback (NOT FeedbackGiven); clientAddress (indexed) == msg.sender == follower — the D-71 trust attribution, decodable from the log"

patterns-established:
  - "Pattern: per-follower wallet construction by index n — requireFollowerKey/followerAccount/makeFollowerWalletClient, the single new signing context Phase 3 introduces (distinct from relayer, D-53)"
  - "Pattern: the registry address resolves at runtime via requireReputationRegistry(loadAddresses()) — the read-helper/runbook never embeds a literal (W2)"

requirements-completed: [REQ-04]  # partial — Phase-3 chain foundation for REQ-04; the live accrual loop completes in 03-03..03-06

# Metrics
duration: ~6min
completed: 2026-06-14
---

# Phase 3 Plan 02: ERC-8004 Reputation Chain Foundation Summary

**Wired the live-verified ReputationRegistry ABI (giveFeedback/getSummary/NewFeedback), the follower signing triple (msg.sender == follower), the canonical registry address into addresses.json (W2), and the clientAddresses[] allowlist ADR (= followersOf(147)) — the one new signer context + one new contract surface every downstream Phase-3 plan composes against.**

## Performance

- **Duration:** ~6 min
- **Started:** 2026-06-14T05:16:49Z
- **Completed:** 2026-06-14T05:22:43Z
- **Tasks:** 2/2 complete
- **Files modified:** 3 modified + 1 created

## Accomplishments
- `reputationRegistryAbi` added to `abis.ts` — `giveFeedback` (8 inputs, ending in `feedbackHash` bytes32, selector 0x3c036a7e), `getSummary` (outputs `count`/`summaryValue`/`summaryValueDecimals`, selector 0x81bbba58), and the `NewFeedback` event (NOT FeedbackGiven; `clientAddress` indexed == follower). Byte-checked against the vendored `src/interfaces/IReputationRegistry.sol`.
- The FOLLOWER signing triple `requireFollowerKey(n)` / `followerAccount(n)` / `makeFollowerWalletClient(n)` added to `clients.ts`, mirroring the relayer triple verbatim but reading `FOLLOWER_${n}_PRIVATE_KEY` with viem `nonceManager`. Module import reads no secret (lazy).
- `reputationRegistry: 0x8004B663…` + a note added to `addresses.json` (canonical immutable proxy, DEC-004); `RuntimeAddresses.reputationRegistry?` + the `loadAddresses` parse + the `requireReputationRegistry` W2 guard added to `clients.ts`.
- `03-ADR-clientAddresses.md` written — the allowlist decision (`followersOf(147)`, never `[]`) closing ROADMAP Phase-3 success-criterion #3.

## Task Commits

Each task was committed atomically:

1. **Task 1: reputationRegistryAbi + reputationRegistry address** — `0ff13c3` (feat)
2. **Task 2: follower signing triple + requireReputationRegistry + allowlist ADR** — `6281f06` (feat)

**Plan metadata:** (this SUMMARY + STATE/ROADMAP) — see final docs commit.

## Files Created/Modified
- `agent/src/chain/abis.ts` — added `reputationRegistryAbi` (giveFeedback + getSummary + NewFeedback), trimmed to the DEC-005 reputation-accrual surface, doc-commented with the canonical proxy + the D-71 trust attribution.
- `agent/src/chain/clients.ts` — added the FOLLOWER signing triple, the `reputationRegistry?` field, its `loadAddresses` parse, and the `requireReputationRegistry` guard.
- `addresses.json` — added `reputationRegistry` (canonical 0x8004B663…) + `reputationRegistryNote`; 2-space indent + trailing newline preserved, no existing field reordered or dropped.
- `.planning/phases/03-erc-8004-reputation/03-ADR-clientAddresses.md` — the clientAddresses[] allowlist ADR (Decision/Rationale/Rejected-Alternatives/Consequences; 61 lines).

## Verification

- `cd agent && npx tsc --noEmit` → **EXIT 0**; the only errors are the 3 expected 03-01 RED scaffolds (`./reputation`, `./feedback`, `./feedbackGuard` module-not-found — those modules land in 03-03/03-04). Identical to the pre-execution baseline — **no NEW errors introduced**.
- `npx vitest run` → **151 passed / 18 failed (169 total)** — the 18 failures are exactly the 03-01 RED scaffolds; the 151 prior tests stay green (zero regression).
- `addresses.json` parses as valid JSON and carries the canonical `0x8004B663056A597Dffe9eCcC1965A193B7388713`.
- W2 grep gate: **0** raw `0x{40-hex}` literals in `clients.ts` — the registry address lives only in `addresses.json`, read at runtime.
- ABI shape: `giveFeedback` has 8 inputs ending in `{ name: 'feedbackHash', type: 'bytes32' }`; `getSummary` outputs include `summaryValueDecimals`; event member is `NewFeedback` (no `name: 'FeedbackGiven'` present).
- ADR: contains `followersOf` AND `clientAddresses required` AND Decision/Rationale/Consequences structure; cites DEC-004.

## Deviations from Plan

None — plan executed exactly as written. No Rule 1-4 deviations. The plan's interfaces were wired verbatim from the live-verified research; the follower triple and `requireReputationRegistry` mirror their relayer/followRegistry analogs structure-for-structure.

_Note on the `addresses.json` placement: the plan said "add after `relayer`". `relayer` is the LAST field in the file, so `reputationRegistry` + its note were appended after it (the trailing `}` moved down). No existing field reordered or dropped._

## Notes for Downstream Plans

- **03-04** imports `reputationRegistryAbi` + `requireReputationRegistry` for the `getReputationSummary` read-helper (pass `[...followersOf(147)]`, never `[]` — guard the empty-followers case → return zeros without calling, per the ADR) and the follower-signed `giveFeedback` write (`makeFollowerWalletClient(n)` + `followerAccount(n)`).
- **03-06** runbook: before sending, assert `followerAccount(n).address` ∈ `followersOf(147)` AND ≠ `ownerOf(147)` (Pitfall 1 — the operator/relayer/owner key reverts "Self-feedback not allowed").
- `valueDecimals=4` is pinned by research (bps and 1e-4 fixed-point coincide); the `getSummary` headline is the MEAN (sum/count), labeled "average realized return across N round-trips".

## Known Stubs

None. This plan adds ABI/typing/address/guard surface consumed by later plans; the not-yet-written `./reputation`/`./feedback`/`./feedbackGuard` modules (the 18 RED scaffolds) are 03-03/03-04 targets, NOT stubs introduced here — no hardcoded empty values flow to any UI.

## Threat Flags

None — no new network endpoint, auth path, file-access pattern, or trust-boundary schema beyond the plan's `<threat_model>` (T-03-04..T-03-07 are addressed by this foundation: follower-only signing, W2 single-source registry address, the allowlist ADR documenting the empty-array revert).

## Self-Check: PASSED

- Files: all 5 FOUND (`abis.ts`, `clients.ts`, `addresses.json`, `03-ADR-clientAddresses.md`, `03-02-SUMMARY.md`).
- Commits: both FOUND (`0ff13c3` Task 1, `6281f06` Task 2).
