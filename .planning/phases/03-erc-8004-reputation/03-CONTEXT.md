# Phase 3: ERC-8004 + reputation - Context

**Gathered:** 2026-06-14
**Status:** Ready for planning

<domain>
## Phase Boundary

Deliver **portable on-chain reputation for the source agent** via the canonical Mantle ERC-8004 `ReputationRegistry` — a **full live accrual loop**: each follower accrues realized-P&L feedback on the source's settled round-trips (`giveFeedback` from the follower's address), and the aggregate is read back (`getSummary`) as the headline portable credential for the agent card + leaderboard.

The ERC-8004 **identity is already minted** (Phase 1, agentId 147 against canonical IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e`). This phase is the **reputation layer only** — not identity. The user explicitly chose the full live loop over the roadmap's scope-cut "designed-view" (scope-cut line #2 is NOT taken).

In scope: follower-signed `giveFeedback` on realized closes, per-follower cost-basis tracking (by extending the Phase-2 reconciler), the `getSummary` read-helper, the feedback verifiability backing (URI + reproducible hash).
Out of scope (other phases): the actual card/leaderboard visuals and the drill-down UI (Phase 4); the real-product follower-wallet/session-key signing path (deferred); segmented per-pair/win-rate reputation reads (post-hackathon).
</domain>

<decisions>
## Implementation Decisions

### Scope
- **D-70:** Build the **full live ERC-8004 reputation accrual loop** (complete REQ-04). Scope-cut line #2 ("present reputation as a designed view") is explicitly NOT taken — the user wants real follower-driven accrual.

### Feedback Trigger (who signs, when)
- **D-71:** `giveFeedback` is signed with the **follower's** key so `msg.sender == follower` (ERC-8004 attributes feedback to `msg.sender`; there is no "from" param). **Never** the source's key, and **never** a Sequa "attestor" address — the follower address is the required signer (DEC-004 self-feedback-impossible). The demo automates this because Sequa holds the throwaway demo-follower keys.
- **D-72:** Feedback fires on **position CLOSE** (a realized buy→sell round-trip), tied to a real on-chain `TradeMirrored` — not on the BUY leg, not per-leg. Reputation accrues only from actual completed mirror trades with realized P&L.
- **D-73:** `giveFeedback` is **idempotent / guarded against double-submission per `(follower, position)`** — a retry or double-fire must not inflate reputation with duplicate feedback for the same closed round-trip.
- **D-74:** **Multi-follower provenance is mandatory** — use the *distinct* demo-follower keys so `getSummary` aggregates feedback from multiple distinct follower addresses. All feedback from one repeated signer would be "attestor in disguise" and is disallowed.
- **D-75:** **Document the production path honestly** in code comments AND the writeup: in production the follower signs `giveFeedback` via their own wallet (Phase-4 UI) or an authorized session key; the demo automates it with held demo-follower keys; **the on-chain attribution (`msg.sender == follower`) is identical either way**. State this plainly — the honest framing is what makes the automation acceptable to judges.
- **D-76:** Demo-follower key hygiene: fresh, throwaway, funded only for gas, never reused on mainnet. Sequa holding them is a demo convenience, not a custody claim.

### What Reputation Encodes (the feedback value)
- **D-77:** `value` (int128) = the **follower's REALIZED signed pnlBps** on the round-trip close: `(exit proceeds vs entry cost)` in basis points, **net of fees/slippage**, computed from the follower's **actual mirrored execution prices** (not the source's). This is the honest "did copying this source actually make money" number.
- **D-78:** **Negatives are allowed and required** — losing trades produce negative `pnlBps`. `getSummary` must aggregate **signed** values so losers genuinely drag an agent's reputation down. A reputation that can only go up is dishonest; the ability to record losses is what makes positive reputation meaningful.
- **D-79:** For **partial fills / positions closed across multiple sells**, compute realized `pnlBps` against the **weighted entry** for the portion closed, so multi-leg exits still produce honest per-portion realized returns.
- **D-80:** **Cost-basis tracking reuses the Phase-2 reconciler.** Extend `agent/scripts/reconcile.ts` (which already pairs each follower's mirrored swaps to source signals) to track each follower's per-position entry cost-basis, so on close it computes exit-vs-entry. Do NOT build a parallel ledger.
- **D-81:** Edge case: a position opened but not closed before the demo ends produces **no feedback** (unrealized P&L must not accrue — correct). Therefore the **demo MUST include at least one full open→close round-trip per source** so reputation visibly accrues on camera.

### Composite Reputation Display (read path Phase 3 exposes; visuals are Phase 4)
- **D-82:** The **`getSummary` aggregate** (signed realized pnlBps across N followers) is the **single headline reputation credential** on the agent card and leaderboard — the sortable, comparable, verifiable number.
- **D-83:** `SourceRegistry.performance` and **follower count** are shown as **supporting context, visually subordinate, NOT blended** into the headline. **No weighting formula** — the absence of an arbitrary composite is a feature; it keeps the number verifiable.
- **D-84:** The Phase-3 read-helper returns these as **distinct values** (`getSummary` aggregate, `performance`, follower count) so Phase 4 can render the hierarchy. Do NOT pre-combine them in the read path.
- **D-85:** **Leaderboard primary sort = the `getSummary` headline (realized pnlBps).** Follower count may be a secondary sort option but never the primary ranking — ranking by popularity over performance inverts the product's point.
- **D-86:** Show **N** (the follower count behind the aggregate) alongside the headline — sample size is part of the credential's trustworthiness (`+X%` from 50 followers reads more credible than from 1). Label the headline "verified on-chain via ERC-8004" and make its checkability visible.

### Feedback Verifiability (feedbackURI + feedbackHash)
- **D-87:** Populate **`feedbackURI`** to point at the auditable round-trip record: the Phase-1 thesis-store JSON entry and/or a pointer to the on-chain mirror BUY + close SELL tx pair for that realized position. **Reuse the existing thesis store** (`agent/src/store/thesisStore.ts`); do not build a new backing store. The URI target **must be publicly fetchable** for the demo (the thesis store must be hosted publicly, not localhost) — an auditable-backing claim with an unreachable URI is as weak as an empty one.
- **D-88:** Set **`feedbackHash` = `keccak256` of the canonical payload** `(follower, sourceId, signalId, realized pnlBps, BUY tx hash, SELL tx hash)`. **Fix the field ordering and serialization** so the hash is reproducible — anyone recomputing it from the on-chain data MUST get the same hash (same canonical-serialization discipline as the user's external **Touchstone `reasoningHash`** pattern; a verifier recomputes it). The hash binds the reputation point to a specific, un-alterable on-chain trade.
- **D-89:** Reputation is **drillable** — the card/leaderboard credential leads to its backing trades (Phase-4 UI; Phase 3 supplies the links + data). **Verify the chain end-to-end once:** take one reputation point, follow its `feedbackURI` to the round-trip record, recompute `feedbackHash` from the on-chain txs, and confirm it matches the stored hash — proving the backing chain closes.

### Tags + getSummary Filtering
- **D-90:** Read via a **flat `getSummary(agentId, [followers], "copy-trade", "settled")`** returning the single aggregate (`count` = realized round-trips fed back, `summaryValue` = aggregate signed pnlBps). The **same read-helper** that feeds the card produces one query → one number + count + N followers (consistent with D-82/D-86).
- **D-91:** Still **emit `tag1="copy-trade"`, `tag2="settled"`** on every `giveFeedback` even though the demo reads flat — the tags are nearly free to write and keep the door open for segmented reads post-hackathon with no data migration. Skip the segmented *query* path, not the tags. Do NOT build win-rate or per-pair read helpers for the demo (the signed aggregate already encodes winners-vs-losers; per-pair has no data with one source).

### Claude's Discretion
- Exact `valueDecimals` encoding for `pnlBps`, the precise `giveFeedback` ABI wiring, the idempotency-guard storage mechanism, and the canonical-payload serialization format are implementation details for research/planning — constrained by the decisions above (reproducible hash D-88, signed int128 D-78).
- Whether `feedbackURI` is the thesis-store URL, an on-chain tx pointer, or both (D-87 allows either/both) — pick whichever is most robustly fetchable for the live demo.
</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### ERC-8004 surface + locked decisions
- `src/interfaces/IReputationRegistry.sol` — the `giveFeedback` / `getSummary` minimum surface (DEC-005); canonical Mantle Sepolia `ReputationRegistry 0x8004B663056A597Dffe9eCcC1965A193B7388713`.
- `src/interfaces/IIdentityRegistry.sol` — `register`/`getAgentWallet`/`ownerOf`; canonical IdentityRegistry `0x8004A818BFB912233c491871b3d84c89A494BD9e` (identity already minted, agentId 147).
- `.planning/intel/decisions.md` — DEC-004 (canonical Mantle ERC-8004 deployments; skip ValidationRegistry; self-feedback impossible by construction) and DEC-005 (minimum interface surface).

### Phase scope + requirements
- `.planning/ROADMAP.md` §"Phase 3: ERC-8004 + reputation" — goal, the 4 success criteria, and scope-cut line #2 (NOT taken).
- `.planning/REQUIREMENTS.md` — REQ-04 (acceptance criteria), REQ-07/REQ-08 (the leaderboard + agent-card read paths this feeds).

### Reusable code (extend, don't rebuild)
- `agent/scripts/reconcile.ts` — Phase-2 source-vs-follower reconciler (`classifyFollowerSwaps` + `fetchOperatorSwaps`); EXTEND for per-follower per-position entry cost-basis + realized pnlBps on close (D-80).
- `agent/src/store/thesisStore.ts` — Phase-1 thesis store; the `feedbackURI` backing target (D-87).
- `agent/scripts/registerIdentity.ts` + `agent/src/chain/{abis,clients,recordSignal}.ts` — Phase-1 ERC-8004 chain layer + follower/relayer client patterns to extend with the ReputationRegistry ABI and the follower-signed `giveFeedback` path.
- `agent/scripts/setupFollowers.ts` + `agent/.env` (`FOLLOWER_1/2_PRIVATE_KEY`/`_ADDRESS`) — the distinct demo-follower signers (D-71/D-74).

### External pattern (user-referenced; no local path)
- **Touchstone `reasoningHash`** — canonical-serialization discipline for reproducible, verifier-recomputable hashes. Apply the same discipline to `feedbackHash` (D-88). Not present in this repo; carried in by the user from a sibling project.
</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- **Phase-2 reconciler** (`reconcile.ts`): already pairs each follower's settled swaps to source signals via `fetchOperatorSwaps(recipient=follower)` + `scaleBuyAmount`/`matchKey`. Extending it for entry cost-basis is the path of least resistance for realized pnlBps (D-80).
- **Thesis store** (`thesisStore.ts`): already writes `theses/<agentId>/<signalId>.json` and debounce-pushes to GitHub — a ready, publicly-hostable `feedbackURI` backing (D-87).
- **Phase-1 chain layer** (`abis.ts`/`clients.ts`/`recordSignal.ts`): ABIs, the relayer + follower client patterns, and `waitForReceipt` — extend with the ReputationRegistry ABI and a follower-key-signed write path.
- **agentId 147** minted in Phase 1; `FollowRegistry.followersOf(147)` returns the demo follower addresses for the `getSummary` `clientAddresses[]`.

### Established Patterns
- **One-process-per-key (D-53)**: the engine signs with the relayer key; feedback must be a separate signer context using each follower's key — mind nonce isolation, never run two processes on the same key.
- **Single source of truth (`addresses.json`)**: the canonical ERC-8004 registry addresses + agentId are read at runtime; add the ReputationRegistry address there.
- **Verifiable-or-it-didn't-happen**: every reputation point must trace to on-chain txs (D-87/D-88) — consistent with the Phase-1/2 reconcile gates.

### Integration Points
- New feedback path hooks into the engine's settlement step: when a mirrored SELL closes a follower position, compute realized pnlBps (extended reconciler) → sign `giveFeedback` with that follower's key → write `feedbackURI`/`feedbackHash`.
- The `getSummary` read-helper is consumed by the Phase-4 leaderboard + agent card (REQ-07/08).
</code_context>

<specifics>
## Specific Ideas

- "Proof, not screenshots" made tangible on the hero asset: the reputation credential is **drillable** to its backing on-chain trades, and the `feedbackHash` is **recomputable by a judge** from on-chain data (D-88/D-89). Worth showing on camera.
- The honest demo framing ("the follower signs; in production it's their wallet, here it's a held demo key, the attribution is identical") is itself a selling point to compliance-aware judges — state it plainly (D-75).
- Reputation that can go **down** (signed pnlBps, D-78) is the credibility differentiator vs vanity "up-only" scores.
</specifics>

<deferred>
## Deferred Ideas

- **Real-product follower-signed feedback** (the follower's own wallet signature or an authorized session key, replacing the held demo keys) — Phase 4 / post-hackathon. Attribution is identical (D-75), so no on-chain change.
- **Segmented reputation reads** (per-pair, win-rate) — post-hackathon; the `tag1/tag2` are emitted now (D-91) so this needs no data migration. Per-pair is the first segmentation worth adding (real product value), not win-rate.
- **The reputation drill-down UI** (tap credential → backing trades) — Phase-4 frontend; Phase 3 supplies the links + data (D-89).
- None of the above are scope creep into Phase 3 — they are downstream surfaces this phase's data feeds.
</deferred>

---

*Phase: 3-ERC-8004 + reputation*
*Context gathered: 2026-06-14*
