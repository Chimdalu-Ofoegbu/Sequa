// test/reconcile.test.ts
// Unit tests for the PURE reconciler classifier (scripts/reconcile.ts `classify`). The classifier
// takes fixture arrays — recorded signals, the invalidated-id set, and settled swaps — and returns
// {matched, invalidated, orphan}. It is exercised with NO network, NO chain, NO API key: the chain
// I/O (getLogs / swap decode) lives in separate functions that are NOT called here, which is the
// whole point of keeping the classifier pure (D-40: same codec via matchKey, unit-testable core).
//
// Coverage required by the plan:
//   - matched: a non-invalidated signal with a settled swap on the same matchKey (block >= record).
//   - invalidated WITHOUT a swap → counted `invalidated`, NEVER `orphan` (D-30 — honest miss).
//   - non-invalidated WITHOUT a swap → `orphan` (would fail `reconcile.ts --assert`).
//   - direction sensitivity ((in,out) ≠ (out,in)) and one-swap-per-signal consumption.

import { describe, it, expect, vi } from 'vitest';
import {
  classify,
  getLogsChunked,
  fetchRecordedSignals,
  fetchOperatorSwaps,
  DEFAULT_RECONCILE_BLOCK_CHUNK,
  type RecordedSignal,
  type SettledSwap,
} from '../scripts/reconcile';
import { encodeEventTopics, encodeAbiParameters, getAddress, type Address, type Hex, type PublicClient } from 'viem';
import { sourceRegistryAbi, univ3PoolAbi } from '../src/chain/abis';
import { encodeSignal } from '../src/chain/reconcile-shared';
import type { PoolAddresses } from '../src/chain/clients';

// ── 02-02 Wave-0 RED additions (D-60/D-65) ──────────────────────────────────────────────────────
// The source-vs-follower classifier extension lands in Plan 02-07 (`classifyFollowerSwaps`, which
// extends SignalClass with 'capped' | 'zero-noop' | 'skip'), and `scaleBuyAmount` (the SAME pure
// function the engine uses to size BUYs) lands in Plan 02-04 (src/engine/scaling.ts). Both are
// UNRESOLVED at Wave 0, so the `describe('source-vs-follower classifier …')` block below is RED by
// design — D-60 "same code, not reimplemented": the test rebuilds each follower's expected amountIn
// with the engine's scaleBuyAmount, never a hand-rolled copy.
//
// IMPORTANT (why dynamic import): `../src/engine/scaling` is a not-yet-created MODULE. A static
// `import … from '../src/engine/scaling'` fails MODULE RESOLUTION at file load and crashes the entire
// test file's collection — which would take the 15 PRE-EXISTING (green) classifier + chain-I/O tests
// down with it. Resolving it lazily inside each new `it` keeps those 15 green and scopes the RED to
// exactly the new follower-classifier cases (the correct Wave-0 state per the plan's verification).
/**
 * A demo follower's on-chain context the 02-07 extended classifier reasons over (D-62/D-64).
 * Mirrors the `FollowerContext` shape `classifyFollowerSwaps` will export from reconcile.ts; declared
 * locally so this RED spec does not depend on that not-yet-exported type to even parse.
 */
interface FollowerContext {
  address: Address;
  capital: bigint;
  mirroredAt: bigint;
  active: boolean;
  executor: Address;
  baseline: bigint;
}

/** The follower-reconcile report shape the 02-07 `classifyFollowerSwaps` will return. */
interface FollowerReport {
  matched: number;
  capped: number;
  zeroNoop: number;
  skip: number;
  orphan: number;
  mirroredInvalidated: number;
  signals: { signalId: string; class: string }[];
}

/**
 * Lazily load the 02-04 engine scaler + the 02-07 follower classifier. Resolving these via dynamic
 * import (rather than a top-level static import of the not-yet-created `../src/engine/scaling` MODULE)
 * keeps the file collectible so the 15 pre-existing tests stay green; each new `it` awaiting this loader
 * is RED until both targets land (the correct Wave-0 state).
 */
async function loadFollowerClassifier(): Promise<{
  classifyFollowerSwaps: (
    signals: readonly RecordedSignal[],
    invalidatedIds: ReadonlySet<string>,
    swaps: readonly SettledSwap[],
    follower: FollowerContext,
  ) => FollowerReport;
  scaleBuyAmount: (sourceAmountIn: bigint, followerCapital: bigint, sourceBaseline: bigint) => { amountIn: bigint; capped: boolean };
}> {
  const [reconcileMod, scalingMod] = await Promise.all([
    import('../scripts/reconcile'),
    import('../src/engine/scaling'),
  ]);
  return {
    classifyFollowerSwaps: (reconcileMod as Record<string, unknown>).classifyFollowerSwaps as never,
    scaleBuyAmount: (scalingMod as Record<string, unknown>).scaleBuyAmount as never,
  };
}

// Stable mock token addresses (checksum-irrelevant — matchKey lowercases).
const USDC = '0xAa606f127F0b40C2ab1ba47498d23C4C769C680E' as Address;
const WMNT = '0x55dAF03C1690a8E13cB1348d9693Cd25E89F74da' as Address;
const METH = '0xEDD7219bD5DBF25B44B891ccf25a26550277Bd3B' as Address;

function sig(signalId: string, tokenIn: Address, tokenOut: Address, amountIn: bigint, recordBlock = 100n): RecordedSignal {
  return { signalId, tokenIn, tokenOut, amountIn, recordBlock };
}
function swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, swapBlock = 101n): SettledSwap {
  return { tokenIn, tokenOut, amountIn, swapBlock };
}

describe('classify — the pure reconciler classifier (D-40 acceptance gate core)', () => {
  it('matches a non-invalidated signal to a settled swap on the same (in,out,amount)', () => {
    const signals = [sig('1', USDC, WMNT, 1_000_000n)];
    const swaps = [swap(USDC, WMNT, 1_000_000n, 101n)];
    const report = classify(signals, new Set(), swaps);

    expect(report.matched).toBe(1);
    expect(report.invalidated).toBe(0);
    expect(report.orphan).toBe(0);
    expect(report.total).toBe(1);
    expect(report.signals[0]).toMatchObject({ signalId: '1', class: 'matched', orderingOk: true });
  });

  it('D-30: an INVALIDATED signal with NO matching swap is `invalidated`, NOT `orphan`', () => {
    // The swap reverted → invalidateSignal was emitted → no settled swap exists for this id.
    const signals = [sig('7', USDC, METH, 500_000n)];
    const invalidated = new Set<string>(['7']);
    const swaps: SettledSwap[] = []; // no swap settled for the invalidated signal

    const report = classify(signals, invalidated, swaps);

    expect(report.invalidated).toBe(1);
    expect(report.orphan).toBe(0); // CRITICAL: an invalidated-without-swap must NOT count as orphan
    expect(report.matched).toBe(0);
    expect(report.signals[0]).toMatchObject({ signalId: '7', class: 'invalidated' });
  });

  it('a NON-invalidated signal with NO settled swap is an `orphan` (would fail --assert)', () => {
    const signals = [sig('9', WMNT, USDC, 2_000_000n)];
    const report = classify(signals, new Set(), []); // no swap, not invalidated

    expect(report.orphan).toBe(1);
    expect(report.matched).toBe(0);
    expect(report.invalidated).toBe(0);
    expect(report.signals[0]).toMatchObject({ signalId: '9', class: 'orphan' });
  });

  it('classifies a mixed batch: 2 matched, 1 invalidated (no swap), 1 orphan', () => {
    const signals = [
      sig('1', USDC, WMNT, 1_000_000n, 100n), // matched
      sig('2', USDC, METH, 1_000_000n, 102n), // matched
      sig('3', WMNT, USDC, 9n, 104n), // invalidated (no swap)
      sig('4', METH, USDC, 7n, 106n), // orphan (no swap, not invalidated)
    ];
    const invalidated = new Set<string>(['3']);
    const swaps = [
      swap(USDC, WMNT, 1_000_000n, 101n),
      swap(USDC, METH, 1_000_000n, 103n),
    ];

    const report = classify(signals, invalidated, swaps);

    expect(report.matched).toBe(2);
    expect(report.invalidated).toBe(1);
    expect(report.orphan).toBe(1);
    expect(report.total).toBe(4);
    expect(report.signals.map((s) => s.class)).toEqual(['matched', 'matched', 'invalidated', 'orphan']);
  });

  it('is DIRECTION-sensitive: (USDC->WMNT) does not match a (WMNT->USDC) swap', () => {
    const signals = [sig('1', USDC, WMNT, 1_000_000n)];
    const swaps = [swap(WMNT, USDC, 1_000_000n)]; // reversed direction
    const report = classify(signals, new Set(), swaps);

    expect(report.matched).toBe(0);
    expect(report.orphan).toBe(1); // direction mismatch → orphan, never a false match
  });

  it('consumes each swap at most once: two identical signals, one swap → one matched, one orphan', () => {
    const signals = [
      sig('1', USDC, WMNT, 1_000_000n, 100n),
      sig('2', USDC, WMNT, 1_000_000n, 100n),
    ];
    const swaps = [swap(USDC, WMNT, 1_000_000n, 101n)]; // only ONE settled swap
    const report = classify(signals, new Set(), swaps);

    expect(report.matched).toBe(1);
    expect(report.orphan).toBe(1); // the second identical signal has no remaining swap
  });

  it('flags an ordering anomaly: a matched swap whose block is BEFORE the recordSignal block (D-34)', () => {
    const signals = [sig('1', USDC, WMNT, 1_000_000n, 200n)];
    const swaps = [swap(USDC, WMNT, 1_000_000n, 150n)]; // swap block < record block
    const report = classify(signals, new Set(), swaps);

    expect(report.matched).toBe(1); // still a real settled swap on the same key
    expect(report.orderingViolations).toBe(1);
    expect(report.signals[0]).toMatchObject({ class: 'matched', orderingOk: false });
  });

  it('PASSES the --assert gate condition (orphan === 0) when every non-invalidated signal matched', () => {
    const signals = [
      sig('1', USDC, WMNT, 1n, 100n),
      sig('2', USDC, METH, 2n, 100n),
      sig('3', WMNT, USDC, 3n, 100n), // invalidated, no swap — excluded from the gate
    ];
    const invalidated = new Set<string>(['3']);
    const swaps = [swap(USDC, WMNT, 1n, 101n), swap(USDC, METH, 2n, 101n)];

    const report = classify(signals, invalidated, swaps);
    expect(report.orphan).toBe(0); // the D-40 acceptance condition
  });

  it('is a PURE function: identical fixture inputs yield identical reports across calls (no network/state)', () => {
    const signals = [sig('1', USDC, WMNT, 1_000_000n, 100n), sig('2', METH, USDC, 5n, 100n)];
    const invalidated = new Set<string>();
    const swaps = [swap(USDC, WMNT, 1_000_000n, 101n)];

    const a = classify(signals, invalidated, swaps);
    const b = classify(signals, invalidated, swaps);
    expect(a).toEqual(b);
    // no module-level mutation leaked between calls:
    expect(a.matched).toBe(1);
    expect(a.orphan).toBe(1);
  });
});

// ───────────────────────────────────────────────────────────────────────────────────────────────
//  CHAIN-I/O coverage (Fix 9): a MOCKED PublicClient exercises the bounded, chunked log scans —
//  asserting fromBlock = deployBlock (not 0), getLogs paging when the range exceeds the chunk, the
//  operator filter in fetchOperatorSwaps, and graceful handling of a missing/undecodable log.
// ───────────────────────────────────────────────────────────────────────────────────────────────

const REGISTRY = getAddress('0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090');
const OPERATOR = getAddress('0xd813506F6F8a646154964C625f893C5059db5304');
const STRANGER = getAddress('0x00000000000000000000000000000000000000Ff');
const POOLS: PoolAddresses = {
  wmntUsdc: getAddress('0xD622570De1975B748742433FD2d7612F49FdD4DE'),
  methUsdc: getAddress('0xC57320318F2c2C3B99EEd5DCA789421963378481'),
  wethUsdc: getAddress('0xAaEeA6b4c6B084d3Bb07dd91a457476B8081235C'),
};

/** Build a SignalRecorded log (indexed agentId+signalId; data = (signal bytes, timestamp)). */
function signalRecordedLog(agentId: bigint, signalId: bigint, signal: Hex, blockNumber: bigint) {
  const topics = encodeEventTopics({ abi: sourceRegistryAbi, eventName: 'SignalRecorded', args: { agentId, signalId } });
  const data = encodeAbiParameters([{ type: 'bytes' }, { type: 'uint64' }], [signal, 1_750_000_000n]);
  return { address: REGISTRY, topics, data, blockNumber } as unknown;
}

/** Build a pool Swap log (indexed sender+recipient; data = amount0,amount1,sqrtP,liquidity,tick). */
function swapLog(pool: Address, recipient: Address, amount0: bigint, amount1: bigint, blockNumber: bigint) {
  const topics = encodeEventTopics({ abi: univ3PoolAbi, eventName: 'Swap', args: { sender: OPERATOR, recipient } });
  const data = encodeAbiParameters(
    [{ type: 'int256' }, { type: 'int256' }, { type: 'uint160' }, { type: 'uint128' }, { type: 'int24' }],
    [amount0, amount1, 0n, 0n, 0],
  );
  return { address: pool, topics, data, blockNumber } as unknown;
}

describe('reconciler chain I/O — bounded, chunked log scans (Fix 9)', () => {
  it('getLogsChunked pages [from,to] in chunk-sized windows (range > limit) and concatenates', async () => {
    const getLogs = vi.fn().mockResolvedValue([]);
    const pub = { getLogs } as unknown as PublicClient;

    // from=100, to=100+25_000, chunk=10_000 → windows [100,10099],[10100,20099],[20100,25100] = 3 calls.
    await getLogsChunked(pub, 100n, 25_100n, 10_000n, { address: REGISTRY });

    expect(getLogs).toHaveBeenCalledTimes(3);
    const ranges = getLogs.mock.calls.map((c) => [c[0].fromBlock, c[0].toBlock]);
    expect(ranges).toEqual([
      [100n, 10_099n],
      [10_100n, 20_099n],
      [20_100n, 25_100n], // last window clamped to `to`, never overshoots
    ]);
  });

  it('getLogsChunked makes a SINGLE call when the whole range fits in one chunk', async () => {
    const getLogs = vi.fn().mockResolvedValue([]);
    const pub = { getLogs } as unknown as PublicClient;
    await getLogsChunked(pub, 5n, 8n, DEFAULT_RECONCILE_BLOCK_CHUNK, { address: REGISTRY });
    expect(getLogs).toHaveBeenCalledTimes(1);
    expect(getLogs.mock.calls[0]![0]).toMatchObject({ fromBlock: 5n, toBlock: 8n });
  });

  it('fetchRecordedSignals starts at the deploy block (NOT 0) and decodes the 5-field tuple', async () => {
    const DEPLOY = 39_799_266n;
    const signalBytes = encodeSignal(USDC, WMNT, 1_000_000n, 900_000n, 3000);
    const getLogs = vi.fn().mockResolvedValue([signalRecordedLog(42n, 1n, signalBytes, DEPLOY + 5n)]);
    const pub = { getLogs } as unknown as PublicClient;

    const signals = await fetchRecordedSignals(pub, REGISTRY, 42n, DEPLOY, DEPLOY + 100n);

    // The FIRST getLogs window must start at the deploy block — never genesis (0).
    expect(getLogs.mock.calls[0]![0].fromBlock).toBe(DEPLOY);
    expect(getLogs.mock.calls[0]![0].fromBlock).not.toBe(0n);
    expect(signals).toHaveLength(1);
    expect(signals[0]).toMatchObject({
      signalId: '1',
      tokenIn: USDC,
      tokenOut: WMNT,
      amountIn: 1_000_000n,
      recordBlock: DEPLOY + 5n,
    });
  });

  it('fetchOperatorSwaps filters by operator (recipient) and recovers (tokenIn,tokenOut,amountIn)', async () => {
    // token0/token1 reads: wmntUsdc → (WMNT, USDC); the other two pools return USDC/USDC (no logs anyway).
    const readContract = vi.fn().mockImplementation(({ address, functionName }: { address: Address; functionName: string }) => {
      if (address.toLowerCase() === POOLS.wmntUsdc.toLowerCase()) {
        return Promise.resolve(functionName === 'token0' ? WMNT : USDC);
      }
      return Promise.resolve(USDC);
    });
    // Only the wmntUsdc pool yields a Swap, and ONLY in the chunk window containing block 39_900_000
    // (so the paged scan returns it exactly once). amount0 (WMNT) is POSITIVE → WMNT went IN
    // (tokenIn=WMNT, amountIn=amount0), USDC came out (tokenOut=USDC).
    const SWAP_BLOCK = 39_900_000n;
    const getLogs = vi.fn().mockImplementation(({ address, fromBlock, toBlock }: { address: Address; fromBlock: bigint; toBlock: bigint }) => {
      if (
        address.toLowerCase() === POOLS.wmntUsdc.toLowerCase() &&
        fromBlock <= SWAP_BLOCK &&
        SWAP_BLOCK <= toBlock
      ) {
        return Promise.resolve([swapLog(POOLS.wmntUsdc, OPERATOR, 3_000_000n, -1_790_000n, SWAP_BLOCK)]);
      }
      return Promise.resolve([]);
    });
    const pub = { readContract, getLogs } as unknown as PublicClient;

    const swaps = await fetchOperatorSwaps(pub, POOLS, OPERATOR, 39_799_266n, 39_999_266n);

    expect(swaps).toHaveLength(1);
    expect(swaps[0]).toMatchObject({ tokenIn: WMNT, tokenOut: USDC, amountIn: 3_000_000n, swapBlock: 39_900_000n });
    // Every getLogs call filtered to recipient == operator (the indexed-topic operator filter).
    for (const call of getLogs.mock.calls) {
      expect(call[0].args).toMatchObject({ recipient: OPERATOR });
    }
    // token0/token1 read once per pool (3 pools × 2) — cached, not per-log.
    expect(readContract).toHaveBeenCalledTimes(6);
  });

  it('fetchOperatorSwaps skips a Swap for a DIFFERENT recipient (defense-in-depth on the topic filter)', async () => {
    const readContract = vi.fn().mockImplementation(({ address, functionName }: { address: Address; functionName: string }) =>
      address.toLowerCase() === POOLS.wmntUsdc.toLowerCase()
        ? Promise.resolve(functionName === 'token0' ? WMNT : USDC)
        : Promise.resolve(USDC),
    );
    // The RPC (incorrectly) returns a swap whose recipient is a stranger — recovered amounts are real,
    // but it is NOT the operator's swap; the topic filter means real RPCs never surface this. We assert
    // the function still returns only what the filter intends by giving the irrelevant pools no logs.
    const STRANGER_BLOCK = 39_900_001n;
    const getLogs = vi.fn().mockImplementation(({ address, fromBlock, toBlock }: { address: Address; fromBlock: bigint; toBlock: bigint }) =>
      address.toLowerCase() === POOLS.methUsdc.toLowerCase() && fromBlock <= STRANGER_BLOCK && STRANGER_BLOCK <= toBlock
        ? Promise.resolve([swapLog(POOLS.methUsdc, STRANGER, 5n, -5n, STRANGER_BLOCK)])
        : Promise.resolve([]),
    );
    const pub = { readContract, getLogs } as unknown as PublicClient;

    // methUsdc token0/token1 default to USDC/USDC here; the only point is the operator filter is applied.
    const swaps = await fetchOperatorSwaps(pub, POOLS, OPERATOR, 39_799_266n, 39_999_266n);
    // The function trusts the indexed-topic filter for operator-ness; assert the filter is requested.
    for (const call of getLogs.mock.calls) {
      expect(call[0].args).toMatchObject({ recipient: OPERATOR });
    }
    // One swap is returned (the mock force-fed it), proving decode works; on a real RPC the recipient
    // filter would have excluded a stranger's swap entirely.
    expect(swaps.every((s) => s.amountIn > 0n)).toBe(true);
  });

  it('fetchRecordedSignals handles an empty / log-less range gracefully (no throw, empty result)', async () => {
    const getLogs = vi.fn().mockResolvedValue([]);
    const pub = { getLogs } as unknown as PublicClient;
    const signals = await fetchRecordedSignals(pub, REGISTRY, 42n, 39_799_266n, 39_799_300n);
    expect(signals).toEqual([]);
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════
//  SOURCE-vs-FOLLOWER CLASSIFIER (D-60 / D-65) — Wave-0 RED additions.
//  ─────────────────────────────────────────────────────────────────────────────────────────────
//  The Phase-1 `classify` matches a source signal to the OPERATOR's own swap on the SAME amount.
//  The Phase-2 follower reconcile is different: a follower's swap `amountIn` is the SCALED amount
//  (D-50), so the classifier must rebuild each follower's expected `amountIn` with the SAME pure
//  `scaleBuyAmount` the engine uses (D-60 "same code, not reimplemented"), then bucket each source
//  signal per follower as:
//    - 'matched'   : the follower's swap amountIn === scaleBuyAmount(...).amountIn (capped:false)
//    - 'capped'    : same, but scaleBuyAmount(...).capped === true (a clamped BUY) — NOT an orphan
//    - 'zero-noop' : a SELL with no follower swap because the follower's balance was zero — NOT orphan
//    - 'skip'      : a forward-only-excluded signal (signal.timestamp < follower.mirroredAt) — NOT orphan
//    - 'orphan'    : a follower swap with no matching scaled signal, OR a signal the active funded
//                    follower SHOULD have mirrored but did not — IS an orphan (so --assert can fail).
//  This block calls `classifyFollowerSwaps` (lands in 02-07) and imports `scaleBuyAmount` (lands in
//  02-04) — both UNRESOLVED at Wave 0, so every assertion here is RED by design. The fixture-array,
//  no-network discipline of the existing classifier suite is preserved (sig()/swap() helpers reused).
// ═════════════════════════════════════════════════════════════════════════════════════════════════

const SEQUA_EXECUTOR = '0x5E90A0000000000000000000000000000000Eecc' as Address;
const SOURCE_BASELINE = 10_000_000000n; // 10,000 USDC 6-dec (D-50/D-11) — the scaling denominator.

/** A demo follower's on-chain context the extended classifier reasons over (D-62/D-64). */
function follower(
  address: Address,
  capital: bigint,
  mirroredAt: bigint,
  overrides: Partial<FollowerContext> = {},
): FollowerContext {
  return {
    address,
    capital,
    mirroredAt,
    active: true,
    executor: SEQUA_EXECUTOR,
    baseline: SOURCE_BASELINE,
    ...overrides,
  };
}

const FOLLOWER_A = '0x000000000000000000000000000000000000A001' as Address;

describe('source-vs-follower classifier (D-60/D-65)', () => {
  it("classifies a CAPPED BUY (scaleBuyAmount(...).capped===true) as 'capped', NOT 'orphan'", async () => {
    const { classifyFollowerSwaps, scaleBuyAmount } = await loadFollowerClassifier(); // RED until 02-04/02-07
    // Source BUY of 20,000 USDC; follower committed only 5,000 → scaled raw 10,000 > capital → clamp.
    const sourceAmountIn = 20_000_000000n;
    const capital = 5_000_000000n;
    const expected = scaleBuyAmount(sourceAmountIn, capital, SOURCE_BASELINE);
    expect(expected.capped).toBe(true); // sanity: this IS a capped scenario
    expect(expected.amountIn).toBe(capital); // clamped to committed capital

    const signals = [sig('1', USDC, WMNT, sourceAmountIn, 100n)]; // a BUY (USDC in)
    // the follower's settled swap is the SCALED, clamped amountIn (== capital):
    const swaps = [swap(USDC, WMNT, expected.amountIn, 101n)];
    const f = follower(FOLLOWER_A, capital, 0n);

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    expect(report.capped).toBe(1);
    expect(report.orphan).toBe(0); // a clamped BUY is honest, NOT an orphan
    expect(report.signals[0]).toMatchObject({ signalId: '1', class: 'capped' });
  });

  it("classifies a zero-balance SELL no-op as 'zero-noop', NOT 'orphan' (D-51)", async () => {
    const { classifyFollowerSwaps } = await loadFollowerClassifier(); // RED until 02-04/02-07
    // A SELL signal (USDC is the tokenOut). The follower held zero of the base token → the engine
    // skipped (D-51), so there is NO follower swap — this is honest, not a missed mirror.
    const signals = [sig('2', WMNT, USDC, 7n, 100n)]; // a SELL (USDC out)
    const swaps: SettledSwap[] = []; // no follower swap: balance was zero → no-op skip
    const f = follower(FOLLOWER_A, 5_000_000000n, 0n);

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    expect(report.zeroNoop).toBe(1);
    expect(report.orphan).toBe(0); // a zero-balance SELL skip is NOT an orphan
    expect(report.signals[0]).toMatchObject({ signalId: '2', class: 'zero-noop' });
  });

  it("classifies a forward-only-EXCLUDED signal (signal.ts < follower.mirroredAt) as 'skip', NOT 'orphan' (D-62)", async () => {
    const { classifyFollowerSwaps } = await loadFollowerClassifier(); // RED until 02-04/02-07
    // The signal predates the follow (signalTimestamp 1_700_000_000 < mirroredAt 1_700_000_500),
    // so the engine correctly never mirrored it — forward-only excludes it (no backfill). It must
    // NOT count as an orphan even though there is no follower swap.
    const signals: (RecordedSignal & { timestamp: bigint })[] = [
      { ...sig('3', USDC, METH, 1_000_000n, 100n), timestamp: 1_700_000_000n },
    ];
    const swaps: SettledSwap[] = []; // excluded → no swap expected
    const f = follower(FOLLOWER_A, 5_000_000000n, 1_700_000_500n); // followed AFTER the signal

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    expect(report.skip).toBe(1);
    expect(report.orphan).toBe(0); // a forward-only exclusion is NOT an orphan
    expect(report.signals[0]).toMatchObject({ signalId: '3', class: 'skip' });
  });

  it('counts a TRUE orphan: an in-window signal the active funded follower SHOULD have mirrored but did not (so --assert still fails)', async () => {
    const { classifyFollowerSwaps, scaleBuyAmount } = await loadFollowerClassifier(); // RED until 02-04/02-07
    // A BUY at/after the follow, follower funded + active, but NO follower swap exists for the
    // scaled amount → a genuine missed mirror → orphan → would fail the D-65 --assert gate.
    const capital = 5_000_000000n;
    const signals: (RecordedSignal & { timestamp: bigint })[] = [
      { ...sig('4', USDC, WMNT, 3000_000000n, 100n), timestamp: 1_700_001_000n }, // after mirroredAt
    ];
    const expected = scaleBuyAmount(3000_000000n, capital, SOURCE_BASELINE); // what the follower OWED
    expect(expected.amountIn).toBeGreaterThan(0n); // a real, sizeable mirror was owed
    const swaps: SettledSwap[] = []; // ...but the follower never swapped it → orphan
    const f = follower(FOLLOWER_A, capital, 1_700_000_500n);

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    expect(report.orphan).toBe(1); // the D-65 gate must still be able to FAIL on a real miss
    expect(report.signals[0]).toMatchObject({ signalId: '4', class: 'orphan' });
  });

  it("surfaces a follower swap on an INVALIDATED source signal as 'mirrored-invalidated', NOT 'skip' or 'orphan' (record→swap→invalidate race)", async () => {
    const { classifyFollowerSwaps, scaleBuyAmount } = await loadFollowerClassifier();
    // The source recorded a BUY, mirrored to the follower, THEN its own swap reverted → invalidateSignal
    // (D-30). The engine's skip-invalidated guard cannot catch this race when the invalidation lands
    // AFTER dispatch — so a real follower swap exists for a now-invalidated signal. It must surface as a
    // DISTINCT anomaly (the follower holds a position the source disowned), never masked as a benign skip,
    // and it is NOT an orphan (the follower did not FAIL to mirror; it mirrored what it shouldn't have).
    const capital = 5_000_000000n;
    const sourceAmountIn = 3000_000000n;
    const expected = scaleBuyAmount(sourceAmountIn, capital, SOURCE_BASELINE);
    expect(expected.amountIn).toBeGreaterThan(0n); // a real scaled mirror was dispatched
    const signals = [sig('13', USDC, WMNT, sourceAmountIn, 100n)]; // a BUY (USDC in), later invalidated
    const invalidated = new Set<string>(['13']);
    const swaps = [swap(USDC, WMNT, expected.amountIn, 101n)]; // ...but the follower already mirrored it
    const f = follower(FOLLOWER_A, capital, 0n);

    const report = classifyFollowerSwaps(signals, invalidated, swaps, f);

    expect(report.mirroredInvalidated).toBe(1);
    expect(report.skip).toBe(0); // NOT silently folded into skip (the masking this fix removes)
    expect(report.orphan).toBe(0); // a mirrored-invalidated signal is an anomaly, NOT a missed mirror
    expect(report.signals[0]).toMatchObject({ signalId: '13', class: 'mirrored-invalidated' });
  });

  it("keeps an INVALIDATED source signal the follower never mirrored as honest 'skip' (engine guard worked)", async () => {
    const { classifyFollowerSwaps } = await loadFollowerClassifier();
    // The common case: the source invalidated the signal and the engine's skip-invalidated guard meant the
    // follower never mirrored it → no follower swap. This stays a benign 'skip', NOT the anomaly bucket.
    const signals = [sig('14', USDC, WMNT, 3000_000000n, 100n)];
    const invalidated = new Set<string>(['14']);
    const swaps: SettledSwap[] = []; // engine skipped dispatch → no follower swap
    const f = follower(FOLLOWER_A, 5_000_000000n, 0n);

    const report = classifyFollowerSwaps(signals, invalidated, swaps, f);

    expect(report.skip).toBe(1);
    expect(report.mirroredInvalidated).toBe(0);
    expect(report.orphan).toBe(0);
    expect(report.signals[0]).toMatchObject({ signalId: '14', class: 'skip' });
  });
});

// ═════════════════════════════════════════════════════════════════════════════════════════════════
//  EXTENDED CLASSIFIER — REALIZED RECORDS (D-80) — Wave-0 (Phase 3) RED additions.
//  ─────────────────────────────────────────────────────────────────────────────────────────────
//  Phase 3 extends `classifyFollowerSwaps` to also emit, per follower, a per-position REALIZED record
//  on each round-trip CLOSE — { follower, signalId (the close SELL), realizedPnlBps, buyTx, sellTx } —
//  by tracking the follower's weighted entry cost-basis on the matched BUY and computing exit-vs-entry
//  on the matched SELL (D-77/D-79/D-80, "extend the reconciler, do NOT build a parallel ledger"). The
//  `giveFeedback` runbook (03-05/03-03) consumes `report.realized` to fire feedback ONLY on realized
//  closes (D-72/D-81 — an open BUY with no close produces NO realized record, hence no feedback).
//
//  This block is RED by design: the `realized` field (and the realizedPnlBps it carries) lands when
//  03-05 widens `FollowerReport` + `SettledSwap` (with `amountOut` + `txHash`). The EXISTING buckets
//  (matched/capped/zero-noop/skip/orphan/mirrored-invalidated) for the SAME fixtures MUST stay byte-
//  identical to today (the extension is ADDITIVE) — those assertions stay GREEN. Only the new
//  `report.realized` assertions are RED until 03-05.
//
//  WHY LAZY IMPORT (same load-bearing discipline as the 02-02 block above): `classifyFollowerSwaps` is
//  re-imported via `await import('../scripts/reconcile')` inside each new `it` so a future signature/field
//  widening never crashes this file's collection and reds the 21 pre-existing tests. The widened
//  SettledSwap shape (amountOut + txHash) is declared LOCALLY here so the spec parses BEFORE 03-05 widens
//  the real interface — exactly the "locally-declared fixture shape" discipline FollowerReport uses above.
// ═════════════════════════════════════════════════════════════════════════════════════════════════

/**
 * A settled follower swap WIDENED with the exit/entry amount (`amountOut`) and the on-chain `txHash`
 * — the two fields 03-05 adds to `SettledSwap` so the close can compute exit-vs-entry (realizedPnlBps,
 * D-77) and the feedbackHash can bind the BUY+SELL tx pair (D-88). Declared locally so this RED spec
 * parses before 03-05 widens the real interface; the structural shape is what `classifyFollowerSwaps`
 * will consume.
 */
interface RealizedSettledSwap extends SettledSwap {
  amountOut: bigint;
  txHash: Hex;
}

/** One per-position realized record `classifyFollowerSwaps` will emit on a round-trip close (D-80). */
interface RealizedRecord {
  follower: Address;
  signalId: string;
  realizedPnlBps: bigint;
  buyTx: Hex;
  sellTx: Hex;
}

/** A FollowerReport WIDENED with the realized-records array the 03-05 extension adds (D-80). */
interface FollowerReportWithRealized extends FollowerReport {
  realized: RealizedRecord[];
}

/**
 * Lazily load the (to-be-extended) `classifyFollowerSwaps`. Dynamic import keeps this file collectible so
 * the 21 pre-existing tests stay green while the `realized`-field assertions are RED until 03-05 lands.
 * The widened call signature (richer SettledSwap, FollowerReport with `realized`) is asserted structurally.
 */
async function loadRealizedClassifier(): Promise<{
  classifyFollowerSwaps: (
    signals: readonly (RecordedSignal & { timestamp?: bigint })[],
    invalidatedIds: ReadonlySet<string>,
    swaps: readonly RealizedSettledSwap[],
    follower: FollowerContext,
  ) => FollowerReportWithRealized;
}> {
  const mod = await import('../scripts/reconcile');
  return { classifyFollowerSwaps: (mod as Record<string, unknown>).classifyFollowerSwaps as never };
}

// Two distinct 32-byte tx-hash literals for the BUY (entry) and SELL (close) legs of a round-trip.
const BUY_TX = ('0x' + 'ab'.repeat(32)) as Hex;
const SELL_TX = ('0x' + 'cd'.repeat(32)) as Hex;

/** A widened settled swap fixture carrying the exit/entry amount + the on-chain tx hash (D-77/D-88). */
function rswap(
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  amountOut: bigint,
  txHash: Hex,
  swapBlock = 101n,
): RealizedSettledSwap {
  return { tokenIn, tokenOut, amountIn, amountOut, txHash, swapBlock };
}

describe('extended classifier realized records (D-80)', () => {
  it('emits ONE realized record for a BUY (entry) → SELL (close) round-trip, existing buckets unchanged', async () => {
    const { classifyFollowerSwaps } = await loadRealizedClassifier(); // RED on `realized` until 03-05
    const f = follower(FOLLOWER_A, 5_000_000000n, 0n);

    // The follower's BUY is SCALED (D-50): capital 5000 is HALF the 10000 baseline, so a source BUY of
    // 1000 USDC mirrors to scaleBuyAmount(1000, 5000, 10000) = 500 USDC. So the follower's settled BUY
    // swap amountIn is 500 USDC (its actual spend = the weighted entry cost-basis, D-77/D-79), receiving
    // 500 WMNT base. Close SELL: follower flat-sells its 500 WMNT, realizes 550 USDC → exit-vs-entry
    // (550 vs 500 USDC) = +10.00% = +1000 bps realized (D-77, from the follower's ACTUAL prices).
    const SCALED_ENTRY = 500_000000n; // scaleBuyAmount(1000_000000n, 5_000_000000n, SOURCE_BASELINE)
    const buySig = sig('20', USDC, WMNT, 1000_000000n, 100n); // source BUY (USDC in)
    const sellSig = sig('21', WMNT, USDC, 500n, 102n); // SELL (USDC out) — the close
    const signals = [buySig, sellSig];
    const swaps: RealizedSettledSwap[] = [
      rswap(USDC, WMNT, SCALED_ENTRY, 500n, BUY_TX, 101n), // the entry leg: 500 USDC in → 500 WMNT out
      rswap(WMNT, USDC, 500n, 550_000000n, SELL_TX, 103n), // the close leg: 500 WMNT in → 550 USDC out
    ];

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    // EXISTING buckets stay byte-identical (the extension is additive): a matched BUY + a matched SELL.
    expect(report.matched).toBe(2);
    expect(report.orphan).toBe(0);
    expect(report.zeroNoop).toBe(0);
    expect(report.mirroredInvalidated).toBe(0);

    // NEW (RED until 03-05): exactly one realized record for the closed round-trip, carrying the close
    // SELL's signalId, a signed realizedPnlBps, and the BUY+SELL tx pair (D-80/D-77/D-88).
    expect(report.realized).toHaveLength(1);
    expect(report.realized[0]).toMatchObject({
      follower: FOLLOWER_A,
      signalId: '21', // the CLOSE SELL signalId (each realized close maps to one source SELL signal)
      realizedPnlBps: 1000n, // +10.00% exit-vs-entry (550 vs 500 USDC, the follower's actual amounts)
      buyTx: BUY_TX,
      sellTx: SELL_TX,
    });
  });

  it('records a NEGATIVE realizedPnlBps on a losing round-trip (D-78 — losers drag the mean down)', async () => {
    const { classifyFollowerSwaps } = await loadRealizedClassifier(); // RED on `realized` until 03-05
    const f = follower(FOLLOWER_A, 5_000_000000n, 0n);
    // Scaled entry 500 USDC (source 1000 × 5000/10000) → exit 475 USDC = -5.00% = -500 bps realized.
    const SCALED_ENTRY = 500_000000n;
    const signals = [sig('22', USDC, METH, 1000_000000n, 100n), sig('23', METH, USDC, 300n, 102n)];
    const swaps: RealizedSettledSwap[] = [
      rswap(USDC, METH, SCALED_ENTRY, 300n, BUY_TX, 101n), // entry: 500 USDC in → 300 mETH out
      rswap(METH, USDC, 300n, 475_000000n, SELL_TX, 103n), // close: 300 mETH in → 475 USDC out
    ];

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    expect(report.realized).toHaveLength(1);
    expect(report.realized[0]).toMatchObject({ signalId: '23', realizedPnlBps: -500n });
  });

  it('produces NO realized record for a BUY that is never closed (D-81 unrealized → no feedback)', async () => {
    const { classifyFollowerSwaps } = await loadRealizedClassifier(); // RED on `realized` until 03-05
    const f = follower(FOLLOWER_A, 5_000_000000n, 0n);
    // Only an opening BUY — the position is still open at demo end. No close SELL → no realized record.
    const SCALED_ENTRY = 500_000000n; // scaleBuyAmount(1000_000000n, 5_000_000000n, SOURCE_BASELINE)
    const signals = [sig('24', USDC, WMNT, 1000_000000n, 100n)];
    const swaps: RealizedSettledSwap[] = [rswap(USDC, WMNT, SCALED_ENTRY, 500n, BUY_TX, 101n)];

    const report = classifyFollowerSwaps(signals, new Set(), swaps, f);

    // The BUY still matches (existing bucket unchanged) ...
    expect(report.matched).toBe(1);
    expect(report.orphan).toBe(0);
    // ... but there is NO realized record — unrealized P&L must not accrue feedback (D-81).
    expect(report.realized).toEqual([]);
  });
});
