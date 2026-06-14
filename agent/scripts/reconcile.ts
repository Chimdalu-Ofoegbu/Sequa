// scripts/reconcile.ts — THE RECONCILER CLI + PHASE 1 ACCEPTANCE GATE (D-40).
//
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  This is BOTH a deliverable AND the Phase 1 success criterion. It proves REQ-06 ("performance from
//  on-chain history only"): every NON-invalidated SignalRecorded must map to a settled swap by the
//  operator EOA. Run with `--assert` to gate — it exits NON-ZERO if any non-invalidated signal is an
//  orphan (orphan == 0 to pass). Phase 4 reuses the SAME classifier behind the agent-card "Verify".
//
//  D-40 DISCIPLINE: the 5-field signal codec (decodeSignal / matchKey) is IMPORTED from
//  agent/src/chain/reconcile-shared.ts — the SAME code the runtime hot path uses, NOT reimplemented.
//
//  Classification (RESEARCH Pattern 4 / D-30 / D-34):
//    - matched     : a non-invalidated signal whose matchKey(tokenIn,tokenOut,amountIn) has a settled
//                    swap from the operator EOA at a block >= the recordSignal block (best-effort, D-34).
//    - invalidated : a signal whose (agentId,signalId) appears in SignalInvalidated — EXCLUDED from
//                    the orphan gate even if it has no swap (an invalidated-without-swap is honest, D-30).
//    - orphan      : a NON-invalidated signal with NO matching settled swap → FAILS --assert.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { decodeEventLog, getAbiItem, getAddress, type Address, type Hex, type PublicClient } from 'viem';
import { assertConfig } from '../src/config';
import { makePublicClient, operatorAccount, loadAddresses, requireFollowRegistry, type PoolAddresses } from '../src/chain/clients';
import { sourceRegistryAbi, univ3PoolAbi, followRegistryAbi } from '../src/chain/abis';
import { decodeSignal, matchKey } from '../src/chain/reconcile-shared';
// D-60: import the SAME pure scaler the engine uses to size mirrored BUYs (engine/scaling.ts). The
// follower reconcile rebuilds each follower's expected amountIn with THIS imported function — NEVER a
// hand-rolled copy of the scaling math (the acceptance grep asserts zero local re-definition or inline
// baseline arithmetic in this file; the scaler lives in exactly one place, engine/scaling.ts).
import { scaleBuyAmount } from '../src/engine/scaling';
import { SOURCE_BASELINE } from '../src/engine/engineConfig';
// D-80: import the SAME pure signed-bps helper the runbook (03-06) + the D-89 verifier use to compute
// the realized return on a closed round-trip — NEVER reimplement the (exit - entry)/entry * 10000 math
// inline here. The bps logic lives in exactly one place, src/engine/feedback.ts (zero local re-definition;
// this file only imports + calls it).
import { realizedPnlBps } from '../src/engine/feedback';
import { isEntry } from '../src/isEntry';

/** The typed SignalRecorded / SignalInvalidated event items (for getLogs `event:`). */
const signalRecordedEvent = getAbiItem({ abi: sourceRegistryAbi, name: 'SignalRecorded' });
const signalInvalidatedEvent = getAbiItem({ abi: sourceRegistryAbi, name: 'SignalInvalidated' });
/** The UniV3 pool `Swap` event item (for the bounded, log-based operator-swap scan). */
const poolSwapEvent = getAbiItem({ abi: univ3PoolAbi, name: 'Swap' });

/**
 * Default page size for every `eth_getLogs` call. The public Mantle RPC CAPS the block range per
 * getLogs request, so we MUST page rather than ask for [deploy, latest] in one shot. 9000 < the cap
 * with headroom; overridable via RECONCILE_BLOCK_CHUNK. NEVER scan from block 0 (the registry did not
 * exist then) and NEVER walk per-block over the whole chain.
 */
export const DEFAULT_RECONCILE_BLOCK_CHUNK = 9000n;

/** The configured getLogs page size (RECONCILE_BLOCK_CHUNK env override, default 9000). */
function reconcileBlockChunk(): bigint {
  const raw = process.env.RECONCILE_BLOCK_CHUNK;
  if (!raw) return DEFAULT_RECONCILE_BLOCK_CHUNK;
  const n = BigInt(raw);
  return n > 0n ? n : DEFAULT_RECONCILE_BLOCK_CHUNK;
}

/**
 * getLogsChunked — page `pub.getLogs(params)` across `[fromBlock, toBlock]` in windows of `chunk`
 * blocks, concatenating the results. This is the ONLY way the reconciler reads logs: a single
 * unbounded getLogs over the whole history exceeds the public Mantle RPC's range cap and fails the
 * D-40 gate. `toBlock` is resolved to a concrete block number by the caller (never 'latest' here).
 */
export async function getLogsChunked(
  pub: PublicClient,
  fromBlock: bigint,
  toBlock: bigint,
  chunk: bigint,
  params: Omit<Parameters<PublicClient['getLogs']>[0] & object, 'fromBlock' | 'toBlock'>,
): Promise<Awaited<ReturnType<PublicClient['getLogs']>>> {
  const out: Awaited<ReturnType<PublicClient['getLogs']>> = [];
  for (let start = fromBlock; start <= toBlock; start += chunk) {
    const end = start + chunk - 1n > toBlock ? toBlock : start + chunk - 1n;
    // eslint-disable-next-line no-await-in-loop -- sequential paging is intentional (RPC range cap).
    const page = await pub.getLogs({ ...params, fromBlock: start, toBlock: end } as Parameters<PublicClient['getLogs']>[0]);
    out.push(...page);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
//  PURE CLASSIFIER (unit-tested with fixture arrays — NO network, NO chain, NO API key).
// ---------------------------------------------------------------------------------------------

/** A recorded signal as the classifier sees it (decoded from SignalRecorded + the 5-field tuple). */
export interface RecordedSignal {
  signalId: string;
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  /** block number the recordSignal tx landed in (for the best-effort ordering check, D-34). */
  recordBlock: bigint;
  /**
   * The signal's emit time — a uint64 **block.timestamp** from SignalRecorded (NOT a block number,
   * Pitfall 5). OPTIONAL: the Phase-1 source classifier never needs it; the Phase-2 follower classifier
   * uses it for the D-62 forward-only gate (compare to follower.mirroredAt, also a block.timestamp). A
   * signal with no timestamp is treated as in-window (the gate cannot exclude what it cannot time).
   */
  timestamp?: bigint;
}

/** A settled swap by the operator EOA (recovered from pool Swap events, recipient == operator). */
export interface SettledSwap {
  tokenIn: Address;
  tokenOut: Address;
  amountIn: bigint;
  /**
   * The amount of `tokenOut` that LEFT the pool to the recipient — the |negative Swap leg| (UniV3
   * convention: positive = pool received = amountIn; negative = pool paid out = amountOut). For a BUY
   * (USDC in → base out) this is the entry BASE qty; for a SELL (base in → USDC out) it is the exit
   * USDC proceeds. The Phase-3 cost-basis extension (D-79/D-80) reads it to compute realizedPnlBps.
   * OPTIONAL: the Phase-1/2 source + follower buckets (matched/capped/zero-noop/skip/orphan) never need
   * it; ONLY the Phase-3 realized-records branch consumes it, and it emits a record only when present.
   */
  amountOut?: bigint;
  /**
   * The on-chain Swap tx hash (D-88). Bound into the realized record as the buyTx/sellTx pair the
   * feedbackHash commits to (and the feedbackURI points at) — provenance for the giveFeedback call.
   * OPTIONAL for the same reason as `amountOut` (only the realized-records branch reads it).
   */
  txHash?: `0x${string}`;
  /** block number the swap tx landed in (>= recordBlock for a valid match, D-34). */
  swapBlock: bigint;
}

/**
 * The per-signal classification outcome.
 *   - matched / invalidated / orphan : the Phase-1 SOURCE-vs-operator buckets (D-40).
 *   - capped     : a follower BUY that scaled OVER its committed capital and was clamped (D-50) — a
 *                  faithful, honest mirror, NOT an orphan (Phase-2 follower reconcile, D-65).
 *   - zero-noop  : a follower SELL with no swap because the follower's balance was zero (D-51) — honest.
 *   - skip       : a forward-only-excluded signal (signal.timestamp < follower.mirroredAt, D-62), or a
 *                  source-invalidated signal the follower correctly never mirrored (D-30) — honest.
 *   - mirrored-invalidated : a source-invalidated signal that the follower DID mirror (a settled follower
 *                  swap matches it). This is the inherent record→swap→invalidate race (the source's
 *                  invalidation landed AFTER the engine had already dispatched) surfacing as a genuine
 *                  mirror-fidelity ANOMALY — the follower holds a position the source disowned. It is
 *                  NOT an orphan (the follower did not FAIL to mirror; it mirrored what it should not
 *                  have) and so does NOT fail --assert, but it is surfaced LOUDLY rather than masked.
 */
export type SignalClass = 'matched' | 'invalidated' | 'orphan' | 'capped' | 'zero-noop' | 'skip' | 'mirrored-invalidated';

export interface ClassifiedSignal {
  signalId: string;
  class: SignalClass;
  /** present iff matched — true when the matched swap block >= the recordSignal block (D-34). */
  orderingOk?: boolean;
}

export interface ReconcileReport {
  matched: number;
  invalidated: number;
  orphan: number;
  total: number;
  /** number of matched signals whose swap block was BEFORE the recordSignal block (ordering anomaly). */
  orderingViolations: number;
  signals: ClassifiedSignal[];
}

/**
 * classify — THE PURE CLASSIFIER. Given the recorded signals, the set of invalidated signalIds, and
 * the operator's settled swaps, classify each signal as matched / invalidated / orphan. No I/O — this
 * is the unit-tested core (reconcile.test.ts feeds it fixture arrays).
 *
 *   - A signal whose id is in `invalidatedIds` is `invalidated` (D-30) — NEVER an orphan, even with
 *     no swap. We don't hide misses, but an honest invalidate does not fail the gate.
 *   - Otherwise, a signal with a settled swap sharing its matchKey AND a swap block >= its record
 *     block is `matched`. Each swap is consumed once (a swap matches at most one signal).
 *   - Otherwise it is an `orphan` → fails --assert.
 *
 * RESIDUAL LIMITATION (P2-MEDIUM, documented not over-engineered): matching is amount-based FIFO over
 * matchKey(tokenIn, tokenOut, amountIn). Two signals with the IDENTICAL (tokenIn, tokenOut, amountIn)
 * could in principle FALSE-MATCH — signal A could be credited with signal B's swap and vice-versa.
 * Because each swap is consumed at most once and the block-ordering tie-break prefers the earliest
 * unused swap at/after the record block, the COUNTS (matched / invalidated / orphan) — and therefore
 * the D-40 orphan gate — are correct even under a false-match; only the per-signal A↔B attribution can
 * swap. A fully robust correlation would pair each signal to its swap by tx-adjacency (the operator's
 * swap-tx nonce == the recordSignal-tx nonce + 1 on the same EOA); that is deferred as a Phase-2
 * hardening since it does not change the gate outcome. BUY sizing (a USDC fraction) makes identical
 * amounts on the same pair within a window unlikely in practice; SELL flat-sells the full holding.
 */
export function classify(
  signals: readonly RecordedSignal[],
  invalidatedIds: ReadonlySet<string>,
  swaps: readonly SettledSwap[],
): ReconcileReport {
  // index available swaps by matchKey → a queue of (block, consumed?) so each swap matches once.
  const swapsByKey = new Map<string, { block: bigint; used: boolean }[]>();
  for (const s of swaps) {
    const key = matchKey(s.tokenIn, s.tokenOut, s.amountIn);
    const list = swapsByKey.get(key) ?? [];
    list.push({ block: s.swapBlock, used: false });
    swapsByKey.set(key, list);
  }

  const out: ClassifiedSignal[] = [];
  let matched = 0;
  let invalidated = 0;
  let orphan = 0;
  let orderingViolations = 0;

  for (const sig of signals) {
    if (invalidatedIds.has(sig.signalId)) {
      invalidated += 1;
      out.push({ signalId: sig.signalId, class: 'invalidated' });
      continue;
    }

    const key = matchKey(sig.tokenIn, sig.tokenOut, sig.amountIn);
    const candidates = swapsByKey.get(key);
    // prefer the earliest unused swap at/after the record block (best-effort ordering, D-34).
    let chosen: { block: bigint; used: boolean } | undefined;
    if (candidates) {
      for (const c of candidates) {
        if (!c.used && c.block >= sig.recordBlock) {
          chosen = c;
          break;
        }
      }
      // fall back to ANY unused swap on the key (ordering anomaly, still a real settled swap).
      if (!chosen) {
        chosen = candidates.find((c) => !c.used);
      }
    }

    if (chosen) {
      chosen.used = true;
      const orderingOk = chosen.block >= sig.recordBlock;
      if (!orderingOk) orderingViolations += 1;
      matched += 1;
      out.push({ signalId: sig.signalId, class: 'matched', orderingOk });
    } else {
      orphan += 1;
      out.push({ signalId: sig.signalId, class: 'orphan' });
    }
  }

  return {
    matched,
    invalidated,
    orphan,
    total: signals.length,
    orderingViolations,
    signals: out,
  };
}

// ---------------------------------------------------------------------------------------------
//  SOURCE-vs-FOLLOWER CLASSIFIER (D-60 / D-65) — the Phase-2 per-follower reconcile core.
//  ─────────────────────────────────────────────────────────────────────────────────────────
//  The Phase-1 `classify` (above) matches a source signal to the OPERATOR's own swap on the SAME
//  amount. The Phase-2 follower reconcile is different: a follower's swap `amountIn` is the SCALED
//  amount (D-50), so we rebuild each follower's expected `amountIn` with the SAME pure `scaleBuyAmount`
//  the engine's dispatch path uses (D-60 — "same code, not reimplemented"; the import at the top of
//  this file, NEVER a copy of the baseline math here), then bucket each source signal PER FOLLOWER:
//    - 'matched'   : a BUY whose follower swap amountIn === scaleBuyAmount(...).amountIn, capped:false
//    - 'capped'    : same, but scaleBuyAmount(...).capped === true (a clamped-to-capital BUY) — honest
//    - 'zero-noop' : a SELL with no follower swap (the follower's balance was zero, D-51) — honest
//    - 'skip'      : a forward-only-excluded signal (signal.timestamp < follower.mirroredAt, D-62), OR a
//                    source-invalidated signal the follower correctly never mirrored (D-30) — honest
//    - 'mirrored-invalidated' : a source-invalidated signal the follower DID mirror (a follower swap
//                    matches it) — the record→swap→invalidate race the engine's skip-invalidated guard
//                    cannot fully close (the invalidation landed after dispatch). A real mirror-fidelity
//                    ANOMALY, surfaced as its OWN bucket (NOT folded into 'skip'); NOT an orphan, so it
//                    does NOT fail `--assert` (the race is inherent) — but it is reported loudly.
//    - 'orphan'    : a funded, in-window, active follower that SHOULD have mirrored but did not — the
//                    ONLY bucket that fails `--assert` (the D-65 gate must still be able to FAIL).
//  This is PURE (fixture-array, no network) so reconcile.test.ts unit-tests it like `classify`.
// ---------------------------------------------------------------------------------------------

/**
 * A demo follower's on-chain context the per-follower classifier reasons over (D-62/D-64). Mirrors the
 * FollowRegistry.followState shape (capital, executor, mirroredAt, active) plus the scaling baseline.
 * `mirroredAt` and a signal's `timestamp` are BOTH uint64 block.timestamps (Pitfall 5) — the forward-only
 * gate compares them directly, never a block number.
 */
export interface FollowerContext {
  address: Address;
  /** committed USDC capital (6-dec raw) — the BUY scale numerator side + the clamp ceiling (D-50). */
  capital: bigint;
  /** the follow's block.timestamp (D-62 forward-only gate) — compared to signal.timestamp, not a block. */
  mirroredAt: bigint;
  active: boolean;
  /** the executor this follower authorized (must be the live SequaExecutor to be reconciled). */
  executor: Address;
  /** the scaling denominator (SOURCE_BASELINE) — passed in so the classifier stays pure + injectable. */
  baseline: bigint;
}

/**
 * A per-position REALIZED record (D-79/D-80) — emitted ONCE per matched close SELL, carrying exactly what
 * the 03-06 giveFeedback runbook + the D-88 feedbackHash need: the close SELL's signalId, the SIGNED
 * realizedPnlBps (a losing round-trip is NEGATIVE, NO clamp — D-78), and the BUY+SELL tx pair the
 * feedbackHash commits to. `entryUsdc`/`exitUsdc` are the follower's ACTUAL settled legs (the prorated
 * weighted entry, D-79) carried for transparency/verification — never source quotes.
 */
export interface RealizedRecord {
  follower: Address;
  /** the CLOSE SELL signalId — one realized record per closed round-trip (D-73 idempotency key). */
  signalId: string;
  /** the SIGNED realized return in bps (imported realizedPnlBps; NEGATIVE on a loss, no clamp — D-78). */
  realizedPnlBps: bigint;
  /** the entry (BUY) swap tx hash — the D-88 buyTx the feedbackHash binds. */
  buyTx: `0x${string}`;
  /** the close (SELL) swap tx hash — the D-88 sellTx the feedbackHash binds. */
  sellTx: `0x${string}`;
  /** the prorated WEIGHTED entry USDC for this close (D-79) — the realizedPnlBps numerator denominator. */
  entryUsdc: bigint;
  /** the follower's ACTUAL exit USDC proceeds on this close (the SELL leg's amountOut). */
  exitUsdc: bigint;
}

/** The per-follower reconcile report — the Phase-2 analogue of ReconcileReport (D-60/D-65). */
export interface FollowerReport {
  matched: number;
  capped: number;
  zeroNoop: number;
  skip: number;
  orphan: number;
  /**
   * Count of source-invalidated signals the follower nonetheless mirrored (the record→swap→invalidate
   * race surfacing as a mirror-fidelity anomaly). Surfaced, NOT gated — it does not contribute to
   * `orphan` and therefore never fails --assert (the race is inherent to the source's 2-tx flow).
   */
  mirroredInvalidated: number;
  /**
   * The per-position realized records (D-79/D-80) — one per matched close SELL with a non-zero prior
   * cost-basis. EMPTY for a BUY-only position (unrealized → no feedback, D-81). The 03-06 runbook fires
   * one giveFeedback per record; this array NEVER affects the --assert gate (which keys on `orphan` only).
   */
  realized: RealizedRecord[];
  signals: { signalId: string; class: SignalClass }[];
}

/**
 * The USDC (quote) leg used by the follower classifier to tell a BUY (tokenIn == USDC) from a SELL
 * (tokenOut == USDC). It is a GLOBAL property of the locked USDC-quoted pair set (there is exactly one
 * USDC), so it is resolved ONCE from the repo-root addresses.json (a file read — NO network, safe in
 * the pure unit tests, whose USDC fixture is the SAME addresses.json USDC). Cached after first read;
 * `setReconcileUsdcLeg` lets the CLI (or a test) inject an explicit leg without touching disk.
 */
let usdcLegCache: Address | undefined;
let usdcLegResolved = false;

/** Inject the USDC leg explicitly (the CLI passes addresses.json's USDC; tests may override). */
export function setReconcileUsdcLeg(usdc: Address | undefined): void {
  usdcLegCache = usdc === undefined ? undefined : getAddress(usdc);
  usdcLegResolved = usdc !== undefined;
}

/** Resolve the USDC leg, caching the addresses.json read. Returns undefined only if the file is absent. */
function reconcileUsdcLeg(): Address | undefined {
  if (usdcLegResolved) return usdcLegCache;
  try {
    usdcLegCache = getAddress(loadAddresses().tokens.usdc);
  } catch {
    usdcLegCache = undefined; // no addresses.json (unexpected) — direction falls back to the BUY path
  }
  usdcLegResolved = true;
  return usdcLegCache;
}

/** A BUY spends USDC (tokenIn == USDC); a SELL realizes USDC (tokenOut == USDC) — the engine's rule. */
function isSellSignal(sig: RecordedSignal): boolean {
  const usdc = reconcileUsdcLeg();
  if (usdc === undefined) return false; // can't resolve USDC → treat as BUY (conservative: can orphan)
  return getAddress(sig.tokenOut) === usdc;
}

/**
 * classifyFollowerSwaps — THE PURE PER-FOLLOWER CLASSIFIER (D-60/D-65). Given the source signals, the
 * invalidated-id set, the FOLLOWER's settled swaps (from fetchOperatorSwaps with recipient = follower),
 * and the follower's context, bucket each source signal for THIS follower. No network — reconcile.test.ts
 * feeds it fixture arrays (the same discipline as `classify`). The only disk touch is the cached USDC-leg
 * read used purely to classify BUY vs SELL direction (no chain I/O).
 *
 * A source-INVALIDATED signal (D-30) is handled FIRST and split two ways, never silently folded into one
 * bucket: if the follower has a settled swap that matches it (the engine dispatched before the source's
 * invalidation landed — the inherent record→swap→invalidate race), it is the distinct 'mirrored-invalidated'
 * ANOMALY (the follower holds a position the source disowned); otherwise the follower correctly never
 * mirrored it → honest 'skip'. Neither is an orphan, so neither fails --assert.
 *
 * For each non-invalidated, in-window source signal (forward-only gate D-62 first):
 *   - BUY  (tokenIn == USDC): rebuild the follower's expected amountIn with the IMPORTED `scaleBuyAmount`
 *     (D-60 — same code, not reimplemented). A scaled amount of 0 is the engine's no-op skip →
 *     'zero-noop'. Otherwise look for a follower swap on matchKey(tokenIn, tokenOut, expected.amountIn) →
 *     'matched' ('capped' if expected.capped). A funded, active in-window BUY with NO matching swap is a
 *     genuine missed mirror → 'orphan' (the ONLY bucket that fails --assert, D-65).
 *   - SELL (tokenOut == USDC): the follower flat-sells 100% of its OWN balance, so the scaled-amount key
 *     does not apply. Presence of a follower swap on the (tokenIn, tokenOut) pair → 'matched'; ABSENCE is
 *     the honest zero-balance no-op (D-51) → 'zero-noop' (idempotent — a missing SELL is NOT an orphan).
 *
 * `--assert` keys off `orphan` ONLY, exactly as the Phase-1 gate does.
 */
export function classifyFollowerSwaps(
  signals: readonly RecordedSignal[],
  invalidatedIds: ReadonlySet<string>,
  swaps: readonly SettledSwap[],
  follower: FollowerContext,
): FollowerReport {
  // index the FOLLOWER's settled swaps two ways, each slot consumed at most once:
  //   - by exact scaled key (tokenIn, tokenOut, amountIn) for the BUY match
  //   - by ordered pair (tokenIn, tokenOut) for the SELL presence check (the amount is the follower's
  //     own balance, not a scaled key)
  // Each slot ALSO remembers its underlying SettledSwap so the matched BUY/SELL branch can read the
  // follower's REAL settled amountIn/amountOut/txHash for the cost-basis (D-77 — actual execution prices,
  // not the expected scale). The consumption logic is unchanged; the slot just additionally carries `swap`.
  type Slot = { used: boolean; swap: SettledSwap };
  const swapsByKey = new Map<string, Slot[]>();
  const swapsByPair = new Map<string, Slot[]>();
  for (const s of swaps) {
    const slot: Slot = { used: false, swap: s };
    const key = matchKey(s.tokenIn, s.tokenOut, s.amountIn);
    (swapsByKey.get(key) ?? swapsByKey.set(key, []).get(key)!).push(slot);
    const pair = `${s.tokenIn.toLowerCase()}:${s.tokenOut.toLowerCase()}`;
    (swapsByPair.get(pair) ?? swapsByPair.set(pair, []).get(pair)!).push(slot);
  }

  const out: { signalId: string; class: SignalClass }[] = [];
  let matched = 0;
  let capped = 0;
  let zeroNoop = 0;
  let skip = 0;
  let orphan = 0;
  let mirroredInvalidated = 0;

  // Per-follower per-base-token WEIGHTED entry cost-basis (D-79), accumulated over matched/capped BUYs and
  // prorated + decremented on each matched close SELL. Keyed by the lowercased base token (the BUY tokenOut
  // == the SELL tokenIn). `buyTx` remembers the entry tx hash for the realized record's D-88 buyTx leg.
  const basis = new Map<string, { entryUsdc: bigint; entryBase: bigint; buyTx: `0x${string}` }>();
  const realized: RealizedRecord[] = [];
  const ZERO_HASH = `0x${'0'.repeat(64)}` as const;

  /**
   * followerMirrored — did THIS follower actually settle a swap for `sig`? Reuses the same matching keys
   * as the matched/orphan path (the scaled BUY key, or the SELL pair) and CONSUMES the slot on a hit so a
   * later identical signal cannot double-count it. Used only to split an invalidated signal into the
   * 'mirrored-invalidated' anomaly (hit) vs an honest 'skip' (miss).
   */
  const followerMirrored = (sig: RecordedSignal): boolean => {
    const pair = `${sig.tokenIn.toLowerCase()}:${sig.tokenOut.toLowerCase()}`;
    if (isSellSignal(sig)) {
      const slot = swapsByPair.get(pair)?.find((c) => !c.used);
      if (slot) { slot.used = true; return true; }
      return false;
    }
    const expected = scaleBuyAmount(sig.amountIn, follower.capital, follower.baseline);
    if (expected.amountIn === 0n) return false; // a BUY that scaled to nothing was never dispatched
    const slot = swapsByKey.get(matchKey(sig.tokenIn, sig.tokenOut, expected.amountIn))?.find((c) => !c.used);
    if (slot) { slot.used = true; return true; }
    return false;
  };

  for (const sig of signals) {
    // A source-invalidated signal is honest at the source layer (D-30) — never a follower orphan. But it
    // is NOT uniformly a 'skip': if the follower actually mirrored it (the record→swap→invalidate race
    // beat the engine's skip-invalidated guard), surface that as the distinct 'mirrored-invalidated'
    // anomaly rather than masking a real mirror-fidelity gap as a benign skip.
    if (invalidatedIds.has(sig.signalId)) {
      if (followerMirrored(sig)) {
        mirroredInvalidated += 1;
        out.push({ signalId: sig.signalId, class: 'mirrored-invalidated' });
      } else {
        skip += 1;
        out.push({ signalId: sig.signalId, class: 'skip' });
      }
      continue;
    }

    // (1) Forward-only gate (D-62): a signal that predates the follow was correctly never mirrored
    //     (mirroredAt + signal.timestamp are BOTH block.timestamps — Pitfall 5, compared directly).
    if (sig.timestamp !== undefined && sig.timestamp < follower.mirroredAt) {
      skip += 1;
      out.push({ signalId: sig.signalId, class: 'skip' });
      continue;
    }

    const pair = `${sig.tokenIn.toLowerCase()}:${sig.tokenOut.toLowerCase()}`;

    // (2) SELL (tokenOut == USDC): flat-sell 100% of the follower's OWN balance — no scaled key applies.
    //     A follower swap on the pair → matched; absence → the honest zero-balance no-op (D-51), NOT an
    //     orphan (the SELL branch is idempotent — a missing SELL is honest).
    if (isSellSignal(sig)) {
      const sellSlot = swapsByPair.get(pair)?.find((c) => !c.used);
      if (sellSlot) {
        sellSlot.used = true;
        matched += 1;
        out.push({ signalId: sig.signalId, class: 'matched' });

        // (D-79/D-80) CLOSE: prorate the WEIGHTED entry cost-basis to the base qty sold, compute the
        // signed realizedPnlBps (IMPORTED — never reimplemented), emit ONE realized record, then DECREMENT
        // the basis by the closed portion. A SELL with no prior basis (entryBase==0) emits NO record (D-81
        // unrealized/no-entry → no feedback) and the SELL's own legs are carried only when present (the
        // pure follower tests use the un-widened swap() fixture with no amountOut/txHash).
        const baseToken = sig.tokenIn.toLowerCase(); // the base sold (the SELL tokenIn == the BUY tokenOut)
        const acc = basis.get(baseToken);
        const baseSold = sellSlot.swap.amountIn; // the follower's ACTUAL base qty sold
        const exitUsdc = sellSlot.swap.amountOut; // the follower's ACTUAL USDC proceeds (the negative leg)
        if (acc && acc.entryBase > 0n && exitUsdc !== undefined && baseSold > 0n) {
          const entryUsdcForPortion = (acc.entryUsdc * baseSold) / acc.entryBase; // weighted, prorated (D-79)
          const pnl = realizedPnlBps({ entryUsdc: entryUsdcForPortion, exitUsdc }); // imported (D-80)
          realized.push({
            follower: follower.address,
            signalId: sig.signalId, // the CLOSE SELL signalId (D-73)
            realizedPnlBps: pnl,
            buyTx: acc.buyTx,
            sellTx: sellSlot.swap.txHash ?? ZERO_HASH,
            entryUsdc: entryUsdcForPortion,
            exitUsdc,
          });
          // decrement the basis by the closed portion (a partial close leaves the remainder open, D-79).
          acc.entryUsdc -= entryUsdcForPortion;
          acc.entryBase -= baseSold;
        }
      } else {
        zeroNoop += 1;
        out.push({ signalId: sig.signalId, class: 'zero-noop' });
      }
      continue;
    }

    // (3) BUY (tokenIn == USDC): rebuild the follower's expected amountIn with the IMPORTED scaleBuyAmount
    //     (D-60 — same code as the engine, never reimplemented), then match on the scaled key.
    const expected = scaleBuyAmount(sig.amountIn, follower.capital, follower.baseline);
    if (expected.amountIn === 0n) {
      // a BUY that scaled to nothing (tiny source × sub-baseline capital) → the engine skipped → no-op.
      zeroNoop += 1;
      out.push({ signalId: sig.signalId, class: 'zero-noop' });
      continue;
    }
    const buyKey = matchKey(sig.tokenIn, sig.tokenOut, expected.amountIn);
    const buySlot = swapsByKey.get(buyKey)?.find((c) => !c.used);
    if (buySlot) {
      buySlot.used = true; // the same slot is shared with swapsByPair → consumed once across both views.

      // (D-79/D-80) ENTRY: accrue the follower's REAL settled entry into the weighted cost-basis for this
      // base token (the BUY tokenOut). A capped BUY STILL accrues basis — the follower really holds that
      // base. The cost-basis uses the follower's ACTUAL amountIn (USDC spent) / amountOut (base received),
      // not the expected scale (D-77). Only widened swaps (rswap fixtures / live fetchOperatorSwaps) carry
      // amountOut/txHash; the pure follower tests' un-widened swap() fixtures simply never close → no record.
      const baseToken = sig.tokenOut.toLowerCase();
      if (buySlot.swap.amountOut !== undefined) {
        const acc = basis.get(baseToken) ?? { entryUsdc: 0n, entryBase: 0n, buyTx: ZERO_HASH };
        acc.entryUsdc += buySlot.swap.amountIn; // the follower's ACTUAL USDC spend (the entry cost)
        acc.entryBase += buySlot.swap.amountOut; // the follower's ACTUAL base received
        acc.buyTx = buySlot.swap.txHash ?? acc.buyTx; // remember the entry tx for the realized record (D-88)
        basis.set(baseToken, acc);
      }

      if (expected.capped) {
        capped += 1;
        out.push({ signalId: sig.signalId, class: 'capped' });
      } else {
        matched += 1;
        out.push({ signalId: sig.signalId, class: 'matched' });
      }
      continue;
    }

    // A funded, active, in-window BUY with NO matching follower swap is a genuine missed mirror → orphan
    // (the D-65 gate must still be able to FAIL). An inactive follower never owed a mirror, so a missing
    // swap there is not an orphan; the live CLI only reconciles active followers, but guard it here too.
    if (follower.active) {
      orphan += 1;
      out.push({ signalId: sig.signalId, class: 'orphan' });
    } else {
      skip += 1;
      out.push({ signalId: sig.signalId, class: 'skip' });
    }
  }

  return { matched, capped, zeroNoop, skip, orphan, mirroredInvalidated, realized, signals: out };
}

// ---------------------------------------------------------------------------------------------
//  CHAIN I/O (walks the registry logs + the operator's swaps). Kept OUT of the pure classifier.
// ---------------------------------------------------------------------------------------------

/** Read SignalRecorded logs for the agentId and decode each 5-field tuple via the shared codec. */
export async function fetchRecordedSignals(
  pub: PublicClient,
  sourceRegistry: Address,
  agentId: bigint,
  fromBlock: bigint,
  toBlock: bigint,
  chunk: bigint = DEFAULT_RECONCILE_BLOCK_CHUNK,
): Promise<RecordedSignal[]> {
  const logs = await getLogsChunked(pub, fromBlock, toBlock, chunk, {
    address: sourceRegistry,
    event: signalRecordedEvent,
    args: { agentId },
  });
  const out: RecordedSignal[] = [];
  for (const log of logs) {
    const parsed = decodeEventLog({
      abi: sourceRegistryAbi,
      data: log.data,
      topics: log.topics as [Hex, ...Hex[]],
    });
    if (parsed.eventName !== 'SignalRecorded') continue;
    const args = parsed.args as { signalId: bigint; signal: Hex; timestamp: bigint };
    const decoded = decodeSignal(args.signal); // shared codec (D-40)
    out.push({
      signalId: args.signalId.toString(),
      tokenIn: decoded.tokenIn,
      tokenOut: decoded.tokenOut,
      amountIn: decoded.amountIn,
      recordBlock: log.blockNumber ?? 0n,
      // the signal's uint64 block.timestamp — the D-62 forward-only gate compares it to follower.mirroredAt.
      timestamp: args.timestamp,
    });
  }
  return out;
}

/** Read SignalInvalidated logs for the agentId → the set of invalidated signalIds (D-30). */
export async function fetchInvalidatedIds(
  pub: PublicClient,
  sourceRegistry: Address,
  agentId: bigint,
  fromBlock: bigint,
  toBlock: bigint,
  chunk: bigint = DEFAULT_RECONCILE_BLOCK_CHUNK,
): Promise<Set<string>> {
  const logs = await getLogsChunked(pub, fromBlock, toBlock, chunk, {
    address: sourceRegistry,
    event: signalInvalidatedEvent,
    args: { agentId },
  });
  const ids = new Set<string>();
  for (const log of logs) {
    const parsed = decodeEventLog({
      abi: sourceRegistryAbi,
      data: log.data,
      topics: log.topics as [Hex, ...Hex[]],
    });
    if (parsed.eventName !== 'SignalInvalidated') continue;
    const args = parsed.args as { signalId: bigint };
    ids.add(args.signalId.toString());
  }
  return ids;
}

/**
 * fetchOperatorSwaps — recover the operator EOA's settled swaps from a BOUNDED, log-based scan over
 * `[fromBlock, toBlock]` (NEVER from block 0; NEVER a per-block walk of the whole chain). For each of
 * the 3 UniV3 pools we `getLogs` the canonical `Swap(sender, recipient, amount0, amount1, ...)` event
 * (chunked to respect the RPC range cap), filtered to `recipient == operator` (the SwapRouter sets
 * the swap recipient to the operator EOA for exactInputSingle). From each Swap we recover the
 * (tokenIn, tokenOut, amountIn): we read each pool's token0()/token1() ONCE (cached), and the token
 * whose signed amount is POSITIVE is the one that went INTO the pool — that is `tokenIn`, and the
 * positive amount is `amountIn`. The other token (negative amount) is `tokenOut`.
 *
 * A Swap log existing at all means the swap settled (reverted txs emit no logs), so no per-tx receipt
 * fetch is needed — this is the bounded-RPC path that replaces the O(chain-length) getBlock walk.
 */
export async function fetchOperatorSwaps(
  pub: PublicClient,
  pools: PoolAddresses,
  operator: Address,
  fromBlock: bigint,
  toBlock: bigint,
  chunk: bigint = DEFAULT_RECONCILE_BLOCK_CHUNK,
): Promise<SettledSwap[]> {
  const out: SettledSwap[] = [];
  const poolAddresses = [pools.wmntUsdc, pools.methUsdc, pools.wethUsdc];

  for (const pool of poolAddresses) {
    // token0/token1 read ONCE per pool (cached for every Swap log on it).
    const [token0, token1] = (await Promise.all([
      pub.readContract({ address: pool, abi: univ3PoolAbi, functionName: 'token0' }),
      pub.readContract({ address: pool, abi: univ3PoolAbi, functionName: 'token1' }),
    ])) as [Address, Address];

    // Bounded, chunked Swap-log scan, filtered to recipient == operator (indexed topic).
    const logs = await getLogsChunked(pub, fromBlock, toBlock, chunk, {
      address: pool,
      event: poolSwapEvent,
      args: { recipient: operator },
    });

    for (const log of logs) {
      const parsed = decodeEventLog({
        abi: univ3PoolAbi,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]],
      });
      if (parsed.eventName !== 'Swap') continue;
      const { amount0, amount1 } = parsed.args as { amount0: bigint; amount1: bigint };
      // The POSITIVE signed amount went INTO the pool → that token is tokenIn, |amount| is amountIn.
      // The NEGATIVE signed amount is what the pool PAID OUT → that token is tokenOut, |amount| is
      // amountOut (UniV3 convention: positive = pool received, negative = pool paid out).
      let tokenIn: Address;
      let tokenOut: Address;
      let amountIn: bigint;
      let amountOut: bigint;
      if (amount0 > 0n) {
        tokenIn = getAddress(token0);
        tokenOut = getAddress(token1);
        amountIn = amount0;
        amountOut = -amount1; // |negative leg| = the token1 that left the pool
      } else if (amount1 > 0n) {
        tokenIn = getAddress(token1);
        tokenOut = getAddress(token0);
        amountIn = amount1;
        amountOut = -amount0; // |negative leg| = the token0 that left the pool
      } else {
        // degenerate (both zero) — not a real swap leg; skip.
        continue;
      }
      // The on-chain Swap tx hash (D-88) — bound into the realized record's buyTx/sellTx pair. A mocked
      // log without `transactionHash` (the unit tests) falls back to the zero hash (no chain provenance).
      const txHash = (log.transactionHash ?? `0x${'0'.repeat(64)}`) as `0x${string}`;
      out.push({ tokenIn, tokenOut, amountIn, amountOut, txHash, swapBlock: log.blockNumber ?? 0n });
    }
  }
  return out;
}

/**
 * fetchFollowerContexts — read the live FollowRegistry for the agentId's followers and project each into
 * the FollowerContext the per-follower classifier consumes (D-55/D-62). Reads `followersOf(agentId)` then
 * per-follower `followState(agentId, follower) → (capital, executor, mirroredAt, active)`. The `baseline`
 * is the SAME SOURCE_BASELINE the engine scales against (D-50). If `--follower 0x..,0x..` is passed, the
 * scan is restricted to that explicit list (the demo runbook); otherwise it reconciles every follower the
 * registry returns. Read-only — no signing.
 */
export async function fetchFollowerContexts(
  pub: PublicClient,
  followRegistry: Address,
  agentId: bigint,
  baseline: bigint,
  only?: readonly Address[],
): Promise<FollowerContext[]> {
  const all = (await pub.readContract({
    address: followRegistry,
    abi: followRegistryAbi,
    functionName: 'followersOf',
    args: [agentId],
  })) as readonly Address[];

  const onlySet = only && only.length > 0 ? new Set(only.map((a) => getAddress(a))) : undefined;
  const targets = onlySet ? all.filter((f) => onlySet.has(getAddress(f))) : all;

  const out: FollowerContext[] = [];
  for (const f of targets) {
    const [capital, executor, mirroredAt, active] = (await pub.readContract({
      address: followRegistry,
      abi: followRegistryAbi,
      functionName: 'followState',
      args: [agentId, f],
    })) as [bigint, Address, bigint, boolean];
    out.push({ address: getAddress(f), capital, mirroredAt, active, executor: getAddress(executor), baseline });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
//  CLI ENTRY
// ---------------------------------------------------------------------------------------------

/** Parse an optional `--follower 0x..,0x..` (or repeated `--follower 0x..`) CLI restriction list. */
function parseFollowerArg(argv: readonly string[]): Address[] {
  const out: Address[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--follower' && argv[i + 1]) {
      for (const part of argv[i + 1]!.split(',')) {
        const a = part.trim();
        if (a.length > 0) out.push(getAddress(a));
      }
    }
  }
  return out;
}

async function main(): Promise<void> {
  const assertMode = process.argv.includes('--assert');
  const followerArg = parseFollowerArg(process.argv);

  // W3 fail-closed guard — refuse to reconcile against an unset agentId/registry (no silent no-op).
  const cfg = assertConfig();
  const pub = makePublicClient();
  const operator = operatorAccount(cfg.operatorKey).address;

  // DEFAULT fromBlock = the SourceRegistry deploy block (NOT 0). Scanning from genesis makes the D-40
  // gate time out on the public Mantle RPC, and no registry events exist before the deploy anyway.
  // RECONCILE_FROM_BLOCK is an optional override (e.g. to re-scan a narrower window).
  const addrs = loadAddresses();
  const deployBlock = addrs.sourceRegistryDeployBlock;
  if (deployBlock === undefined && process.env.RECONCILE_FROM_BLOCK === undefined) {
    throw new Error(
      'addresses.json has no `sourceRegistryDeployBlock` and RECONCILE_FROM_BLOCK is unset — refusing ' +
        'to scan from genesis (the D-40 gate would time out on the public RPC). Add the deploy block.',
    );
  }
  const fromBlock = BigInt(process.env.RECONCILE_FROM_BLOCK ?? String(deployBlock));
  const chunk = reconcileBlockChunk();
  const latest = await pub.getBlockNumber();

  // Pin the USDC leg the follower classifier uses for BUY/SELL direction (from addresses.json, D-50).
  setReconcileUsdcLeg(addrs.tokens.usdc);

  const [signals, invalidatedIds] = await Promise.all([
    fetchRecordedSignals(pub, cfg.sourceRegistry, cfg.agentId, fromBlock, latest, chunk),
    fetchInvalidatedIds(pub, cfg.sourceRegistry, cfg.agentId, fromBlock, latest, chunk),
  ]);
  const swaps = await fetchOperatorSwaps(pub, addrs.pools, operator, fromBlock, latest, chunk);

  const report = classify(signals, invalidatedIds, swaps);

  // ── SOURCE report (Phase-1 D-40 gate, unchanged contract Phase 4 reads) ──────────────────────────
  console.log(JSON.stringify({ matched: report.matched, invalidated: report.invalidated, orphan: report.orphan, total: report.total, orderingViolations: report.orderingViolations }, null, 2));
  console.table(
    report.signals.map((s) => ({ signalId: s.signalId, class: s.class, orderingOk: s.orderingOk ?? '' })),
  );

  if (report.orderingViolations > 0) {
    console.warn({ event: 'ordering_anomaly', count: report.orderingViolations, note: 'matched swap block < recordSignal block (D-34 best-effort)' });
  }

  // ── PER-FOLLOWER reconcile (Phase-2 D-60/D-65 — source fill vs follower fill side-by-side) ────────
  // Only runs when a live FollowRegistry is configured (and, for the demo, when followers exist). The
  // source `report` above is unaffected — Phase 4 still reads the same source JSON + table.
  let followerOrphans = 0;
  let followerMirroredInvalidated = 0;
  let followerRealized = 0; // total realized records across followers (D-80) — surfaced, never gated.
  const followerReports: { follower: Address; report: FollowerReport }[] = [];
  if (addrs.followRegistry) {
    const followRegistry = requireFollowRegistry(addrs);
    const followers = await fetchFollowerContexts(pub, followRegistry, cfg.agentId, SOURCE_BASELINE, followerArg);

    // Build a quick source-fill lookup (signalId → source amountIn) for the side-by-side render.
    const sourceFill = new Map<string, bigint>(signals.map((s) => [s.signalId, s.amountIn]));

    for (const f of followers) {
      // The follower's OWN settled swaps — REUSE fetchOperatorSwaps with recipient = the follower (D-60).
      const followerSwaps = await fetchOperatorSwaps(pub, addrs.pools, f.address, fromBlock, latest, chunk);
      const fReport = classifyFollowerSwaps(signals, invalidatedIds, followerSwaps, f);
      followerReports.push({ follower: f.address, report: fReport });
      followerOrphans += fReport.orphan;
      followerMirroredInvalidated += fReport.mirroredInvalidated;
      followerRealized += fReport.realized.length;

      // Side-by-side: for each classified signal, show the SOURCE fill vs the deterministically-scaled
      // FOLLOWER fill (the on-camera trust signal, D-50) — the expected scaled amount the engine would size.
      const fillByKey = new Map<string, bigint>();
      for (const s of followerSwaps) fillByKey.set(matchKey(s.tokenIn, s.tokenOut, s.amountIn), s.amountIn);
      console.log({ event: 'follower_reconcile', follower: f.address, capital: f.capital.toString(), active: f.active, ...followerCounts(fReport) });
      console.table(
        fReport.signals.map((s) => {
          const srcAmt = sourceFill.get(s.signalId);
          const expected = srcAmt !== undefined ? scaleBuyAmount(srcAmt, f.capital, f.baseline) : undefined;
          return {
            signalId: s.signalId,
            class: s.class,
            sourceFill: srcAmt?.toString() ?? '',
            followerFill: expected ? expected.amountIn.toString() : '',
            capped: expected ? expected.capped : '',
          };
        }),
      );
    }
  }

  const totalOrphan = report.orphan + followerOrphans;

  // Surface (do NOT gate) the mirror-fidelity anomaly: a follower mirrored a signal the source later
  // invalidated. This is the inherent record→swap→invalidate race the engine's skip-invalidated guard
  // cannot fully close (the invalidation can land after dispatch), so it is reported loudly — like the
  // ordering anomaly above — but it is NOT an orphan and so never fails --assert.
  if (followerMirroredInvalidated > 0) {
    console.warn({
      event: 'mirror_fidelity_anomaly',
      count: followerMirroredInvalidated,
      note: 'follower mirrored a source-invalidated signal (record→swap→invalidate race) — surfaced, NOT an orphan; the follower holds a position the source disowned',
    });
  }

  // --assert: exit NON-ZERO if ANY non-invalidated source signal OR any per-follower mirror is an orphan
  // (the combined D-40 source gate + D-65 follower gate). Orphan-ONLY — capped/zero-noop/skip and the
  // surfaced-not-gated mirrored-invalidated anomaly never fail.
  if (assertMode) {
    if (totalOrphan > 0) {
      console.error({ event: 'reconcile_assert_failed', sourceOrphan: report.orphan, followerOrphan: followerOrphans, note: 'orphans present (D-40/D-65 gate FAILED)' });
      process.exit(1);
    }
    console.log({ event: 'reconcile_assert_passed', orphan: 0, matched: report.matched, invalidated: report.invalidated, mirroredInvalidated: followerMirroredInvalidated, realized: followerRealized, followers: followerReports.length });
  }
}

/** Compact follower-report counts for the JSON line (mirrors the source report shape). */
function followerCounts(r: FollowerReport): { matched: number; capped: number; zeroNoop: number; skip: number; orphan: number; mirroredInvalidated: number; realized: number } {
  // `realized` is a surfaced COUNT only (the records the 03-06 runbook consumes) — like mirroredInvalidated
  // it never contributes to `orphan` and therefore never affects the D-40/D-65 --assert gate.
  return { matched: r.matched, capped: r.capped, zeroNoop: r.zeroNoop, skip: r.skip, orphan: r.orphan, mirroredInvalidated: r.mirroredInvalidated, realized: r.realized.length };
}

// Only run when executed directly (not when imported by the unit test).
if (isEntry(import.meta.url)) {
  main().catch((err) => {
    console.error({ event: 'reconcile_fatal', err: String(err) });
    process.exit(1);
  });
}
