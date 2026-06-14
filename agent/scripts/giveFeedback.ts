// scripts/giveFeedback.ts — THE SETTLEMENT-DRIVEN ERC-8004 FEEDBACK RUNBOOK (D-71/D-82/D-89, Plan 03-06).
//
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  The live, multi-follower, on-chain completion of REQ-04 — the FULL reputation accrual loop (D-70,
//  scope-cut #2 NOT taken). This script is pure COMPOSITION of the verified Phase-3 primitives
//  (03-02/03/04/05) — it re-derives NOTHING:
//
//    reconcile.ts (03-05)      → fetchRecordedSignals / fetchInvalidatedIds / fetchFollowerContexts /
//                                fetchOperatorSwaps / classifyFollowerSwaps → the live RealizedRecord[]
//    feedbackGuard.ts (03-03)  → hasFedBack (check-before-send) / markFedBack (record-after-receipt)
//    feedback.ts               → positionKey (the D-73 idempotency key per (follower, close-SELL))
//    reputation.ts (03-04)     → feedbackHash (D-88) / giveFeedback (follower-signed, D-71) /
//                                getReputationSummary (the D-82/D-86 headline read)
//    clients.ts (03-02)        → makeFollowerWalletClient(n) / followerAccount(n) — the FOLLOWER signer
//                                so msg.sender == follower (the credential's whole trust story, D-71)
//    thesisStore.ts            → writeThesis('147', signalId, …) → the publicly-fetchable feedbackURI
//                                backing (D-87, raw.githubusercontent.com — NEVER localhost)
//
//  THREE MODES via process.argv:
//    (default)   the SETTLEMENT HOOK: for each realized close NOT already in the guard, publish the
//                feedbackURI backing, compute the feedbackHash, sign giveFeedback from THAT follower's
//                key, then mark the guard. One giveFeedback per (follower, close-SELL signalId).
//    --summary   the headline read: getReputationSummary(147) → (count, MEAN pnlBps, decimals, N) +
//                the DISTINCT SourceRegistry.performance supporting value (NEVER blended — D-83/D-84).
//    --verify    the D-89 once-through: decode one on-chain NewFeedback, recompute the feedbackHash
//                from the live (follower, 147, signalId, pnlBps, buyTx, sellTx), assert it matches,
//                assert clientAddress != ownerOf(147) (D-71), and HTTP-GET the feedbackURI → 2xx (D-87).
//
//  THIS PERFORMS ON-CHAIN WRITES from funded follower EOAs (the default mode) — it is the LIVE/HUMAN
//  checkpoint runbook the Plan 03-06 gate runs, NOT part of the build/CI gate. Reads every address at
//  runtime from addresses.json (W2). The isEntry guard + lazy key reads mean importing this module (tsc/
//  vitest) NEVER touches a key or the chain. NEVER logs a private key (V7/T-03-24).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import 'dotenv/config'; // load agent/.env (FOLLOWER_*_PRIVATE_KEY) — this script doesn't import config.ts
import {
  decodeEventLog,
  getAbiItem,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem';
import {
  makePublicClient,
  loadAddresses,
  followerAccount,
  makeFollowerWalletClient,
  requireFollowRegistry,
  requireReputationRegistry,
  requireAgentId,
  requireSourceRegistry,
  type RuntimeAddresses,
} from '../src/chain/clients';
import { reputationRegistryAbi, identityRegistryAbi, sourceRegistryAbi, followRegistryAbi } from '../src/chain/abis';
import {
  feedbackHash,
  giveFeedback,
  getReputationSummary,
} from '../src/chain/reputation';
import { hasFedBack, markFedBack } from '../src/store/feedbackGuard';
import { positionKey } from '../src/engine/feedback';
import { writeThesis, parseOwnerRepo } from '../src/store/thesisStore';
import { SOURCE_BASELINE } from '../src/engine/engineConfig';
import {
  fetchRecordedSignals,
  fetchInvalidatedIds,
  fetchFollowerContexts,
  fetchOperatorSwaps,
  classifyFollowerSwaps,
  setReconcileUsdcLeg,
  type RealizedRecord,
} from './reconcile';
import { isEntry } from '../src/isEntry';

/**
 * The canonical, IMMUTABLE ERC-8004 IdentityRegistry (DEC-004) — the ONE protocol address read as a
 * constant here (mirroring reputation.ts / registerIdentity.ts), needed only for the ownerOf(147) read
 * the verify-flag uses for the D-71 attribution assertion. Not in addresses.json's venue/registry set.
 */
const IDENTITY_REGISTRY: Address = getAddress('0x8004A818BFB912233c491871b3d84c89A494BD9e');

/** The NewFeedback event item (for the verify-flag getLogs + decode). */
const newFeedbackEvent = getAbiItem({ abi: reputationRegistryAbi, name: 'NewFeedback' });

/** Default getLogs page size (mirrors reconcile.ts — the public Mantle RPC caps the range per request). */
const BLOCK_CHUNK = 9000n;

const AGENT_ID = 147n;

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  SHARED: resolve the live RealizedRecord[] across all followers (the SAME fetch sequence the
//  reconcile.ts main() uses — composed here, NOT reimplemented). Both the settlement hook and the
//  --verify path call this so they reason over the identical live realized closes.
// ════════════════════════════════════════════════════════════════════════════════════════════════

interface LiveContext {
  pub: PublicClient;
  addrs: RuntimeAddresses;
  fromBlock: bigint;
  latest: bigint;
}

/** Boot the read-only live context: addresses + public client + the deploy-block fromBlock guard. */
async function loadLiveContext(): Promise<LiveContext> {
  const addrs = loadAddresses();
  // Pin the USDC leg the follower classifier uses for BUY/SELL direction (from addresses.json, D-50).
  setReconcileUsdcLeg(addrs.tokens.usdc);
  const pub = makePublicClient();

  // DEFAULT fromBlock = the SourceRegistry deploy block (NOT 0 — scanning from genesis times out on the
  // public Mantle RPC; no registry events exist before this block). RECONCILE_FROM_BLOCK overrides.
  const deployBlock = addrs.sourceRegistryDeployBlock;
  if (deployBlock === undefined && process.env.RECONCILE_FROM_BLOCK === undefined) {
    throw new Error(
      'addresses.json has no `sourceRegistryDeployBlock` and RECONCILE_FROM_BLOCK is unset — refusing ' +
        'to scan from genesis (the read would time out on the public RPC).',
    );
  }
  const fromBlock = BigInt(process.env.RECONCILE_FROM_BLOCK ?? String(deployBlock));
  const latest = await pub.getBlockNumber();
  return { pub, addrs, fromBlock, latest };
}

/**
 * resolveRealizedRecords — reuse the reconcile fetch sequence to get the live RealizedRecord[] across
 * EVERY active follower (the same functions reconcile.ts main() calls): fetchRecordedSignals +
 * fetchInvalidatedIds over [deployBlock, latest], fetchFollowerContexts(followRegistry, 147), then per
 * follower fetchOperatorSwaps(recipient=follower) → classifyFollowerSwaps → collect report.realized.
 * No re-derivation — the classifier already computes the prorated weighted-entry signed realizedPnlBps.
 */
async function resolveRealizedRecords(ctx: LiveContext): Promise<RealizedRecord[]> {
  const { pub, addrs, fromBlock, latest } = ctx;
  const sourceRegistry = requireSourceRegistry(addrs);
  const followRegistry = requireFollowRegistry(addrs);
  const agentId = requireAgentId(addrs);

  const [signals, invalidatedIds] = await Promise.all([
    fetchRecordedSignals(pub, sourceRegistry, agentId, fromBlock, latest, BLOCK_CHUNK),
    fetchInvalidatedIds(pub, sourceRegistry, agentId, fromBlock, latest, BLOCK_CHUNK),
  ]);

  const followers = await fetchFollowerContexts(pub, followRegistry, agentId, SOURCE_BASELINE);

  const out: RealizedRecord[] = [];
  for (const f of followers) {
    // The follower's OWN settled swaps — REUSE fetchOperatorSwaps with recipient = the follower (D-60).
    // eslint-disable-next-line no-await-in-loop -- sequential per-follower reads (RPC range cap).
    const followerSwaps = await fetchOperatorSwaps(pub, addrs.pools, f.address, fromBlock, latest, BLOCK_CHUNK);
    const report = classifyFollowerSwaps(signals, invalidatedIds, followerSwaps, f);
    out.push(...report.realized);
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  FOLLOWER-INDEX MAP: match each RealizedRecord.follower (an on-chain address) to its local key INDEX
//  n so the runbook signs giveFeedback with the RIGHT follower key (msg.sender == that follower, D-71).
//  Derive each FOLLOWER_n account address (n=1..8 where the key is present) → a Map<addressLower, n>.
//  followerAccount(n) reads FOLLOWER_n_PRIVATE_KEY lazily; a key never logged (V7).
// ════════════════════════════════════════════════════════════════════════════════════════════════

function buildFollowerIndexMap(): Map<string, number> {
  const map = new Map<string, number>();
  for (let n = 1; n <= 8; n += 1) {
    if (!process.env[`FOLLOWER_${n}_PRIVATE_KEY`]) continue;
    const addr = followerAccount(n).address; // derives the address from the key — never prints the key
    map.set(addr.toLowerCase(), n);
  }
  return map;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  feedbackURI resolution (D-87): publish a publicly-fetchable per-close backing record, OR fall back
//  to a tx-pointer URI when publishing is disabled (no PAT). NEVER a localhost URI.
// ════════════════════════════════════════════════════════════════════════════════════════════════

/**
 * resolveFeedbackUri — publish a per-close backing record via writeThesis('147', signalId, …) so it
 * lands in the public sequa-agent repo (D-87), then return the raw.githubusercontent URL for
 * theses/147/<signalId>.json (owner/repo via parseOwnerRepo(THESIS_GIT_REMOTE)). If publishing is
 * disabled (no GITHUB_PAT / THESIS_GIT_REMOTE), fall back to a mantlescan tx-pointer for the sellTx
 * (D-87 permits a tx pointer — still publicly fetchable, never localhost). Logs which path was taken.
 *
 * NOTE on the agentId arg: writeThesis(agentId, …) takes a STRING — pass '147' (the literal string),
 * NEVER the numeric 147 (tsc enforces this).
 */
async function resolveFeedbackUri(record: RealizedRecord): Promise<string> {
  const remote = process.env.THESIS_GIT_REMOTE;
  const canPublish = Boolean(process.env.GITHUB_PAT && remote && process.env.THESIS_GIT_PUSH !== 'false');
  const parsed = remote ? parseOwnerRepo(remote) : null;

  if (canPublish && parsed) {
    const backing = JSON.stringify({
      kind: 'copy-trade-close',
      agentId: '147',
      follower: record.follower,
      signalId: record.signalId,
      realizedPnlBps: record.realizedPnlBps.toString(),
      buyTx: record.buyTx,
      sellTx: record.sellTx,
      entryUsdc: record.entryUsdc.toString(),
      exitUsdc: record.exitUsdc.toString(),
    });
    // writeThesis's agentId arg is a STRING — pass '147', not numeric 147 (tsc enforces).
    await writeThesis('147', record.signalId, backing);
    const uri = `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/main/theses/147/${record.signalId}.json`;
    console.log({ event: 'feedback_uri', mode: 'published', signalId: record.signalId, feedbackURI: uri });
    return uri;
  }

  // Fallback: a publicly-fetchable tx pointer (D-87 allows this) — the close SELL tx on the explorer.
  const uri = `https://sepolia.mantlescan.xyz/tx/${record.sellTx}`;
  console.log({ event: 'feedback_uri', mode: 'tx-pointer', signalId: record.signalId, feedbackURI: uri });
  return uri;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  MODE 1 (default): THE SETTLEMENT HOOK — guarded, follower-signed giveFeedback per realized close.
// ════════════════════════════════════════════════════════════════════════════════════════════════

async function runSettlementHook(): Promise<void> {
  const ctx = await loadLiveContext();
  const { pub, addrs } = ctx;
  const followRegistry = requireFollowRegistry(addrs);

  const records = await resolveRealizedRecords(ctx);
  const indexMap = buildFollowerIndexMap();

  // The on-chain follower allowlist (D-71 attribution assert) + the owner (must NEVER be the signer).
  const followers = (await pub.readContract({
    address: followRegistry,
    abi: followRegistryAbi,
    functionName: 'followersOf',
    args: [AGENT_ID],
  })) as readonly Address[];
  const followerSet = new Set(followers.map((a) => getAddress(a)));
  const owner = (await pub.readContract({
    address: IDENTITY_REGISTRY,
    abi: identityRegistryAbi,
    functionName: 'ownerOf',
    args: [AGENT_ID],
  })) as Address;

  console.log({ event: 'settlement_hook_start', realizedCloses: records.length, owner, knownFollowerKeys: indexMap.size });

  let given = 0;
  let skipped = 0;
  for (const record of records) {
    const positionId = positionKey(record.follower, BigInt(record.signalId));

    // (D-73) CHECK-BEFORE-SEND: a (follower, position) already fed back is suppressed (the registry has
    // no dedup; this guard is the ONLY thing preventing a re-run from inflating getSummary.count).
    if (hasFedBack(record.follower, positionId)) {
      skipped += 1;
      console.log({ event: 'feedback_skipped', follower: record.follower, signalId: record.signalId, reason: 'already fed back (D-73 idempotency guard)' });
      continue;
    }

    // Resolve the follower's local key index — we can only sign for a follower whose key we hold.
    const n = indexMap.get(record.follower.toLowerCase());
    if (n === undefined) {
      skipped += 1;
      console.log({ event: 'feedback_skipped', follower: record.follower, signalId: record.signalId, reason: 'no local FOLLOWER_n key for this follower — cannot sign on its behalf' });
      continue;
    }

    // (Pitfall 1 / D-71) ATTRIBUTION ASSERT: the signer address MUST equal the realized record's
    // follower, be in followersOf(147), and NOT be the owner — else giveFeedback would revert
    // "Self-feedback not allowed" or mis-attribute the credential. Throw a clear error rather than send.
    const signer = followerAccount(n);
    if (getAddress(signer.address) !== getAddress(record.follower)) {
      throw new Error(`follower-index map mismatch: FOLLOWER_${n} signs ${signer.address} but the realized record is for ${record.follower}`);
    }
    if (!followerSet.has(getAddress(signer.address))) {
      throw new Error(`signer ${signer.address} is not in followersOf(147) — it cannot give settled-copy-trade feedback (D-71)`);
    }
    if (getAddress(signer.address) === getAddress(owner)) {
      throw new Error(`signer ${signer.address} is ownerOf(147) — giveFeedback would revert "Self-feedback not allowed" (Pitfall 1/D-71)`);
    }

    // (D-87) feedbackURI: a publicly-fetchable backing record (published thesis or tx pointer).
    const feedbackURI = await resolveFeedbackUri(record);

    // (D-88) the reproducible commitment binding this point to the on-chain BUY+SELL round-trip.
    const hash = feedbackHash({
      follower: record.follower,
      sourceId: AGENT_ID,
      signalId: BigInt(record.signalId),
      realizedPnlBps: record.realizedPnlBps,
      buyTx: record.buyTx,
      sellTx: record.sellTx,
    });

    // (D-71) the FOLLOWER-signed write — msg.sender == follower (NewFeedback.clientAddress == follower).
    const wallet = makeFollowerWalletClient(n);
    const tx = await giveFeedback({
      pub,
      wallet,
      signer,
      addrs,
      agentId: AGENT_ID,
      realizedPnlBps: record.realizedPnlBps,
      feedbackURI,
      feedbackHash: hash,
    });

    // (D-73) RECORD-AFTER-RECEIPT: giveFeedback already awaited the receipt (bounded waitForReceipt),
    // so mark the guard now — a re-run reads this key and suppresses the duplicate feedback.
    markFedBack(record.follower, positionId, { feedbackTx: tx, feedbackHash: hash, ts: new Date().toISOString() });

    given += 1;
    console.log({
      event: 'feedback_given',
      follower: record.follower,
      signalId: record.signalId,
      realizedPnlBps: record.realizedPnlBps.toString(),
      feedbackTx: tx,
      feedbackHash: hash,
      feedbackURI,
    });
  }

  console.log({ event: 'settlement_hook_done', given, skipped, realizedCloses: records.length });
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  MODE 2 (--summary): THE HEADLINE READ — getReputationSummary + the DISTINCT performance value.
// ════════════════════════════════════════════════════════════════════════════════════════════════

async function runSummary(): Promise<void> {
  const ctx = await loadLiveContext();
  const { pub, addrs } = ctx;
  const sourceRegistry = requireSourceRegistry(addrs);

  // The headline credential (D-82/D-86): count = N round-trips, summaryValue = the MEAN realized pnlBps
  // (Pitfall 3 — NOT a sum), decimals = the fixed-point scale, followerCount = followersOf(147).length.
  const summary = await getReputationSummary(pub, addrs, AGENT_ID);

  // A DISTINCT supporting value (D-83/D-84 — NEVER blended into the headline): the SourceRegistry's
  // recorded signalCount + lastSignalAt. Shown alongside, kept separate from the reputation mean.
  const [signalCount, lastSignalAt] = (await pub.readContract({
    address: sourceRegistry,
    abi: sourceRegistryAbi,
    functionName: 'performance',
    args: [AGENT_ID],
  })) as [bigint, bigint];

  console.log({
    event: 'reputation_summary',
    count: summary.count.toString(),
    meanPnlBps: summary.summaryValue.toString(),
    decimals: summary.decimals,
    followerCount: summary.followerCount,
    note: 'AVERAGE realized pnlBps across N round-trips — verified on-chain via ERC-8004 (D-82/D-86)',
  });
  console.log({
    event: 'source_performance',
    signalCount: signalCount.toString(),
    lastSignalAt: lastSignalAt.toString(),
    note: 'DISTINCT supporting value (SourceRegistry.performance) — NOT blended into the reputation mean (D-83/D-84)',
  });
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  MODE 3 (--verify): THE D-89 ONCE-THROUGH — recompute one on-chain feedbackHash + fetch its URI.
// ════════════════════════════════════════════════════════════════════════════════════════════════

async function runVerify(): Promise<void> {
  const ctx = await loadLiveContext();
  const { pub, addrs, fromBlock, latest } = ctx;
  const reputationRegistry = requireReputationRegistry(addrs);

  // Take the FIRST on-chain NewFeedback(147, …) over [deployBlock, latest] (chunked — RPC range cap).
  const logs = await getLogsChunkedLocal(pub, reputationRegistry, fromBlock, latest);
  if (logs.length === 0) {
    throw new Error('no NewFeedback(147) events on-chain yet — run the settlement hook (npm run feedback) first');
  }
  const first = logs[0]!;
  const parsed = decodeEventLog({ abi: reputationRegistryAbi, data: first.data, topics: first.topics as [Hex, ...Hex[]] });
  if (parsed.eventName !== 'NewFeedback') throw new Error('decoded a non-NewFeedback log (unexpected)');
  const args = parsed.args as { clientAddress: Address; value: bigint; feedbackURI: string; feedbackHash: `0x${string}` };

  const clientAddress = getAddress(args.clientAddress);
  const onChainHash = args.feedbackHash;
  const feedbackURI = args.feedbackURI;

  // (D-71) attribution: the on-chain clientAddress (== msg.sender) must NOT be ownerOf(147).
  const owner = (await pub.readContract({
    address: IDENTITY_REGISTRY,
    abi: identityRegistryAbi,
    functionName: 'ownerOf',
    args: [AGENT_ID],
  })) as Address;
  if (getAddress(owner) === clientAddress) {
    throw new Error(`verify FAILED: NewFeedback.clientAddress == ownerOf(147) (${clientAddress}) — self-feedback, D-71 violated`);
  }

  // Re-derive the live RealizedRecords (re-run the reconcile records) and find the one for this follower
  // whose recomputed feedbackHash (SAME schema/function, D-88) equals the on-chain hash — the hash itself
  // is the discriminator (it binds follower+signalId+pnl+buyTx+sellTx), so a per-follower scan that
  // matches on the recomputed hash is exact even if a follower has multiple closes. The signed value is
  // cross-checked too (the on-chain NewFeedback.value must equal the record's realizedPnlBps).
  const records = await resolveRealizedRecords(ctx);
  const recompute = (r: RealizedRecord): `0x${string}` =>
    feedbackHash({
      follower: r.follower,
      sourceId: AGENT_ID,
      signalId: BigInt(r.signalId),
      realizedPnlBps: r.realizedPnlBps,
      buyTx: r.buyTx,
      sellTx: r.sellTx,
    });
  const match = records.find(
    (r) => getAddress(r.follower) === clientAddress && recompute(r).toLowerCase() === onChainHash.toLowerCase(),
  );
  if (!match) {
    throw new Error(
      `verify FAILED: no live RealizedRecord for follower ${clientAddress} recomputes to the on-chain ` +
        `feedbackHash ${onChainHash} (D-88/D-89 mismatch) — the recorded round-trip does not reproduce the hash`,
    );
  }
  // Defense-in-depth: the on-chain signed value must equal the record's realizedPnlBps (D-77/D-78).
  if (match.realizedPnlBps !== args.value) {
    throw new Error(
      `verify FAILED: on-chain NewFeedback.value ${args.value} != record realizedPnlBps ${match.realizedPnlBps} for ${clientAddress}`,
    );
  }

  // (D-87) publicly fetchable: HTTP-GET the feedbackURI → assert a 2xx. A localhost URI would fail here.
  let fetched = false;
  try {
    const res = await fetch(feedbackURI, { method: 'GET' });
    fetched = res.ok;
    if (!fetched) {
      throw new Error(`verify FAILED: feedbackURI ${feedbackURI} returned HTTP ${res.status} (not 2xx) — not publicly fetchable (D-87)`);
    }
  } catch (err) {
    throw new Error(`verify FAILED: feedbackURI ${feedbackURI} could not be fetched (${String(err)}) — not publicly reachable (D-87)`);
  }

  console.log({
    event: 'verify_ok',
    signalId: match.signalId,
    follower: clientAddress,
    feedbackHash: onChainHash,
    feedbackURIFetched: fetched,
    note: 'recomputed feedbackHash matches on-chain NewFeedback + feedbackURI fetched 2xx (D-87/D-88/D-89)',
  });
}

/** Local chunked NewFeedback(147) getLogs — mirrors reconcile.getLogsChunked, scoped to this one read. */
async function getLogsChunkedLocal(
  pub: PublicClient,
  reputationRegistry: Address,
  fromBlock: bigint,
  toBlock: bigint,
): Promise<Awaited<ReturnType<PublicClient['getLogs']>>> {
  const out: Awaited<ReturnType<PublicClient['getLogs']>> = [];
  for (let start = fromBlock; start <= toBlock; start += BLOCK_CHUNK) {
    const end = start + BLOCK_CHUNK - 1n > toBlock ? toBlock : start + BLOCK_CHUNK - 1n;
    // eslint-disable-next-line no-await-in-loop -- sequential paging is intentional (RPC range cap).
    const page = await pub.getLogs({
      address: reputationRegistry,
      event: newFeedbackEvent,
      args: { agentId: AGENT_ID },
      fromBlock: start,
      toBlock: end,
    } as Parameters<PublicClient['getLogs']>[0]);
    out.push(...page);
  }
  return out;
}

// ════════════════════════════════════════════════════════════════════════════════════════════════
//  CLI ENTRY — only runs when executed directly (importable by tsc/vitest with no side effects).
// ════════════════════════════════════════════════════════════════════════════════════════════════

async function main(): Promise<void> {
  if (process.argv.includes('--summary')) return runSummary();
  if (process.argv.includes('--verify')) return runVerify();
  return runSettlementHook();
}

if (isEntry(import.meta.url)) {
  main()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error({ event: 'give_feedback_fatal', err: String(err) });
      process.exit(1);
    });
}
