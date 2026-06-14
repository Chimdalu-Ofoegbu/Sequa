// chain/reputation.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  THE one genuinely-new signing path of Phase 3 — the single home for the reputation accrual loop's
//  three composable pieces:
//    1. feedbackHash (D-88)        — the reproducible keccak commitment binding a reputation point to a
//                                    specific, un-alterable on-chain trade. ONE definition so the writer
//                                    (giveFeedback below) and the D-89 verifier (03-06) import the SAME
//                                    schema/function — the "same code, not reimplemented" discipline.
//    2. giveFeedback (D-71/90/91)  — the FOLLOWER-signed write (msg.sender == follower, the credential's
//                                    whole trust story). Self-feedback-guarded BEFORE send, tag/decimal-
//                                    pinned, bounded by the ONE waitForReceipt helper.
//    3. getReputationSummary       — the REQ-07/REQ-08 read-path deliverable (D-82/D-84/D-85/D-90). One
//      (D-82/84/85/90)               call → the headline credential + supporting values returned DISTINCT
//                                    (never blended), empty-followers-guarded.
//
//  W2 / DEC-004 discipline: NO ReputationRegistry / FollowRegistry address literal lives here — they are
//  read at runtime from addresses.json via requireReputationRegistry / requireFollowRegistry. The ONE
//  protocol address read as a constant is the canonical, immutable ERC-8004 IdentityRegistry (DEC-004),
//  mirroring registerIdentity.ts — it is needed only for the self-feedback ownerOf() read.
//
//  Production path (D-75 honest framing): the follower signs giveFeedback via their own wallet (the
//  Phase-4 UI) or an authorized session key. The demo automates it with held throwaway follower keys
//  (D-76). The on-chain attribution (msg.sender == follower) is IDENTICAL either way. NEVER log a key (V7).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import {
  keccak256,
  encodeAbiParameters,
  getAddress,
  type Address,
  type Account,
  type PublicClient,
  type WalletClient,
} from 'viem';
import {
  type RuntimeAddresses,
  requireReputationRegistry,
  requireFollowRegistry,
} from './clients';
import { reputationRegistryAbi, followRegistryAbi, identityRegistryAbi } from './abis';
import { waitForReceipt } from './recordSignal';

/**
 * valueDecimals for the int128 feedback `value` (D-77/D-90/Pitfall 6). The ReputationRegistry stores
 * `value` at this fixed-point scale; bps and 1e-4 fixed-point coincide numerically, so the raw SIGNED
 * realizedPnlBps integer IS the on-chain `value` verbatim (no scaling games). Pinned as a constant.
 */
export const VALUE_DECIMALS = 4;

/**
 * FEEDBACK_HASH_SCHEMA (D-88) — the canonical feedbackHash field order + types, VERBATIM from
 * 03-RESEARCH Pattern 2 and byte-identical to the schema reputation.test.ts recomputes independently.
 *
 * FIELD ORDER IS LOAD-BEARING: it is the reproducibility contract (D-88/D-89). Any verifier recomputing
 * the hash from on-chain data (a judge running keccak256(encodeAbiParameters(SCHEMA, ...)) over
 * (follower, 147, signalId, pnlBps, buyTx, sellTx)) MUST get the identical hash — so this schema lives in
 * ONE place and the D-89 verifier (03-06) imports THIS definition rather than redeclaring it.
 */
export const FEEDBACK_HASH_SCHEMA = [
  { name: 'follower', type: 'address' },
  { name: 'sourceId', type: 'uint256' },
  { name: 'signalId', type: 'uint256' }, // the CLOSE-SELL signalId (D-73 positionKey component)
  { name: 'realizedPnlBps', type: 'int256' }, // SIGNED — a negative pnl flips the hash (D-78)
  { name: 'buyTx', type: 'bytes32' }, // the mirror BUY tx hash (32 bytes)
  { name: 'sellTx', type: 'bytes32' }, // the close SELL tx hash (32 bytes)
] as const;

/** The structured input to feedbackHash — the canonical round-trip tuple bound by the commitment. */
export interface FeedbackHashInput {
  follower: `0x${string}`;
  sourceId: bigint;
  signalId: bigint;
  realizedPnlBps: bigint;
  buyTx: `0x${string}`;
  sellTx: `0x${string}`;
}

/** A 32-byte hex string is 0x + 64 hex chars = 66 chars. The two tx-hash fields must satisfy this. */
function assertBytes32(label: string, value: string): void {
  if (typeof value !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(
      `feedbackHash: ${label} must be a 32-byte hex string (0x + 64 hex chars); got "${value}" (V5 input validation)`,
    );
  }
}

/**
 * feedbackHash (D-88) — the reproducible canonical commitment:
 *   keccak256(encodeAbiParameters(FEEDBACK_HASH_SCHEMA, [follower, sourceId, signalId, realizedPnlBps, buyTx, sellTx]))
 *
 * Identical inputs → identical hash (reproducible); any field change → a different hash
 * (collision-resistant); a sign flip on realizedPnlBps changes it (signed int256 encoding, D-78). The
 * output equals what ANY verifier recomputes with the same schema — that equality is the whole point
 * (T-03-02). Validates the two tx hashes are 32-byte hex BEFORE hashing (V5) so a malformed leg can never
 * silently produce a junk-but-stable hash.
 */
export function feedbackHash(p: FeedbackHashInput): `0x${string}` {
  assertBytes32('buyTx', p.buyTx);
  assertBytes32('sellTx', p.sellTx);
  return keccak256(
    encodeAbiParameters(FEEDBACK_HASH_SCHEMA, [
      p.follower,
      p.sourceId,
      p.signalId,
      p.realizedPnlBps,
      p.buyTx,
      p.sellTx,
    ]),
  );
}

/**
 * The DISTINCT (never blended, D-84) shape getReputationSummary returns:
 *   - summaryValue — the headline credential: the MEAN realized pnlBps across the N settled round-trips
 *     (the live getSummary returns sum/count, Pitfall 3 — NOT a sum). This is the Phase-4 leaderboard's
 *     PRIMARY sort key (D-85), never the follower count.
 *   - count        — how many feedback entries the registry aggregated.
 *   - decimals     — the value's fixed-point scale (VALUE_DECIMALS for the empty path).
 *   - followerCount — N = followersOf(147).length (D-86); shown alongside, kept separate from the headline.
 */
export interface ReputationSummary {
  count: bigint;
  summaryValue: bigint;
  decimals: number;
  followerCount: number;
}

/**
 * getReputationSummary (D-82/D-84/D-85/D-90) — the REQ-07/REQ-08 read-path deliverable. Reads
 * getSummary(agentId, followersOf(agentId), 'copy-trade', 'settled') and returns its values DISTINCT.
 *
 *  EMPTY-FOLLOWERS GUARD (Pitfall 2 / 03-ADR-clientAddresses): an EMPTY clientAddresses[] REVERTS
 *  "clientAddresses required" (VERIFIED live). So when followersOf(agentId) is empty we return zeros
 *  WITHOUT calling getSummary — never `args: [..., [], ...]`. Otherwise we pass [...followers] (the
 *  Sybil-resistance allowlist, never []).
 *
 *  summaryValue is the MEAN realized pnlBps (sum/count, Pitfall 3) — Phase-4 copy MUST label it "average
 *  across N trades", never "total", and the leaderboard sorts on it PRIMARY (D-85), showing N =
 *  followerCount (D-86). The four values are returned un-combined so the caller renders the hierarchy.
 */
export async function getReputationSummary(
  pub: PublicClient,
  addrs: RuntimeAddresses,
  agentId: bigint,
): Promise<ReputationSummary> {
  const followRegistry = requireFollowRegistry(addrs);
  const followers = (await pub.readContract({
    address: followRegistry,
    abi: followRegistryAbi,
    functionName: 'followersOf',
    args: [agentId],
  })) as readonly Address[];

  // Empty followers → return zeros WITHOUT calling getSummary (empty array reverts "clientAddresses
  // required", Pitfall 2). The headline is honestly zero until at least one follower exists.
  if (followers.length === 0) {
    return { count: 0n, summaryValue: 0n, decimals: VALUE_DECIMALS, followerCount: 0 };
  }

  const reputationRegistry = requireReputationRegistry(addrs);
  const [count, summaryValue, decimals] = (await pub.readContract({
    address: reputationRegistry,
    abi: reputationRegistryAbi,
    functionName: 'getSummary',
    args: [agentId, [...followers], 'copy-trade', 'settled'],
  })) as [bigint, bigint, number];

  // DISTINCT (D-84): summaryValue is the MEAN (Pitfall 3) and the leaderboard PRIMARY sort key (D-85),
  // returned alongside count + N = followerCount (D-86), never pre-combined.
  return { count, summaryValue, decimals: Number(decimals), followerCount: followers.length };
}
