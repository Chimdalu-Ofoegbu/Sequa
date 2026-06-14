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

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  THE follower-signed giveFeedback write (D-71/D-90/D-91) — the one new signing path of Phase 3.
//
//  PRODUCTION PATH (D-75 honest framing): the follower signs giveFeedback via their own wallet (Phase-4
//  UI) or an authorized session key. The demo automates it with held throwaway follower keys (D-76). The
//  on-chain attribution (msg.sender == follower) is IDENTICAL either way.
// ════════════════════════════════════════════════════════════════════════════════════════════════

/** tag1 (D-91) — the action class. getReputationSummary aggregates over exactly this tag pair. */
export const FEEDBACK_TAG1 = 'copy-trade';
/** tag2 (D-91) — the lifecycle state: only SETTLED (realized) round-trips earn feedback (D-80/D-81). */
export const FEEDBACK_TAG2 = 'settled';
/**
 * endpoint (D-90, research Open Q3) — a STABLE constant URN. Low-stakes; pinned for reproducibility so a
 * verifier sees the identical endpoint on every NewFeedback for agent 147.
 */
export const FEEDBACK_ENDPOINT = 'sequa://copy-trade/147';

/**
 * The canonical, IMMUTABLE ERC-8004 IdentityRegistry (DEC-004) — the ONE protocol address read as a
 * constant here (mirroring registerIdentity.ts), needed only for the self-feedback ownerOf() read. It is
 * not in addresses.json's venue/registry set; it is the fixed canonical Mantle Sepolia deployment.
 */
const IDENTITY_REGISTRY: Address = getAddress('0x8004A818BFB912233c491871b3d84c89A494BD9e');

/**
 * assertFollowerNotSelf (Pitfall 1 / D-71, T-03-11) — fail FAST off-chain before sending giveFeedback if
 * the signer is the agent owner. The registry's on-chain `isAuthorizedOrOwner` guard reverts
 * "Self-feedback not allowed" for the owner / an approved address / an operator; this off-chain check
 * gives a clear error for the owner case rather than burning gas on a guaranteed revert.
 *
 * Reads ownerOf(agentId) via identityRegistryAbi and throws if getAddress(signer) === getAddress(owner).
 * The approved-address case is best-effort here — the on-chain isAuthorizedOrOwner guard is the backstop;
 * the demo-follower keys are distinct EOAs, none of them owner/approved (research A2).
 */
export async function assertFollowerNotSelf(
  pub: PublicClient,
  identityRegistry: Address,
  agentId: bigint,
  signer: Address,
): Promise<void> {
  const owner = (await pub.readContract({
    address: identityRegistry,
    abi: identityRegistryAbi,
    functionName: 'ownerOf',
    args: [agentId],
  })) as Address;
  if (getAddress(signer) === getAddress(owner)) {
    throw new Error(
      'giveFeedback signer is the agent owner — would revert "Self-feedback not allowed" (Pitfall 1/D-71)',
    );
  }
}

/** The arguments the follower-signed giveFeedback write needs — every address originates from addresses.json. */
export interface GiveFeedbackArgs {
  pub: PublicClient;
  wallet: WalletClient;
  /** The FOLLOWER account (signer) — msg.sender == follower is the credential's trust root (D-71). */
  signer: Account;
  addrs: RuntimeAddresses;
  agentId: bigint;
  /** The SIGNED realized pnlBps == the int128 `value` at VALUE_DECIMALS=4 (D-77 — verbatim, no scaling). */
  realizedPnlBps: bigint;
  /** A publicly-fetchable feedbackURI (D-87 — the already-public thesis store, never localhost). */
  feedbackURI: string;
  /** The reproducible D-88 commitment from feedbackHash(...) — binds this point to the on-chain trade. */
  feedbackHash: `0x${string}`;
}

/**
 * giveFeedback (D-71/D-90/D-91) — the follower-signed reputation write. Signs
 * ReputationRegistry.giveFeedback with the FOLLOWER account so the emitted NewFeedback.clientAddress ==
 * msg.sender == the follower (the whole trust story). Tag/decimal-pinned (tag1='copy-trade',
 * tag2='settled', valueDecimals=4), self-feedback-guarded BEFORE send (Pitfall 1), and bounded by the
 * ONE waitForReceipt helper so a stuck tx rejects rather than wedging the caller (Pitfall 5 / T-03-14).
 *
 * The caller (03-06 runbook) checks the feedbackGuard BEFORE calling this and records markFedBack AFTER
 * the returned hash's receipt — this function does the single un-deduped on-chain write.
 *
 * NEVER logs the private key (V7). Returns the giveFeedback tx hash.
 */
export async function giveFeedback(args: GiveFeedbackArgs): Promise<`0x${string}`> {
  // V5 / Pitfall 6 sanity band: clamp the signed pnlBps to ±1000% (±100000 bps) — far inside the on-chain
  // ±1e38 bound. A value outside this band is almost certainly a decimals-off bug, not a real return.
  if (args.realizedPnlBps < -100000n || args.realizedPnlBps > 100000n) {
    throw new Error(
      'realizedPnlBps outside the ±1000% sanity band — likely a decimals bug (Pitfall 6)',
    );
  }

  const reputationRegistry = requireReputationRegistry(args.addrs);

  // Self-feedback guard (Pitfall 1/D-71): the signer must NOT be the agent owner. Read ownerOf(147) via
  // the canonical IdentityRegistry (DEC-004) and throw BEFORE sending — never burn gas on a guaranteed
  // "Self-feedback not allowed" revert.
  await assertFollowerNotSelf(args.pub, IDENTITY_REGISTRY, args.agentId, args.signer.address);

  // The follower-signed write. args order is the reputationRegistryAbi giveFeedback order:
  // [agentId, value(=realizedPnlBps int128), valueDecimals(=4), tag1, tag2, endpoint, feedbackURI, feedbackHash].
  const hash = await args.wallet.writeContract({
    address: reputationRegistry,
    abi: reputationRegistryAbi,
    functionName: 'giveFeedback',
    args: [
      args.agentId,
      args.realizedPnlBps,
      VALUE_DECIMALS,
      FEEDBACK_TAG1,
      FEEDBACK_TAG2,
      FEEDBACK_ENDPOINT,
      args.feedbackURI,
      args.feedbackHash,
    ],
    account: args.signer,
    chain: args.wallet.chain,
  });

  // Bounded receipt wait (the ONE helper, Pitfall 5 / T-03-14) — a stuck giveFeedback rejects, never hangs.
  await waitForReceipt(args.pub, hash);
  return hash;
}
