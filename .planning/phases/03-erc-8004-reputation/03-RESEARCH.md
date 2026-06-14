# Phase 3: ERC-8004 + reputation - Research

**Researched:** 2026-06-14
**Domain:** ERC-8004 ReputationRegistry (canonical Mantle Sepolia) + follower-signed feedback accrual, realized-PnL cost-basis (reconciler extension), reproducible feedback hashing
**Confidence:** HIGH (live on-chain probes + canonical reference source verified this session)

## Summary

Phase 3 is the **reputation-accrual layer only** — identity is already minted (agentId 147). The work is: on every settled mirrored SELL that *closes* a follower position, have **that follower's key** call `ReputationRegistry.giveFeedback(147, realizedPnlBps, 4, "copy-trade", "settled", endpoint, feedbackURI, feedbackHash)`, guarded idempotent per `(follower, position)`; track per-follower entry cost-basis by **extending `reconcile.ts`'s `classifyFollowerSwaps`** (do not build a parallel ledger); and expose a `getSummary(147, followersOf(147), "copy-trade", "settled")` read-helper that returns the headline credential.

The two CRITICAL on-chain questions are now **VERIFIED on the live Mantle Sepolia contracts** (not assumed):
1. **`getSummary` with an empty `clientAddresses[]` REVERTS** with `"clientAddresses required"`. Empty does NOT mean "all". This **locks the allowlist ADR**: Sequa MUST pass an explicit address array — and `FollowRegistry.followersOf(147)` is exactly the right source. [VERIFIED: live eth_call]
2. **`getSummary` returns the AVERAGE, not the sum** — `summaryValue = sum(normalizedValues) / count`. This is a material correction to the CONTEXT framing ("aggregate signed pnlBps"): the headline credential is the **mean realized pnlBps across all fed-back round-trips**, decimals-normalized to the modal `valueDecimals`. D-78 still holds (a negative pulls the mean down), but it is a mean, not a running total. [VERIFIED: canonical reference source `ReputationRegistryUpgradeable.sol` lines 186-249]

**Primary recommendation:** Add a `chain/reputation.ts` (the `reputationRegistryAbi` + a follower-signed `giveFeedback` path mirroring `recordSignal.ts`/`setupFollowers.ts`'s per-key client construction), extend `classifyFollowerSwaps` with weighted entry cost-basis to emit `realizedPnlBps` on close, add a `scripts/giveFeedback.ts` settlement hook + a `getSummary` read-helper, persist an idempotency guard JSON, and reuse `thesisStore.ts` for the `feedbackURI` backing. No new contracts, no redeploys, no ValidationRegistry.

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Scope**
- **D-70:** Build the full live ERC-8004 reputation accrual loop (complete REQ-04). Scope-cut line #2 ("present reputation as a designed view") is explicitly NOT taken — real follower-driven accrual.

**Feedback Trigger (who signs, when)**
- **D-71:** `giveFeedback` is signed with the **follower's** key so `msg.sender == follower` (ERC-8004 attributes feedback to `msg.sender`; there is no "from" param). Never the source's key, never a Sequa "attestor" address.
- **D-72:** Feedback fires on **position CLOSE** (a realized buy→sell round-trip), tied to a real on-chain `TradeMirrored` — not the BUY leg, not per-leg.
- **D-73:** `giveFeedback` is **idempotent / guarded against double-submission per `(follower, position)`**.
- **D-74:** **Multi-follower provenance is mandatory** — distinct demo-follower keys so `getSummary` aggregates feedback from multiple distinct follower addresses.
- **D-75:** **Document the production path honestly** in code AND writeup: production = follower signs via own wallet (Phase-4 UI) or authorized session key; demo automates with held keys; on-chain attribution (`msg.sender == follower`) is identical either way.
- **D-76:** Demo-follower key hygiene: fresh, throwaway, funded only for gas, never reused on mainnet.

**What Reputation Encodes**
- **D-77:** `value` (int128) = follower's REALIZED signed pnlBps on the round-trip close, net of fees/slippage, from the follower's actual mirrored execution prices.
- **D-78:** Negatives are allowed and required — losing trades produce negative pnlBps; `getSummary` aggregates signed values so losers drag reputation down.
- **D-79:** For partial fills / multi-sell closes, compute realized pnlBps against the **weighted entry** for the portion closed.
- **D-80:** Cost-basis tracking **reuses the Phase-2 reconciler**. Extend `agent/scripts/reconcile.ts`. Do NOT build a parallel ledger.
- **D-81:** A position opened but not closed before the demo ends produces **no feedback**. The demo MUST include at least one full open→close round-trip per source.

**Composite Reputation Display (read path Phase 3 exposes)**
- **D-82:** The `getSummary` aggregate is the single headline reputation credential.
- **D-83:** `SourceRegistry.performance` and follower count are supporting context, NOT blended. No weighting formula.
- **D-84:** The Phase-3 read-helper returns these as distinct values. Do NOT pre-combine.
- **D-85:** Leaderboard primary sort = the `getSummary` headline. Follower count may be secondary, never primary.
- **D-86:** Show N (follower count behind the aggregate) alongside the headline; label "verified on-chain via ERC-8004".

**Feedback Verifiability**
- **D-87:** Populate `feedbackURI` to point at the auditable round-trip record (thesis-store JSON and/or a pointer to the BUY+SELL tx pair). **Reuse `thesisStore.ts`**; the URI target MUST be publicly fetchable (hosted, not localhost).
- **D-88:** Set `feedbackHash = keccak256` of the canonical payload `(follower, sourceId, signalId, realized pnlBps, BUY tx hash, SELL tx hash)` with fixed field ordering/serialization — reproducible by any verifier (Touchstone `reasoningHash` discipline).
- **D-89:** Reputation is drillable. Verify the chain end-to-end once: take one reputation point, follow `feedbackURI`, recompute `feedbackHash` from on-chain txs, confirm it matches.

**Tags + getSummary Filtering**
- **D-90:** Read via flat `getSummary(agentId, [followers], "copy-trade", "settled")` returning count + aggregate.
- **D-91:** Still emit `tag1="copy-trade"`, `tag2="settled"` on every `giveFeedback`. Skip the segmented query path, not the tags. No win-rate / per-pair read helpers for the demo.

### Claude's Discretion
- Exact `valueDecimals` encoding for `pnlBps`, precise `giveFeedback` ABI wiring, the idempotency-guard storage mechanism, and the canonical-payload serialization format — constrained by the decisions above (reproducible hash D-88, signed int128 D-78).
- Whether `feedbackURI` is the thesis-store URL, an on-chain tx pointer, or both — pick whichever is most robustly fetchable for the live demo.

### Deferred Ideas (OUT OF SCOPE)
- Real-product follower-signed feedback (own wallet / session key replacing held demo keys) — Phase 4 / post-hackathon. Attribution is identical (D-75), so no on-chain change.
- Segmented reputation reads (per-pair, win-rate) — post-hackathon; tags emitted now (D-91) so no data migration. Per-pair is the first worth adding.
- The reputation drill-down UI — Phase-4 frontend; Phase 3 supplies the links + data (D-89).
</user_constraints>

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|------------------|
| REQ-04 | ERC-8004 identity + portable reputation: canonical Mantle registries (DEC-004/005); follower-driven `giveFeedback` per settled trade (self-feedback impossible by construction); UI reads via `getSummary()` | This entire document. Identity already minted (147, owner verified). The `giveFeedback`/`getSummary` ABI is verified verbatim against the live contract; the follower-signed write path, cost-basis extension, idempotency guard, feedbackURI/Hash, and read-helper are all specified below. |
| REQ-07 (read-path consumer) | Leaderboard — primary sort = `getSummary` headline (D-85) | Phase 3 supplies the `getSummary` read-helper (`getReputationSummary()`) returning `{count, summaryValue, summaryValueDecimals}` + N. Frontend is Phase 4. |
| REQ-08 (read-path consumer) | Agent profile + card — ERC-8004 reputation as portable credential (D-82/D-86), drillable to backing trades (D-89) | Read-helper returns the distinct values (D-84); the drill links resolve via `feedbackURI` + recomputable `feedbackHash` (D-88). Frontend is Phase 4. |
</phase_requirements>

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Feedback attribution (`msg.sender == follower`) | On-chain (ReputationRegistry) | — | ERC-8004 attributes feedback to `msg.sender` by construction; the signer identity is the credential's trust root (D-71). |
| Signing `giveFeedback` with the follower key | Off-chain engine (per-follower wallet client) | — | The engine holds demo-follower keys (D-71/D-74). New signer context, distinct from the relayer key (one-process-per-key, D-53). |
| Realized pnlBps + weighted cost-basis | Off-chain (extended `reconcile.ts`) | — | Pure computation over the follower's settled swaps. Reuses `classifyFollowerSwaps` (D-80); no on-chain math. |
| Idempotency `(follower, position)` guard | Off-chain (persisted JSON, engine-side) | — | The registry has NO dedup — every call is a new `feedbackIndex` (VERIFIED). The guard must live in Sequa (D-73). |
| `feedbackURI` backing record | Off-chain (`thesisStore.ts` → public GitHub raw) | On-chain (tx-pair pointer) | Reuse the existing publicly-hosted thesis store (D-87). |
| `feedbackHash` reproducible commit | Off-chain (viem keccak) | On-chain (any verifier recomputes) | Canonical serialization (D-88); both writer and verifier use the same encoding. |
| Reputation aggregation (mean signed value) | On-chain (`getSummary`) | Off-chain read-helper | The registry computes the average on-chain (VERIFIED); the read-helper just calls it (D-82/D-90). |
| Reputation display hierarchy | Frontend (Phase 4) | Off-chain read-helper (returns distinct values, D-84) | Phase 3 supplies data, Phase 4 renders (D-82/D-83/D-86). |

## Standard Stack

No new libraries. Phase 3 is pure composition of the existing chain layer.

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| viem | ^2.52.2 (installed) | All chain I/O: ABI typing, `writeContract` (follower-signed `giveFeedback`), `readContract` (`getSummary`), `keccak256`/`encodeAbiParameters` (feedbackHash), log decode for `TradeMirrored`/`NewFeedback` | Already the entire chain layer's foundation; `privateKeyToAccount` + per-key `createWalletClient` is the exact pattern `setupFollowers.ts` uses for follower-key signing. [VERIFIED: agent/package.json] |
| tsx | (installed) | Run the settlement/feedback scripts (`npm run`-style) | Already runs `engine.ts`/`reconcile.ts`/`setupFollowers.ts`. [VERIFIED: package.json scripts] |
| vitest | ^2.1.8 (installed) | Unit-test the pure cost-basis/pnlBps computation + canonical-hash determinism + idempotency-guard logic | Already the project test runner (`npm test` = `vitest run`); 119+ tests green. [VERIFIED: package.json] |

### Supporting
| Module (existing, extend) | Purpose | When to Use |
|---------|---------|-------------|
| `agent/src/chain/clients.ts` | Add a **follower signing triple** (`requireFollowerKey(n)` / `followerAccount(n)` / `makeFollowerWalletClient(n)`) mirroring the relayer triple — reads `FOLLOWER_{n}_PRIVATE_KEY` | When constructing the per-follower wallet that signs `giveFeedback`. |
| `agent/src/chain/abis.ts` | Add `reputationRegistryAbi` (`giveFeedback`, `getSummary`, `NewFeedback` event) | The ABI for the write + read + log decode. |
| `agent/scripts/reconcile.ts` (`classifyFollowerSwaps`) | Extend with per-follower per-position weighted entry cost-basis → emit `realizedPnlBps` on close | The D-79/D-80 cost-basis (extend in place, NOT a parallel ledger). |
| `agent/src/store/thesisStore.ts` | The `feedbackURI` backing target — already writes `theses/<agentId>/<signalId>.json` and publishes to the public `sequa-agent` repo over `raw.githubusercontent.com` | D-87 (reuse, do not build a new store). |
| `agent/src/chain/recordSignal.ts` (`waitForReceipt`) | The ONE bounded receipt-wait helper | After signing `giveFeedback`, wait for the receipt (reuse, never a bare `waitForTransactionReceipt`). |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Off-chain JSON idempotency guard | An on-chain `mapping(bytes32 => bool) fedBack` in a Sequa helper contract | The on-chain guard is stronger (survives process restart, publicly auditable) but adds a deploy + a tx per feedback. For a hackathon demo the off-chain guard (keyed by `feedbackHash` or `(follower, positionId)`) is sufficient and zero-deploy. Document the production upgrade path. |
| `encodeAbiParameters` for feedbackHash | `encodePacked` | Both are reproducible. `encodeAbiParameters` is fixed-width + type-tagged → collision-resistant and trivially re-derivable by any verifier from the typed fields. `encodePacked` is tighter but ambiguous if any dynamic-length field is ever added. **Recommend `encodeAbiParameters`** for D-88 (all fields are fixed-width here, so both work, but abi-encoding documents the schema). |
| Reusing `thesisStore.ts` for feedbackURI | A new feedback-record store | D-87 explicitly says reuse. The thesis store is already publicly hosted (`tokenURI(147)` resolves to `raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/...`), satisfying the "publicly fetchable" requirement. |

**Installation:** None — all dependencies already present. [VERIFIED: agent/package.json]

**Version verification:** viem `^2.52.2` confirmed installed and used for the live probes in this session. No new package needed.

## ERC-8004 ABI — VERIFIED VERBATIM (the planner wires the ABI from this)

### The live contracts ARE deployed and callable on Mantle Sepolia (chain 5003)

[VERIFIED: live RPC `https://rpc.sepolia.mantle.xyz`, this session]
- `eth_chainId` → `0x138b` (5003) ✓
- `IdentityRegistry 0x8004A818BFB912233c491871b3d84c89A494BD9e` → bytecode present (EIP-1967 proxy → impl `0x7274e874ca62410a93bd8bf61c69d8045e399c02`) ✓
- `ReputationRegistry 0x8004B663056A597Dffe9eCcC1965A193B7388713` → bytecode present (EIP-1967 proxy → impl `0x16e0fa7f7c56b9a767e34b192b51f921be31da34`) ✓
- `IdentityRegistry.ownerOf(147)` → `0xd813506f6f8a646154964c625f893c5059db5304` (the source owner) ✓ **Identity 147 exists and is owned — reuse, do NOT re-mint.**
- `IdentityRegistry.tokenURI(147)` → `https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/agentURI.json` ✓ (the public agent card backing)

> These are **upgradeable proxies** (EIP-1967). The address is canonical and immutable per DEC-004; the implementation is the curated ERC-8004 team contract (`getVersion()` = "2.0.0" in the reference). Treat the *proxy* address as the contract.

### `giveFeedback` — exact signature (matches vendored `IReputationRegistry.sol`)

```solidity
function giveFeedback(
    uint256 agentId,
    int128 value,
    uint8 valueDecimals,
    string calldata tag1,
    string calldata tag2,
    string calldata endpoint,
    string calldata feedbackURI,
    bytes32 feedbackHash
) external
```
- Selector `0x3c036a7e`. [VERIFIED: viem `toFunctionSelector`]
- The vendored `src/interfaces/IReputationRegistry.sol` is **byte-for-byte correct** against the live contract. The planner can wire the ABI straight from the vendored interface or the snippet above.

**On-chain checks inside `giveFeedback`** (reference source `ReputationRegistryUpgradeable.sol` lines 95-133, [VERIFIED]):
- `require(valueDecimals <= 18, "too many decimals")`
- `require(value >= -1e38 && value <= 1e38, "value too large")` — `MAX_ABS_VALUE = 1e38`. A bps figure (≤ ~±10000) is far inside this. ✓
- `require(!IIdentityRegistry.isAuthorizedOrOwner(msg.sender, agentId), "Self-feedback not allowed")` — reverts if `msg.sender` is the owner, an approved address, or operator of agentId. **Follower demo keys are none of these → they pass. The source owner / relayer / operator keys would REVERT.** (Also reverts `ERC721NonexistentToken` if the agent doesn't exist — 147 exists, so safe.)
- Stores a new `Feedback{value, valueDecimals, tag1, tag2, isRevoked:false}` at `++_lastIndex[agentId][msg.sender]` (1-indexed). **Every call is a NEW index — there is NO on-chain dedup.** (D-73 idempotency MUST be enforced off-chain.)
- Emits `NewFeedback(...)`.

### `NewFeedback` event — exact declaration (the observable settlement signal)

```solidity
event NewFeedback(
    uint256 indexed agentId,
    address indexed clientAddress,   // == msg.sender == the follower
    uint64 feedbackIndex,
    int128 value,
    uint8 valueDecimals,
    string indexed indexedTag1,      // == keccak topic of tag1
    string tag1,
    string tag2,
    string endpoint,
    string feedbackURI,
    bytes32 feedbackHash
)
```
[VERIFIED: reference source lines 15-27]
- Indexed: `agentId`, `clientAddress`, `indexedTag1`. The Validation Architecture below keys its observable signals off this event (`clientAddress == follower` proves D-71).
- **NOTE the name is `NewFeedback`, not `FeedbackGiven`** — the vendored interface omits events, so add this event to `reputationRegistryAbi` for log decode/verification.

### `getSummary` — exact signature + VERIFIED behavior (the allowlist ADR is now decided by evidence)

```solidity
function getSummary(
    uint256 agentId,
    address[] calldata clientAddresses,
    string calldata tag1,
    string calldata tag2
) external view returns (uint64 count, int128 summaryValue, uint8 summaryValueDecimals)
```
- Selector `0x81bbba58`. Matches vendored interface. [VERIFIED]

**VERIFIED live behavior (this session):**
- `getSummary(147, [], "copy-trade", "settled")` → **REVERTS `"clientAddresses required"`** [VERIFIED: live eth_call + reference source lines 195-199]. **Empty array does NOT mean "all" — it reverts.**
- `getSummary(147, [0x28071D75...], "copy-trade", "settled")` → **`(0, 0, 0)`** (no feedback yet, but the call succeeds with an explicit address). [VERIFIED: live eth_call]

**VERIFIED aggregation semantics** (reference source lines 200-249, [VERIFIED]):
- Iterates each client in `clientAddresses`, then each of that client's feedback indices `1..lastIndex`.
- Skips revoked. Skips entries whose `tag1`/`tag2` don't match (an empty tag in the query = wildcard for that tag).
- Normalizes each `value` to 18-decimal WAD: `normalized = value * 10^(18 - valueDecimals)`. Sums into a signed `int256`.
- `count` = number of matching non-revoked feedbacks.
- **`summaryValue = (sum / count)` scaled back to the MODAL `valueDecimals`** (the most-frequent decimals among matched entries). `summaryValueDecimals = modeDecimals`.
- **THE CREDENTIAL IS A MEAN, NOT A SUM.** If all feedbacks use `valueDecimals=4`, the modal decimals is 4 and `summaryValue` reads in the same 1e-4 units. D-78 holds (a negative entry pulls the mean down), but it is the *average* realized pnlBps across fed-back round-trips, not a running total.

> **CONTEXT correction for the planner:** D-77/D-82/D-90 describe the headline as the "aggregate signed pnlBps". On the canonical Mantle contract that aggregate is the **mean**. Plan and copy MUST say "average realized return across N verified round-trips" (e.g. "+2.1% avg over 6 trades"), not a summed total. This is actually a *better* credential (comparable across agents regardless of trade count) and is consistent with D-86 ("show N alongside the headline"). Keep `valueDecimals=4` uniform across all `giveFeedback` calls so the modal-decimals logic is trivially 4 and the read is unambiguous.

### `valueDecimals` encoding for pnlBps (D-77 / Claude's Discretion)

- Use `valueDecimals = 4` (as CONTEXT pre-supposes). With `valueDecimals=4`, on-chain `value = N` reads as `N × 10^-4` (a decimal fraction).
- A realized return of **-3.25%** = `-0.0325` = `-325 × 10^-4`. So `value = -325`, which is **also exactly the bps figure** (-325 bps). **bps and 1e-4 fixed-point coincide numerically** — store the raw signed bps integer directly as `value`. [VERIFIED: viem computation]
- `summaryValue` then reads as the mean fraction; multiply by 100 for a percent on the card. Example: mean `value = 210` at `valueDecimals=4` → 0.0210 → "+2.10%".

## Architecture Patterns

### System Architecture Diagram (the feedback-accrual loop)

```
                         (Phase 2, already live)
  Source signal ──► engine.ts pollOnce ──► dispatchToFollower ──► SequaExecutor.executeTrade
                                                                          │
                                                                          ▼
                                                            TradeMirrored(follower, tokenIn,
                                                            tokenOut, amountIn, amountOut)  ◄── settled SELL closes a position
                                                                          │
        ┌─────────────────────────────────────────────────────────────────┘
        ▼  (Phase 3 — NEW)
  settlement hook  ─►  is this a SELL that CLOSES a follower position?  ──no──► (no feedback, D-72/D-81)
        │ yes
        ▼
  extended classifyFollowerSwaps ──► weighted entry cost-basis for the closed portion (D-79)
        │                              realizedPnlBps = f(exit proceeds, weighted entry, fees/slippage) (D-77)
        ▼
  idempotency guard: seen(follower, positionId)? ──yes──► skip (D-73)
        │ no
        ▼
  writeThesis / resolve feedbackURI (public raw.githubusercontent URL, D-87)
        │
        ▼
  feedbackHash = keccak256(encodeAbiParameters(follower, 147, signalId, pnlBps, buyTx, sellTx))  (D-88)
        │
        ▼
  follower wallet client (FOLLOWER_n key) ──► giveFeedback(147, pnlBps, 4, "copy-trade",
        │                                       "settled", endpoint, feedbackURI, feedbackHash)
        ▼
  ReputationRegistry  ──emit──► NewFeedback(147, clientAddress=follower, idx, ...)   ◄── observable proof (msg.sender==follower)
        │  mark guard seen(follower, positionId)
        ▼
  READ PATH (Phase 4 consumes):
  getReputationSummary() ──► getSummary(147, followersOf(147), "copy-trade", "settled")
                              ──► (count=N round-trips, summaryValue=MEAN pnlBps, decimals=4)
                              + SourceRegistry.performance + follower count (distinct, NOT blended, D-84)
```

### Recommended Project Structure (additions only)
```
agent/
├── src/
│   ├── chain/
│   │   ├── abis.ts              # + reputationRegistryAbi (giveFeedback, getSummary, NewFeedback)
│   │   ├── clients.ts          # + follower signing triple (requireFollowerKey/followerAccount/makeFollowerWalletClient)
│   │   └── reputation.ts        # NEW: feedbackHash builder + giveFeedback write + getSummary read-helper
│   ├── engine/
│   │   └── feedback.ts          # NEW (pure): realizedPnlBps from weighted cost-basis; idempotency-key derivation
│   └── store/
│       └── feedbackGuard.ts     # NEW: persisted seen(follower, positionId) idempotency guard (or reuse cursor.ts pattern)
├── scripts/
│   ├── reconcile.ts            # EXTEND classifyFollowerSwaps: per-position weighted entry cost-basis → realizedPnlBps
│   └── giveFeedback.ts          # NEW: settlement-driven feedback runbook + the once-through D-89 verify
└── addresses.json              # + reputationRegistry 0x8004B663... (single source of truth, W2)
```

### Pattern 1: Follower-key signing context (mirror the relayer triple)
**What:** `giveFeedback` must be `msg.sender == follower`, so each feedback is signed by the follower's own key — a DISTINCT signer from the relayer (D-53 one-process-per-key).
**When:** Every feedback write.
**Example** (extend `clients.ts`, mirroring the verified relayer triple at lines 246-270):
```typescript
// Source: pattern from agent/src/chain/clients.ts requireRelayerKey/relayerAccount/makeRelayerWalletClient
export function requireFollowerKey(n: number): `0x${string}` {
  const raw = process.env[`FOLLOWER_${n}_PRIVATE_KEY`];
  if (!raw) throw new Error(`FOLLOWER_${n}_PRIVATE_KEY not set (gitignored .env, D-71/D-76).`);
  return (raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`;
}
export function makeFollowerWalletClient(n: number, rpcUrl = MANTLE_SEPOLIA_RPC): WalletClient {
  const account = privateKeyToAccount(requireFollowerKey(n), { nonceManager });
  return createWalletClient({ account, chain: mantleSepolia, transport: http(rpcUrl) });
}
```
> `setupFollowers.ts` already constructs per-follower wallet clients exactly this way (`discoverFollowers`, lines 90-108) — reuse that discovery shape so the feedback signer maps `FOLLOWER_n_ADDRESS` ↔ key ↔ the address found in `followersOf(147)`.

### Pattern 2: Reproducible feedbackHash (D-88, Touchstone discipline)
**What:** A keccak commitment over the canonical round-trip tuple with fixed field ordering/types so any verifier recomputes the identical hash.
**When:** Just before each `giveFeedback`.
**Example** (VERIFIED reproducible this session):
```typescript
// Source: viem keccak256 + encodeAbiParameters (verified reproducible 2026-06-14)
import { keccak256, encodeAbiParameters } from 'viem';
const FEEDBACK_HASH_SCHEMA = [
  { name: 'follower', type: 'address' },
  { name: 'sourceId', type: 'uint256' },
  { name: 'signalId', type: 'uint256' },   // the CLOSE-SELL signalId (or a synthetic positionId — fix the choice)
  { name: 'realizedPnlBps', type: 'int256' },
  { name: 'buyTx', type: 'bytes32' },       // the mirror BUY tx hash (32 bytes)
  { name: 'sellTx', type: 'bytes32' },      // the close SELL tx hash (32 bytes)
] as const;
export function feedbackHash(p: { follower: `0x${string}`; sourceId: bigint; signalId: bigint;
  realizedPnlBps: bigint; buyTx: `0x${string}`; sellTx: `0x${string}` }): `0x${string}` {
  return keccak256(encodeAbiParameters(FEEDBACK_HASH_SCHEMA,
    [p.follower, p.sourceId, p.signalId, p.realizedPnlBps, p.buyTx, p.sellTx]));
}
// e.g. (follower 0x2807…, 147, 42, -325, buyTx, sellTx) → 0x4aced607…b3a65311 (re-runs identical)
```
> Document the schema (field order + types) in the writeup so a judge can recompute it. Keep this builder in ONE place (`chain/reputation.ts`) so the writer and the D-89 verifier import the same function (the D-40 "same code, not reimplemented" discipline).

### Pattern 3: `getSummary` read-helper (D-82/D-84/D-90 — returns DISTINCT values, never blended)
**What:** One call → headline credential; supporting values fetched separately and returned alongside, un-combined.
**When:** Consumed by the Phase-4 leaderboard + card.
**Example:**
```typescript
// Source: live getSummary ABI (verified) + FollowRegistry.followersOf (existing abis.ts)
export async function getReputationSummary(pub: PublicClient, addrs, agentId: bigint) {
  const followers = await pub.readContract({ address: addrs.followRegistry, abi: followRegistryAbi,
    functionName: 'followersOf', args: [agentId] }) as readonly Address[];
  if (followers.length === 0) return { count: 0n, summaryValue: 0n, decimals: 0, followerCount: 0 };
  // MUST pass an explicit non-empty array — empty reverts "clientAddresses required" (VERIFIED).
  const [count, summaryValue, decimals] = await pub.readContract({
    address: addrs.reputationRegistry, abi: reputationRegistryAbi, functionName: 'getSummary',
    args: [agentId, [...followers], 'copy-trade', 'settled'],
  }) as [bigint, bigint, number];
  return { count, summaryValue, decimals, followerCount: followers.length }; // DISTINCT (D-84) — caller (Phase 4) renders the hierarchy
}
```

### Anti-Patterns to Avoid
- **Calling `getSummary` with `[]`** thinking it returns all feedback → it REVERTS. Always pass `followersOf(147)`.
- **Signing `giveFeedback` with the relayer/operator/owner key** → reverts `"Self-feedback not allowed"` (and even if it didn't, it's an "attestor in disguise", D-71/D-74). MUST be a follower key.
- **Treating `summaryValue` as a sum** → it's a mean. Copy/sort logic must say "average".
- **Relying on on-chain dedup** → there is none; every call is a new index. The `(follower, positionId)` guard is Sequa's responsibility (D-73).
- **Building a parallel cost-basis ledger** → D-80 forbids it; extend `classifyFollowerSwaps`.
- **A localhost / unreachable `feedbackURI`** → D-87: must be publicly fetchable. Use the already-public thesis store.
- **Re-minting identity** → 147 exists and is owned (verified). Reuse.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Reputation aggregation (mean over followers/tags, decimals normalization) | A custom off-chain averaging pass | `ReputationRegistry.getSummary` | It's on-chain, verifiable, and judges can recompute it. Off-chain averaging defeats the "verified on-chain" credential (D-82/D-86). |
| Per-follower cost-basis pairing | A new ledger | Extend `classifyFollowerSwaps` (D-80) — it already pairs each follower's settled swaps to source signals via `scaleBuyAmount`/`matchKey`/`swapsByPair` | The pairing infrastructure (BUY/SELL direction via USDC leg, slot consumption, forward-only gate) is built and tested. |
| Reproducible hashing | A hand-rolled byte concatenation | `keccak256(encodeAbiParameters(...))` (viem) | Fixed-width, type-tagged, trivially re-derivable; the same primitive the 5-field codec uses. |
| Follower-key wallet construction + nonce sequencing | Manual nonce bookkeeping | `privateKeyToAccount(key, { nonceManager })` + `createWalletClient` (the relayer/`setupFollowers` pattern) | viem's `nonceManager` already sequences back-to-back txs; the project uses it for the relayer. |
| Public hosting of the feedbackURI backing | A new server | `thesisStore.ts` → `raw.githubusercontent.com` (already live; `tokenURI(147)` resolves there) | D-87 reuse; already publicly fetchable. |
| Bounded receipt waiting | A bare `waitForTransactionReceipt` | `waitForReceipt` (recordSignal.ts, exported) | The Pitfall-5 lesson — a stuck feedback tx must not wedge the loop. |

**Key insight:** Phase 3 introduces exactly ONE genuinely new signing path (`giveFeedback` from a follower key) and ONE new pure computation (`realizedPnlBps` from weighted cost-basis). Everything else is composition of verified Phase-1/2 primitives. Resist building anything the registry or the reconciler already does.

## Reconciler Extension Points (precise — for an extend-in-place change, NOT a rewrite)

[VERIFIED: read of `agent/scripts/reconcile.ts` this session]

| Surface | Location | Role / How to extend |
|---------|----------|---------------------|
| `classifyFollowerSwaps(...)` | lines 348-474 | THE per-follower classifier. Currently buckets each signal `matched/capped/zero-noop/skip/orphan/mirrored-invalidated`. **Extend to additionally accumulate, per follower per base token, a running weighted entry cost-basis on each `matched`/`capped` BUY, and on each `matched` SELL compute `realizedPnlBps` for the closed portion against that weighted entry.** |
| BUY branch | lines 438-459 | Where a follower BUY is matched (`expected.amountIn`). The follower's USDC spent (`expected.amountIn`) and base received are the entry leg — accumulate `entryUsdc += amountIn`, `entryBase += baseOut` for that token. NOTE: the classifier currently keys off the *expected* scaled amount; the **actual** base received needs the follower's settled swap `amountOut` (see `fetchOperatorSwaps` below — it currently recovers only `amountIn`; extend `SettledSwap` to also carry the `tokenOut` amount for the exit-proceeds and entry-base figures). |
| SELL branch | lines 425-436 | Where a follower SELL is matched (flat-sell 100% via `swapsByPair`). This is the CLOSE. Compute `realizedPnlBps = ((exitUsdcProceeds - weightedEntryUsdcForPortionClosed) * 10000) / weightedEntryUsdcForPortionClosed`. For partial/multi-sell (D-79) prorate the weighted entry to the base quantity sold. |
| `SettledSwap` interface | lines 100-106 | Currently `{ tokenIn, tokenOut, amountIn, swapBlock }`. **Add the output amount** (`amountOut`) and the **tx hash** (for D-88's buyTx/sellTx and for `feedbackURI`). |
| `fetchOperatorSwaps(...)` | lines 558-612 | Recovers settled swaps from pool `Swap` logs (recipient == follower). It already has both signed `amount0`/`amount1`; the negative side is the output — **capture `amountOut = |negative side|` and `log.transactionHash`** into the extended `SettledSwap`. This is the single I/O change; the pure classifier consumes the richer struct. |
| `classify` (Phase-1 source) | lines 164-228 | DO NOT touch — that's the source-vs-operator gate (D-40). The cost-basis extension is follower-side only. |
| `FollowerReport` | lines 273-286 | Extend to carry the per-position realized records (`{ positionId, follower, realizedPnlBps, buyTx, sellTx, signalId }[]`) so the `giveFeedback` runbook consumes them. |
| `scaleBuyAmount` import | line 29 | The expected-amount rebuild is unchanged; cost-basis uses the **actual settled `amountIn`/`amountOut`** from the follower's swaps (the real execution prices, D-77), not the expected scale. Keep using the import for matching; use the settled amounts for pnl. |

**Discipline:** keep the pnl/cost-basis math PURE (a new `engine/feedback.ts` consuming the classifier's records), fixture-unit-tested like `classify`/`classifyFollowerSwaps`. The realized-pnl function must be importable by both the runbook and the D-89 verifier (one definition).

## Idempotency Guard (D-73 — off-chain, mandatory)

The registry has NO dedup (every call = new index, VERIFIED). Sequa MUST guard `(follower, position)`:
- **Position identity:** derive a stable `positionId` per closed round-trip. Recommended: the **close-SELL signalId** (each close maps to one source SELL signal) combined with the follower address — OR the `feedbackHash` itself (it already binds follower+signalId+txs and is unique per close). Using `feedbackHash` as the guard key is elegant: "have I already submitted this exact hash?"
- **Storage:** a persisted JSON set (mirror `cursor.ts`'s atomic temp-then-rename write, lines referenced in STATE) — `feedback-guard.json` = `{ "<follower>:<positionId>": { feedbackTx, feedbackHash, ts } }`. Check-before-send; record-after-receipt.
- **Re-fire safety:** on engine restart or a re-run of the runbook, a position already in the guard is skipped → no duplicate `NewFeedback`, no inflated `count`.
- **Production upgrade path (document, D-75):** an on-chain `mapping(bytes32 feedbackHash => bool)` in a thin Sequa helper, or the follower's own wallet enforcing it. Off-chain is the demo choice.

## Common Pitfalls

### Pitfall 1: Signing feedback with the wrong key
**What goes wrong:** `giveFeedback` reverts `"Self-feedback not allowed"` (if signed by owner/operator) or, worse, succeeds but is an attestor-in-disguise.
**Why:** `isAuthorizedOrOwner(msg.sender, 147)` is checked on-chain; the credential's whole trust story is `msg.sender == follower`.
**Avoid:** Construct the wallet from `FOLLOWER_n_PRIVATE_KEY`; assert `account.address` is in `followersOf(147)` AND is NOT `ownerOf(147)` before sending. Never the relayer/operator key.
**Warning signs:** revert string in the receipt; or a `NewFeedback.clientAddress` that equals the owner/relayer.

### Pitfall 2: Empty `clientAddresses[]` in getSummary
**What goes wrong:** `getSummary(147, [], ...)` reverts `"clientAddresses required"`.
**Why:** The contract requires an explicit allowlist (Sybil resistance).
**Avoid:** Always pass `followersOf(147)`; guard the empty-followers case in the read-helper (return zeros without calling).
**Warning signs:** the leaderboard call reverts the moment it tries to read reputation.

### Pitfall 3: Treating the headline as a sum
**What goes wrong:** Copy says "total +120%" when the contract returns a mean; sort/compare logic is wrong.
**Why:** `summaryValue = sum/count` on-chain (VERIFIED).
**Avoid:** Label it "average realized return across N trades"; show N (D-86). Keep `valueDecimals=4` uniform so the modal-decimals path is deterministic.
**Warning signs:** the number shrinks toward the per-trade average as more feedback lands, surprising anyone expecting it to grow.

### Pitfall 4: Unrealized / no-round-trip feedback
**What goes wrong:** Feedback fires on a BUY (open) or on a position never closed → meaningless or absent reputation.
**Why:** D-72/D-81 — only realized round-trips accrue.
**Avoid:** Gate the feedback hook on a SELL that closes (the SELL branch of `classifyFollowerSwaps` with a non-zero matched close). Ensure the demo runs at least one full open→close per follower (D-81).
**Warning signs:** `count == 0` after the demo despite mirrors having fired; or feedback with a positive value on a position still open.

### Pitfall 5: feedbackHash non-reproducibility
**What goes wrong:** A verifier recomputes a different hash → the drill-down "proof" fails (D-89).
**Why:** Field ordering / type widths / address checksum drift between writer and verifier.
**Avoid:** ONE `feedbackHash()` function (Pattern 2), fixed schema, `encodeAbiParameters`. Use the on-chain tx hashes verbatim (32-byte `bytes32`). Unit-test reproducibility.
**Warning signs:** the D-89 once-through verify doesn't match.

### Pitfall 6: int128 overflow / wrong decimals
**What goes wrong:** `value` outside ±1e38 reverts `"value too large"`; or wrong `valueDecimals` makes the mean read 10000× off.
**Why:** on-chain bounds + the WAD normalization use `valueDecimals`.
**Avoid:** bps fits trivially (±~10000 ≪ 1e38). Pin `valueDecimals=4` everywhere. Store raw signed bps as `value`.
**Warning signs:** a card showing "+2100%" instead of "+2.10%" (decimals off by 100) or "+0.0021%" (off by 10000).

## Code Examples

### Submitting follower feedback on a settled close
```typescript
// Source: live giveFeedback ABI (verified) + follower-signing pattern (setupFollowers.ts) + waitForReceipt (recordSignal.ts)
const wallet = makeFollowerWalletClient(n);                  // FOLLOWER_n key — msg.sender == follower (D-71)
const account = followerAccount(n);
const hash = feedbackHash({ follower: account.address, sourceId: 147n, signalId, realizedPnlBps, buyTx, sellTx }); // D-88
const tx = await wallet.writeContract({
  address: addrs.reputationRegistry, abi: reputationRegistryAbi, functionName: 'giveFeedback',
  args: [147n, realizedPnlBps, 4, 'copy-trade', 'settled', endpoint, feedbackURI, hash],  // D-77/D-90/D-91/D-87
  account, chain: wallet.chain,
});
await waitForReceipt(pub, tx);   // bounded (reuse) — a stuck feedback tx must not wedge the loop
guard.mark(account.address, positionId, { feedbackTx: tx, feedbackHash: hash });  // D-73 record-after-receipt
```

### The once-through end-to-end verify (D-89)
```typescript
// Take one NewFeedback event, follow feedbackURI, recompute feedbackHash from the on-chain BUY+SELL txs, assert match.
const recomputed = feedbackHash({ follower, sourceId: 147n, signalId, realizedPnlBps, buyTx, sellTx });
assert(recomputed === onChainFeedbackHash, 'D-89 backing chain closed: hash reproducible from on-chain data');
```

## State of the Art

| Old (vendored/CONTEXT assumption) | Current (verified) | Source | Impact |
|--------------|------------------|--------------|--------|
| `getSummary([])` might mean "all" | `[]` REVERTS `"clientAddresses required"` | live eth_call + ref source L195-199 | Allowlist ADR decided: pass `followersOf(147)`. |
| Headline = "aggregate signed pnlBps" (implies sum) | Headline = **mean** (`sum/count`, decimals-normalized to mode) | ref source L221-249 | Copy + sort logic = "average return across N trades". |
| Event named `FeedbackGiven` (assumed) | Event is **`NewFeedback`** (indexed agentId, clientAddress, indexedTag1) | ref source L15-27 | Add `NewFeedback` to the ABI for log decode/verify. |
| Vendored `IReputationRegistry.sol` correctness unknown | **Byte-for-byte correct** for `giveFeedback`/`getSummary` | live selectors + ref source | Wire the ABI straight from the vendored interface (+ the `NewFeedback` event). |

**Deprecated/outdated:** none relevant; the contracts are live and the vendored interface is accurate.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | The live ReputationRegistry implementation behind the proxy is the curated `erc-8004/erc-8004-contracts` `ReputationRegistryUpgradeable.sol` (master). Verified indirectly: the live revert string `"clientAddresses required"` and the live empty-vs-explicit behavior exactly match that source; the live `getSummary`/`giveFeedback` selectors match. | ABI section | LOW — behavior cross-checked live; the average-vs-sum and clientAddresses-required facts are the load-bearing ones and BOTH are confirmed live (revert) or by source matched to live behavior. The only un-probed item is sending a real `giveFeedback` (a state write) — left as a planning-time live-write smoke test. |
| A2 | The demo-follower keys (`FOLLOWER_1/2`) are NOT owner/approved/operator of agent 147, so they pass the self-feedback guard. `ownerOf(147)=0xd813…5304` differs from the relayer `0x28071D75…`; followers are distinct EOAs. | Pitfall 1 | LOW — verify at planning time: assert each follower address ∉ {owner, approved}. If a follower were ever approved on 147, `giveFeedback` reverts. |
| A3 | `feedbackURI` via the existing public thesis store (`raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/...`) is publicly fetchable for the demo (confirmed it's where `tokenURI(147)` already points). | D-87 backing | LOW — the host is live; the only risk is the specific per-position record path needing to be published (the thesis store already publishes per-signalId). |
| A4 | `positionId` for the idempotency guard = the close-SELL signalId (or the feedbackHash). The reconciler pairs closes to source SELL signals; a 1:1 close↔signalId mapping holds for the locked single-source flat-sell strategy. | Idempotency guard | MEDIUM — multi-sell partial closes (D-79) mean one position may close across several SELLs; the guard key must then be per-(follower, close-event), not per-position, to avoid over-suppressing. Resolve the exact key in planning against the partial-close case. |

**If a real `giveFeedback` write is desired before planning locks:** it requires a funded follower EOA + a real settled round-trip; treat as the first planning-time live smoke (the registry is confirmed callable read-side).

## Open Questions

1. **Partial/multi-sell close idempotency key (D-79 + D-73 interaction).**
   - What we know: a position can close across multiple SELLs; each realized portion is its own pnlBps; the guard must not double-submit but also must not collapse distinct partial closes into one.
   - What's unclear: whether to feed back once per partial close (one `giveFeedback` per realized SELL) or once per fully-closed position.
   - Recommendation: **one `giveFeedback` per realized close-SELL** (each SELL that reduces the position), keyed in the guard by `(follower, closeSellSignalId)` — natural with the reconciler's per-signal SELL matching, and each is an honest realized return on the portion closed (D-79). Decide in planning.

2. **Does the modal-`valueDecimals` ever differ from 4?**
   - What we know: if all feedback uses `valueDecimals=4`, the mode is 4 and the read is unambiguous.
   - What's unclear: nothing if discipline holds.
   - Recommendation: pin `valueDecimals=4` as a constant in `chain/reputation.ts`; never vary it. Then `summaryValueDecimals` is always 4.

3. **`endpoint` string value.**
   - What we know: `endpoint` is a URI identifying where feedback applies; it is NOT indexed in storage and NOT part of `getSummary` filtering.
   - Recommendation: set a stable constant (e.g. the SequaExecutor address or a `sequa://copy-trade/147` URN). Low-stakes; pick one and keep it constant for reproducibility.

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Mantle Sepolia RPC (`rpc.sepolia.mantle.xyz`) | All chain I/O | ✓ | chainId 5003 confirmed | — |
| Canonical IdentityRegistry `0x8004A818…` | identity reuse (147) | ✓ | proxy → impl `0x7274e8…` | — (immutable, DEC-004) |
| Canonical ReputationRegistry `0x8004B663…` | giveFeedback/getSummary | ✓ | proxy → impl `0x16e0fa…`, v2.0.0 | — (immutable, DEC-004) |
| viem | chain layer | ✓ | ^2.52.2 | — |
| vitest / tsx | tests + runbooks | ✓ | vitest ^2.1.8 | — |
| `FOLLOWER_1/2_PRIVATE_KEY` + `_ADDRESS` | follower-signed giveFeedback (D-71/D-74) | ✓ | in gitignored agent/.env | 1-follower fallback (D-57) reduces multi-follower provenance — avoid |
| Funded follower EOAs (gas) | live giveFeedback tx | ⚠ planning-time | — | fund from faucet/relayer before the live gate (gas only, D-76) |
| Public thesis-store host (`raw.githubusercontent.com/.../sequa-agent`) | feedbackURI (D-87) | ✓ | live (tokenURI(147) resolves there) | on-chain tx-pair pointer as the URI (D-87 allows) |
| `GITHUB_PAT` + `THESIS_GIT_REMOTE` | publish feedbackURI backing | ⚠ env-gated | set in agent/.env (per Phase 1) | local JSON + manual publish; or tx-pair pointer URI |

**Missing dependencies with no fallback:** none — the registry is live and callable; identity exists.
**Missing dependencies with fallback:** follower gas funding (fund before the live gate); thesis publish PAT (tx-pointer URI fallback).

## Validation Architecture

Test framework + the observable signals that prove each success criterion. `nyquist_validation` is not disabled in config — section included.

### Test Framework
| Property | Value |
|----------|-------|
| Framework | vitest ^2.1.8 |
| Config file | none explicit — vitest auto-discovers `*.test.ts` co-located in `agent/src/**` and `agent/test/**` (matches existing `reconcile.test.ts`, `dispatch.test.ts`) |
| Quick run command | `cd agent && npx vitest run src/engine/feedback.test.ts` |
| Full suite command | `cd agent && npm test` (`vitest run`) |
| Live read gate | `cd agent && npx tsx scripts/giveFeedback.ts --verify` (the D-89 once-through) |

### Phase Requirements → Test Map
| Req / Decision | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| D-77/D-79 | weighted-entry realizedPnlBps (incl. partial close) computed from settled amounts | unit | `npx vitest run src/engine/feedback.test.ts` | ❌ Wave 0 |
| D-78 | a losing round-trip yields negative pnlBps; mean drops | unit | same | ❌ Wave 0 |
| D-88 | feedbackHash reproducible (same inputs → same hash) + matches a `cast`-style fixture | unit | `npx vitest run src/chain/reputation.test.ts` | ❌ Wave 0 |
| D-73 | idempotency guard suppresses a 2nd submit for the same `(follower, position)` | unit | `npx vitest run src/store/feedbackGuard.test.ts` | ❌ Wave 0 |
| D-80 | extended `classifyFollowerSwaps` emits realized records without breaking the existing buckets | unit | `npx vitest run test/reconcile.test.ts` (extend, keep green) | ✅ extend |
| D-71 (observable) | live `NewFeedback.clientAddress == follower` (and `!= owner`) | live smoke | `npx tsx scripts/giveFeedback.ts` then decode the `NewFeedback` log | ❌ Wave 0 (runbook) |
| D-82/D-90 (observable) | `getSummary(147, followersOf(147), "copy-trade","settled").count` increments after a settled close | live read | `npx tsx scripts/giveFeedback.ts --summary` | ❌ Wave 0 (runbook) |
| D-89 (observable) | one reputation point's `feedbackHash` recomputes from on-chain BUY+SELL txs | live verify | `npx tsx scripts/giveFeedback.ts --verify` | ❌ Wave 0 (runbook) |

### Observable Signals (what is measurable, and how)
- **D-71 attribution:** the on-chain `NewFeedback` event has `clientAddress` indexed == the follower EOA and != `ownerOf(147)`. Decode the log; assert. (A self-feedback attempt would have reverted `"Self-feedback not allowed"` — also observable.)
- **D-72/D-81 realized-only:** a `NewFeedback` exists for a `(follower, position)` ONLY after a settled close SELL; none for open BUYs. Cross-check the feedback's `feedbackHash.sellTx` against a real `TradeMirrored`/pool `Swap` on the SELL leg.
- **D-73 idempotency:** running the runbook twice produces the SAME `getSummary.count` (no duplicate `NewFeedback` for the same position). Measurable by counting `NewFeedback` logs filtered to `(147, follower)`.
- **D-78 signed accrual:** a losing round-trip records a negative `value` (decode the `NewFeedback.value`); `getSummary.summaryValue` moves DOWN relative to a positive-only history.
- **D-82/D-86/D-90 headline:** `getSummary(147, followersOf(147), "copy-trade","settled")` returns `(count=N, summaryValue=mean pnlBps, decimals=4)`; `count` increments per fed-back close; N = follower count behind it.
- **D-88/D-89 reproducibility:** an independent recompute of `feedbackHash` from `(follower, 147, signalId, pnlBps, buyTx, sellTx)` equals the on-chain `NewFeedback.feedbackHash`; the `feedbackURI` is publicly fetchable and resolves to the round-trip record.

### Sampling Rate
- **Per task commit:** the relevant `npx vitest run <file>`.
- **Per wave merge:** `npm test` (full vitest) — keep the existing 119+ green, no regression.
- **Phase gate:** full suite green + the live once-through (`--verify`) matching, with `getSummary.count > 0` and at least one negative-and-one-positive feedback present (proves signed accrual, D-78), at least one full open→close per follower (D-81).

### Wave 0 Gaps
- [ ] `agent/src/engine/feedback.test.ts` — covers D-77/D-78/D-79 (pure realizedPnlBps + weighted cost-basis, fixture arrays)
- [ ] `agent/src/chain/reputation.test.ts` — covers D-88 (feedbackHash reproducibility + fixture)
- [ ] `agent/src/store/feedbackGuard.test.ts` — covers D-73 (idempotency)
- [ ] extend `agent/test/reconcile.test.ts` — covers D-80 (realized records, existing buckets stay green)
- [ ] `agent/scripts/giveFeedback.ts` — the live runbook with `--summary` / `--verify` flags (D-71/D-82/D-89 observability)
- [ ] No framework install needed — vitest/tsx present.

## Security Domain

`security_enforcement` is not set to `false` in config — section included. Phase 3 is on-chain feedback + key handling.

### Applicable ASVS Categories
| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | yes | On-chain: `msg.sender == follower` is the auth (ERC-8004). Off-chain: each follower key signs only its own feedback; never cross-sign. |
| V3 Session Management | no | No sessions; stateless per-tx signing. |
| V4 Access Control | yes | The registry's `isAuthorizedOrOwner` guard prevents owner/operator self-feedback (on-chain). Sequa MUST NOT sign with owner/relayer key. |
| V5 Input Validation | yes | `valueDecimals<=18`, `|value|<=1e38` enforced on-chain; off-chain pin `valueDecimals=4`, clamp pnlBps to a sane band before send; validate tx-hash lengths (32 bytes) before hashing. |
| V6 Cryptography | yes | `keccak256` via viem (never hand-roll); reproducible `encodeAbiParameters`. |
| V7 Secrets | yes | `FOLLOWER_n_PRIVATE_KEY` in gitignored `.env`; never logged, never persisted to the guard/thesis store. Demo keys are throwaway, gas-only (D-76). |

### Known Threat Patterns for {ERC-8004 feedback + held demo keys}
| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Self-feedback (source inflates own reputation) | Spoofing/Elevation | On-chain `"Self-feedback not allowed"` + Sequa signs only with follower keys (D-71). Verified the owner (`0xd813…`) differs from followers. |
| Attestor-in-disguise (one key repeated as many "followers") | Spoofing | Distinct demo-follower keys (D-74); `getSummary` over the real `followersOf(147)` set. |
| Reputation inflation via duplicate feedback | Tampering | Off-chain `(follower, position)` idempotency guard (D-73); the registry has no dedup. |
| Unverifiable / forged backing | Repudiation | Reproducible `feedbackHash` (D-88) + publicly-fetchable `feedbackURI` (D-87); D-89 once-through proof. |
| Key compromise of held demo keys | Spoofing/Info-disclosure | Throwaway, gas-only, never mainnet-reused (D-76); gitignored; document the production path = follower's own wallet (D-75). |
| Stuck/replayed feedback tx wedging the loop | DoS | Bounded `waitForReceipt`; SELL-close hook is naturally idempotent under the guard. |

## Sources

### Primary (HIGH confidence)
- **Live Mantle Sepolia RPC** `https://rpc.sepolia.mantle.xyz` (this session): `eth_chainId`=5003; `eth_getCode` both registries (proxies present); EIP-1967 impl slots; `ownerOf(147)`/`tokenURI(147)`; **live `getSummary` empty-array REVERT `"clientAddresses required"`** and explicit-array success `(0,0,0)`.
- **Canonical reference source** `erc-8004/erc-8004-contracts` `contracts/ReputationRegistryUpgradeable.sol` (master) + `IdentityRegistryUpgradeable.sol` (this session via `gh api`): `giveFeedback`/`getSummary`/`revokeFeedback` bodies, `NewFeedback` event, `MAX_ABS_VALUE=1e38`, self-feedback `isAuthorizedOrOwner`, **average aggregation** (sum/count, WAD-normalized, modal decimals).
- **Vendored interfaces** `src/interfaces/IReputationRegistry.sol`, `IIdentityRegistry.sol` — confirmed byte-correct against live.
- **viem ^2.52.2** (installed): selectors (`giveFeedback 0x3c036a7e`, `getSummary 0x81bbba58`), reproducible `keccak256(encodeAbiParameters(...))` demo.
- **Existing code** (read this session): `reconcile.ts` (extension points L348-612), `clients.ts` (relayer triple to mirror), `setupFollowers.ts` (follower-key client pattern), `dispatch.ts`/`engine.ts` (TradeMirrored emission), `thesisStore.ts`, `abis.ts`, `reconcile-shared.ts`, `addresses.json`, `STATE.md`, `decisions.md`.

### Secondary (MEDIUM confidence)
- [EIP-8004 spec](https://eips.ethereum.org/EIPS/eip-8004) — `value`/`valueDecimals` semantics (signed int128, 0-18 decimals), feedbackIndex 1-indexed no-dedup, endpoint/feedbackURI/feedbackHash meaning, self-feedback wording. Cross-confirms the reference source.
- [ERC-8004 contracts repo](https://github.com/erc-8004/erc-8004-contracts) — the curated registry contracts (source above).

### Tertiary (LOW confidence)
- [BuildBear ERC-8004 overview](https://www.buildbear.io/blog/erc-8004), [Mantlescan implementation page](https://sepolia.mantlescan.xyz/address/0x16e0fa7f7c56b9a767e34b192b51f921be31da34) — corroborating the event/aggregation summary; superseded by the verified source where they overlap.

## Metadata

**Confidence breakdown:**
- ERC-8004 ABI (giveFeedback/getSummary): **HIGH** — live selectors + live revert + reference source all agree; vendored interface confirmed correct.
- getSummary allowlist + average semantics: **HIGH** — empty-array revert observed live; average computation read from reference source matched to live behavior.
- Identity reuse (147): **HIGH** — `ownerOf(147)` + `tokenURI(147)` read live.
- Reconciler extension points: **HIGH** — exact line ranges from a direct read.
- feedbackHash reproducibility: **HIGH** — demonstrated reproducible with viem this session.
- Live `giveFeedback` state-write behavior end-to-end: **MEDIUM** — read-side fully verified; the actual signed write is left as a planning-time live smoke (needs a funded follower EOA + a settled round-trip).
- Partial-close idempotency key (D-79/D-73): **MEDIUM** — flagged as Open Question 1.

**Research date:** 2026-06-14
**Valid until:** 2026-07-14 (the canonical registries are immutable proxies; only an implementation upgrade behind the proxy would change behavior — low likelihood within the hackathon window). For the hackathon, treat as stable through submission (2026-06-15).
