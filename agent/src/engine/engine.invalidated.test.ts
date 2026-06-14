// src/engine/engine.invalidated.test.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  SKIP-INVALIDATED-BEFORE-DISPATCH (mirror-fidelity guard, D-30). The source's hot path is a 2-tx
//  flow: recordSignal → swap → (on a thin-pool/slippage revert) invalidateSignal. Because the mirror
//  engine polls on its own ~7s cadence (D-67), by the time it ingests a SignalRecorded the source may
//  have ALREADY invalidated it. Mirroring a signal the source disowned breaks fidelity (followers would
//  hold a position the source does not). `pollOnce` therefore re-reads the SignalInvalidated set over the
//  poll window and SKIPS dispatch for any invalidated signalId — strictly BEFORE fetching followers or
//  signing a single executeTrade.
//
//  These tests drive the REAL `pollOnce` (scripts/engine.ts) against a MOCKED public client (getLogs /
//  getBlockNumber) — the same fixture-log discipline as test/reconcile.test.ts — with the dispatch,
//  follower-discovery, and cursor side-effects mocked so the assertion is purely about the dispatch
//  DECISION. The real fetchInvalidatedIds (reconcile.ts, D-40 reuse) runs against the mocked logs. The
//  forward-only (D-62) and isolate+skip (D-61) paths are left untouched — this guard only adds a skip
//  ahead of them, and the valid-signal case below proves the normal dispatch path still fires.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  encodeEventTopics,
  encodeAbiParameters,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
  type Account,
} from 'viem';
import { sourceRegistryAbi } from '../chain/abis';
import { encodeSignal } from '../chain/reconcile-shared';
import { createEngineHealthStatus } from '../health';
import type { EngineConfig } from './engineConfig';
import type { DispatchResult } from './dispatch';

// Mock the dispatch + follower-discovery + cursor effects so pollOnce is exercised in isolation. The
// paths resolve (from this test in src/engine/) to the SAME absolute modules engine.ts imports as
// '../src/engine/{dispatch,followers,cursor}', so the mocks intercept the engine's imports too.
vi.mock('./dispatch', () => ({ dispatchToFollower: vi.fn() }));
vi.mock('./followers', () => ({ fetchActiveFollowers: vi.fn() }));
vi.mock('./cursor', () => ({ readCursor: vi.fn(() => 0n), writeCursor: vi.fn() }));

import { pollOnce } from '../../scripts/engine';
import { dispatchToFollower } from './dispatch';
import { fetchActiveFollowers } from './followers';
import { writeCursor } from './cursor';

// Valid checksummed addresses (lowercase input → getAddress never throws on a bad checksum).
const USDC = getAddress('0xaa606f127f0b40c2ab1ba47498d23c4c769c680e');
const WMNT = getAddress('0x55daf03c1690a8e13cb1348d9693cd25e89f74da');
const METH = getAddress('0xedd7219bd5dbf25b44b891ccf25a26550277bd3b');
const WETH = getAddress('0x4444444444444444444444444444444444444444');
const REGISTRY = getAddress('0x9d23f4b25442d6fba4529a3fd1f1b3b5b9e3f090');
const SEQUA_EXECUTOR = getAddress('0x5e90a0000000000000000000000000000000eecc');
const QUOTER = getAddress('0x1111111111111111111111111111111111111111');
const SWAP_ROUTER = getAddress('0x2222222222222222222222222222222222222222');
const FOLLOW_REGISTRY = getAddress('0x3333333333333333333333333333333333333333');
const FOLLOWER = getAddress('0x000000000000000000000000000000000000a001');

const AGENT_ID = 42n;
const FEE = 3000;
const SIGNAL_TS = 1_750_000_000n; // a realistic uint64 block.timestamp

/** A minimal-but-complete EngineConfig (only the fields pollOnce / dispatchConfigOf actually read). */
const cfg = {
  addrs: { decimals: { usdc: 6, wmnt: 18, meth: 18, weth: 18 } },
  sequaExecutor: SEQUA_EXECUTOR,
  followRegistry: FOLLOW_REGISTRY,
  sourceRegistry: REGISTRY,
  quoterV2: QUOTER,
  swapRouter: SWAP_ROUTER,
  tokens: { usdc: USDC, wmnt: WMNT, meth: METH, weth: WETH },
  fee: FEE,
  agentId: AGENT_ID,
  relayerKey: `0x${'1'.repeat(64)}` as `0x${string}`,
  deployBlock: 0n,
} as unknown as EngineConfig;

/** Build a SignalRecorded log (indexed agentId+signalId; data = (signal bytes, timestamp)). A BUY: USDC in. */
function recordedLog(signalId: bigint, amountIn: bigint, blockNumber: bigint) {
  const topics = encodeEventTopics({ abi: sourceRegistryAbi, eventName: 'SignalRecorded', args: { agentId: AGENT_ID, signalId } });
  const signalBytes: Hex = encodeSignal(USDC, WMNT, amountIn, 1n, FEE); // tokenIn==USDC → BUY direction
  const data = encodeAbiParameters([{ type: 'bytes' }, { type: 'uint64' }], [signalBytes, SIGNAL_TS]);
  return { address: REGISTRY, topics, data, blockNumber };
}

/** Build a SignalInvalidated log (indexed agentId+signalId; data = (reason, timestamp)). */
function invalidatedLog(signalId: bigint, blockNumber: bigint) {
  const topics = encodeEventTopics({ abi: sourceRegistryAbi, eventName: 'SignalInvalidated', args: { agentId: AGENT_ID, signalId } });
  const data = encodeAbiParameters([{ type: 'string' }, { type: 'uint64' }], ['swap_reverted: thin pool', SIGNAL_TS + 1n]);
  return { address: REGISTRY, topics, data, blockNumber };
}

type FixtureLog = ReturnType<typeof recordedLog>;

/**
 * Build a mocked PublicClient that serves the given recorded + invalidated logs, differentiated by the
 * `event:` filter getLogsChunked passes (SignalRecorded vs SignalInvalidated), clamped to the window.
 */
function mockPub(latest: bigint, recorded: FixtureLog[], invalidated: FixtureLog[]): PublicClient {
  const getLogs = vi.fn(async (params: { event?: { name?: string }; fromBlock: bigint; toBlock: bigint }) => {
    const within = (l: FixtureLog) => params.fromBlock <= l.blockNumber && l.blockNumber <= params.toBlock;
    if (params.event?.name === 'SignalRecorded') return recorded.filter(within);
    if (params.event?.name === 'SignalInvalidated') return invalidated.filter(within);
    return [];
  });
  return { getBlockNumber: vi.fn(async () => latest), getLogs } as unknown as PublicClient;
}

const wallet = {} as unknown as WalletClient; // unused — dispatchToFollower is mocked
const relayer = {} as unknown as Account; //     unused — dispatchToFollower is mocked

const MIRRORED: DispatchResult = { status: 'mirrored', direction: 'BUY', amountIn: 1n, minOut: 1n, capped: false, hash: '0xabc' as Hex };

describe('pollOnce — skip-invalidated before dispatch (mirror-fidelity guard, D-30)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(fetchActiveFollowers).mockResolvedValue([{ follower: FOLLOWER, capital: 5_000_000000n }]);
    vi.mocked(dispatchToFollower).mockResolvedValue(MIRRORED);
  });

  it('does NOT fetch followers or dispatch for an invalidated signal, but DOES for a valid one in the same poll', async () => {
    // Signal 13 (block 100) was self-invalidated by the source (block 102); signal 14 (block 101) is valid.
    const recorded = [recordedLog(13n, 13_000000n, 100n), recordedLog(14n, 14_000000n, 101n)];
    const invalidated = [invalidatedLog(13n, 102n)];
    const pub = mockPub(200n, recorded, invalidated);
    const health = createEngineHealthStatus();

    const next = await pollOnce(pub, wallet, relayer, cfg, 50n, health);

    // The invalidated signal (13) is skipped BEFORE any follower contact — fetchActiveFollowers and
    // dispatchToFollower each run exactly ONCE, for the valid signal (14) only.
    expect(fetchActiveFollowers).toHaveBeenCalledTimes(1);
    expect(dispatchToFollower).toHaveBeenCalledTimes(1);

    // The single dispatch carried signal 14's decoded amountIn (14 USDC), proving 13 was skipped, not 14.
    const decodedArg = vi.mocked(dispatchToFollower).mock.calls[0]![4]; // (pub,wallet,relayer,cfg,decoded,...)
    expect(decodedArg.amountIn).toBe(14_000000n);

    expect(next).toBe(201n); // cursor returns latest + 1
  });

  it('skips a poll whose ONLY signal is invalidated: zero dispatches, zero follower fetches, cursor still advances', async () => {
    const recorded = [recordedLog(13n, 13_000000n, 100n)];
    const invalidated = [invalidatedLog(13n, 102n)];
    const pub = mockPub(200n, recorded, invalidated);
    const health = createEngineHealthStatus();

    await pollOnce(pub, wallet, relayer, cfg, 50n, health);

    expect(fetchActiveFollowers).not.toHaveBeenCalled();
    expect(dispatchToFollower).not.toHaveBeenCalled();
    // The cursor still advances past the skipped signal's block (100 → 101) so it is never re-scanned.
    expect(writeCursor).toHaveBeenCalledWith(101n);
  });

  it('dispatches normally when nothing is invalidated (guard adds a skip, never blocks the valid path)', async () => {
    const recorded = [recordedLog(14n, 14_000000n, 101n)];
    const pub = mockPub(200n, recorded, []); // no SignalInvalidated logs
    const health = createEngineHealthStatus();

    await pollOnce(pub, wallet, relayer, cfg, 50n, health);

    expect(fetchActiveFollowers).toHaveBeenCalledTimes(1);
    expect(dispatchToFollower).toHaveBeenCalledTimes(1);
    expect(vi.mocked(dispatchToFollower).mock.calls[0]![4].amountIn).toBe(14_000000n);
  });
});
