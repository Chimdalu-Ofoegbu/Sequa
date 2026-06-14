# Phase 3: ERC-8004 + reputation - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-06-14
**Phase:** 3-ERC-8004 + reputation
**Areas discussed:** Scope depth, Feedback trigger, Value encoding, Composite reputation display, Feedback verifiability, Tags + getSummary filtering

---

## Scope Depth (gating decision)

| Option | Description | Selected |
|--------|-------------|----------|
| Minimal designed-view | Reputation reads on-chain performance + follower count; identity stays minted; no live giveFeedback loop (roadmap scope-cut line #2). Smallest phase. | |
| Full live accrual loop | Follower-driven giveFeedback on every settled trade + getSummary read helpers. Complete REQ-04. | ✓ |
| Defer P3 → jump to Phase 4 | Skip a dedicated reputation phase; reputation as a designed-view inside the frontend. | |

**User's choice:** Full live accrual loop.
**Notes:** Chosen despite ~1-day deadline pressure and Phase 3 being the designated scope-cut absorber. The user wants the complete REQ-04 with real ERC-8004 reputation accrual.

---

## Feedback Trigger (who signs, when)

| Option | Description | Selected |
|--------|-------------|----------|
| Engine signs as follower | Engine submits giveFeedback signed with the follower's key (Sequa-held demo keys); msg.sender = follower; automatable; honest production-path framing. | ✓ |
| Follower signs in the UI | Follower's wallet signs each feedback via Phase-4 UI; more trustless but couples to Phase 4 + manual per-trade taps. | |
| Dedicated attestor address | One Sequa attestor EOA submits all feedback; simplest but weaker trust signal / borderline self-feedback. | |

**User's choice:** Engine signs as follower.
**Notes (verbatim from user):** Never sign with the source's key or an attestor. Trigger off the settled mirror event (real TradeMirrored). Document the production path (follower's own wallet / session key) explicitly in code + writeup — on-chain attribution is identical; the honest framing is what makes the automation acceptable to judges. getSummary must aggregate across *distinct* follower addresses (multi-follower provenance, not one repeated signer = Option 3 in disguise). Demo follower keys: fresh, throwaway, gas-only, never mainnet-reused. giveFeedback idempotent/guarded against double-submission per (follower, trade).

---

## Value Encoding (what reputation means)

| Option | Description | Selected |
|--------|-------------|----------|
| Realized pnlBps on close | Fires on a mirrored SELL closing a position; value = follower's realized pnlBps; per-follower entry tracking via the Phase-2 reconciler. | ✓ |
| Source-move passthrough | Fires on every TradeMirrored; value = the source's move; no per-follower cost basis. | |
| Activity / fidelity signal | Fires on every TradeMirrored; value = +1 per faithful mirror; reputation = activity, not P&L. | |

**User's choice:** Realized pnlBps on close.
**Notes (verbatim from user):** Fire only on close (realized round-trip), not BUY, not per-leg. value = follower's realized pnlBps net of fees/slippage, from the follower's actual execution prices (not the source's). int128 sign handled correctly — negatives allowed; getSummary aggregates signed values so losers drag reputation down (up-only is dishonest). Extend the Phase-2 reconciler for entry cost-basis; no parallel ledger. Partial/multi-sell closes → realized pnlBps vs weighted entry for the portion closed. Open-but-unclosed at demo end → no feedback (correct); ensure the demo includes ≥1 full open→close per source.

---

## Composite Reputation Display

| Option | Description | Selected |
|--------|-------------|----------|
| getSummary as the credential | getSummary aggregate is the single headline; performance + follower count as subordinate supporting context; no blend. | ✓ |
| Blended composite score | Combine all three into one computed rating (arbitrary weighting). | |
| Three separate stats | Show all three side-by-side, no headline. | |

**User's choice:** getSummary as the credential.
**Notes (verbatim from user):** Single headline = getSummary signed realized pnlBps across N followers (sortable/comparable/verifiable). performance + follower count subordinate, not blended; no weighting formula (absence of blend keeps it verifiable). Read-helper returns distinct values; don't pre-combine. Label "verified on-chain via ERC-8004"; make checkability visible. Leaderboard primary sort = the headline; follower count secondary only (ranking by popularity inverts the point). Show N alongside the headline (sample size = trustworthiness).

---

## Feedback Verifiability (feedbackURI + feedbackHash)

| Option | Description | Selected |
|--------|-------------|----------|
| Link to backing | feedbackURI → thesis-store/tx-pair record; feedbackHash = keccak of canonical payload; auditable + reproducible. | ✓ |
| Minimal (empty URI / 0 hash) | Skip the URI/hash. Simpler, loses the auditable angle. | |

**User's choice:** Link to backing.
**Notes (verbatim from user):** feedbackURI → Phase-1 thesis store JSON and/or pointer to the mirror BUY + close SELL tx pair (reuse thesis store, no new store). feedbackHash = keccak256(follower, sourceId, signalId, realized pnlBps, BUY tx, SELL tx) with fixed field ordering/serialization → reproducible by any verifier (Touchstone reasoningHash discipline). URI must be publicly fetchable (not localhost). Make the credential drillable (tap → backing trades). Verify the chain end-to-end once (follow URI, recompute hash, confirm match).

---

## Tags + getSummary Filtering

| Option | Description | Selected |
|--------|-------------|----------|
| Flat, one tag pair | tag1='copy-trade', tag2='settled'; one flat getSummary aggregate. | ✓ |
| Segment by outcome/pair | Extra tags for win-rate or per-pair reputation; more granular, more complex. | |

**User's choice:** Flat, one tag pair.
**Notes (verbatim from user):** Flat getSummary(agentId, [followers], 'copy-trade', 'settled') → count + aggregate signed pnlBps. Still emit tag1/tag2 (nearly free; keeps segmented reads open post-hackathon, no migration) — skip the segmented query path, not the tags. No win-rate/per-pair helpers for the demo. Same read-helper feeds the card. Post-hackathon, per-pair is the first segmentation worth adding, not win-rate.

## Claude's Discretion

- Exact `valueDecimals` encoding, the `giveFeedback` ABI wiring, the idempotency-guard storage, and the canonical-payload serialization format (constrained by the reproducible-hash and signed-int128 decisions).
- Whether `feedbackURI` is the thesis-store URL, an on-chain tx pointer, or both — pick the most robustly fetchable for the live demo.

## Deferred Ideas

- Real-product follower-signed feedback (wallet sig / session key) — Phase 4 / post-hackathon (attribution identical).
- Segmented reputation reads (per-pair first, then win-rate) — post-hackathon (tags emitted now, no migration needed).
- Reputation drill-down UI — Phase-4 frontend (Phase 3 supplies links + data).
