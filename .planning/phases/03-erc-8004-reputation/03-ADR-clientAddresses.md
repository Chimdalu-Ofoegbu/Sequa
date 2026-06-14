# ADR (Phase 3): The `clientAddresses[]` allowlist for `getSummary`

**Status:** Accepted
**Date:** 2026-06-14
**Plan:** 03-02
**Closes:** ROADMAP Phase-3 success-criterion #3 (resolve the `clientAddresses[]` allowlist strategy left open by DEC-004)
**Supersedes/refines:** DEC-004 design-gotcha "No global trust score — `getSummary()` requires a `clientAddresses[]` allowlist. The UI either curates which followers count or computes its own weighting client-side — pick in Phase 3 planning." This ADR makes that pick.

## Context

The canonical Mantle Sepolia ERC-8004 `ReputationRegistry` (`0x8004B663056A597Dffe9eCcC1965A193B7388713`, DEC-004 — immutable proxy) exposes the headline reputation read:

```solidity
function getSummary(uint256 agentId, address[] calldata clientAddresses, string tag1, string tag2)
  external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals);
```

`clientAddresses[]` is a **required allowlist** — `getSummary` aggregates feedback ONLY from the addresses passed in. There is no "all feedback" mode. Two behaviors were **VERIFIED live** on Mantle Sepolia (chain 5003) this session (eth_call against the live contract, cross-checked against the curated `ReputationRegistryUpgradeable.sol` reference source, lines 195-249):

- `getSummary(147, [], "copy-trade", "settled")` → **REVERTS `"clientAddresses required"`**. An **empty array does NOT mean "all"** — it reverts. This is a Sybil-resistance design: the caller MUST name whose feedback counts.
- `getSummary(147, [0x28071D75…], "copy-trade", "settled")` → `(0, 0, 0)` — succeeds with an explicit non-empty array (no feedback yet).
- The returned `summaryValue` is the **MEAN** (sum / count, WAD-normalized to the modal `valueDecimals`), not a running total — orthogonal to the allowlist question but recorded here so the read-helper copy says "average".

## Decision

Pass **`FollowRegistry.followersOf(147)`** as the `clientAddresses[]` argument to `getSummary`. The single Phase-3 read-helper (`getReputationSummary`) resolves the allowlist at read time:

```typescript
const followers = await pub.readContract({ ...followRegistryAbi, functionName: 'followersOf', args: [147n] });
// getSummary(147, [...followers], "copy-trade", "settled")
```

The allowlist is therefore **exactly the set of real, distinct follower addresses behind the reputation aggregate** — never `[]`, never a hand-picked subset.

## Rationale

- **`[]` reverts (`"clientAddresses required"`) — VERIFIED.** Passing the empty array is simply not an option; the contract refuses it. The read MUST name an explicit address set.
- **`followersOf(147)` is the *honest* set.** These are precisely the addresses that signed `giveFeedback` as `msg.sender == follower` (D-71) — distinct demo-follower keys, multi-follower provenance (D-74). The aggregate reads as "the average realized return across the N real followers who copied this source", which is what the credential claims (D-82/D-86 "show N").
- **No off-chain weighting keeps the number verifiable (D-83).** The registry's own allowlist *is* the curation. There is no arbitrary off-chain composite, so a judge can recompute the headline from `followersOf(147)` + the on-chain feedback — the absence of a weighting formula is the feature.

## Rejected Alternatives

- **ROADMAP option (a): a UI-curated subset of followers.** Rejected — hand-picking which followers "count" is exactly the cherry-picking the "proof, not screenshots" thesis rejects. It also makes the headline non-reproducible (a verifier can't know the subset). `followersOf(147)` is the full, on-chain-discoverable set.
- **ROADMAP option (b): a client-side weighting formula over followers.** Rejected — any off-chain weighting defeats the "verified on-chain via ERC-8004" credential (D-82/D-83/D-86); the recomputed-by-a-judge property breaks the moment Sequa applies a private formula. The signed mean already encodes winners-vs-losers honestly (D-78).
- **Empty `clientAddresses[]` (hoping it means "all").** Rejected by evidence — it REVERTS `"clientAddresses required"` (VERIFIED live). Not a viable path.

## Consequences

- **The read-helper MUST guard the empty-followers case.** If `followersOf(147)` returns an empty array (no followers yet), the helper returns `{ count: 0, summaryValue: 0, decimals: 0, followerCount: 0 }` **WITHOUT calling `getSummary`** — calling it with `[]` would revert `"clientAddresses required"`. This guard lands with the read-helper (03-04).
- **`getSummary` is always called with a non-empty `[...followers]`.** The Phase-4 leaderboard + agent card consume this one helper; the allowlist is never `[]` on the wire.
- **`tag1="copy-trade"`, `tag2="settled"`** are passed alongside the allowlist (D-90/D-91) — the same tags every `giveFeedback` emits, keeping segmented reads open post-hackathon with no data migration.
- **No data migration / no contract change.** This is a read-path argument decision; it relies only on the existing `FollowRegistry.followersOf` (already in `followRegistryAbi`) and the canonical registry (DEC-004).

## References

- DEC-004 — canonical Mantle ERC-8004 deployments; the design-gotcha this ADR resolves.
- D-71 / D-74 — follower-signed feedback, multi-follower provenance (the allowlist is the real follower set).
- D-82 / D-83 / D-86 — the headline credential is the (mean) `getSummary` aggregate, shown with N, no off-chain weighting.
- D-90 / D-91 — flat `getSummary(147, [followers], "copy-trade", "settled")`; emit the tags.
- VERIFIED live: empty `clientAddresses[]` reverts `"clientAddresses required"`; explicit non-empty succeeds (03-RESEARCH §"`getSummary` — exact signature + VERIFIED behavior").
