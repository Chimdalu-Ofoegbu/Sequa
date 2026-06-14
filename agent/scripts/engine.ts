// scripts/engine.ts — THE MIRROR-ENGINE DAEMON (success criterion #4 + the engine half of #1).
//
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  This is the Phase-2 long-running process that mirrors a source signal into every active follower's
//  wallet. It is COMPOSITION of verified primitives (RESEARCH §"Don't Hand-Roll") — the boot order
//  and the chunked-poll loop are copied VERBATIM from the Phase-1 agent (index.ts) and reconciler
//  (reconcile.ts); the ONLY new logic is the per-follower dispatch (engine/dispatch.ts, Plan 02-05).
//
//  BOOT ORDER (mirrors index.ts main(), W3 fail-closed FIRST):
//    1. assertEngineConfig()  — THROWS before any chain call if RELAYER_PRIVATE_KEY / executor unset.
//    2. makePublicClient() + makeRelayerWalletClient() (relayerAccount → nonceManager, D-53).
//    3. startHealthServer(engineHealth, ENGINE_HEALTH_PORT, toEngineHealthResponse) — distinct port.
//    4. cursor = readCursor()  — the persisted progress marker (deploy-block floor, never genesis).
//    5. for(;;){ try cursor = await pollOnce() } catch{ log } ; await sleep(ENGINE_POLL_MS ~7s, D-67).
//
//  THE POLL (Pattern 4): chunked getLogs SignalRecorded(agentId) from the cursor → re-read the
//  SignalInvalidated set over the same window and SKIP dispatch for any signal the source already
//  disowned (mirror-fidelity guard, D-30 — never mirror a self-invalidated signal) → decode (SHARED
//  codec) → classify direction (BUY=tokenIn==USDC, SELL=tokenOut==USDC) → fetch active forward-only
//  followers (D-62, timestamp-vs-timestamp) → SEQUENTIAL per-follower dispatchToFollower (never
//  parallelism — Pitfall 4) with a per-follower try/catch isolate+skip (D-61) → advance the cursor
//  past the signal ONLY after every active follower is attempted (D-61, because BUYs are NOT
//  idempotent; SELLs are — D-51).
//
//  BUILD-ONLY this plan: assertEngineConfig fail-closes until Plan 02-06 deploys SequaExecutor + sets
//  the relayer key, so this daemon is NOT run live here (mirrors the Phase-1 build-then-go-live split).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import {
  decodeEventLog,
  getAbiItem,
  getAddress,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
  type Account,
} from 'viem';
import { makePublicClient, makeRelayerWalletClient, relayerAccount } from '../src/chain/clients';
import { sourceRegistryAbi } from '../src/chain/abis';
import { decodeSignal } from '../src/chain/reconcile-shared';
import { assertEngineConfig, ENGINE_POLL_MS, ENGINE_HEALTH_PORT, BLOCK_CHUNK, type EngineConfig } from '../src/engine/engineConfig';
import { readCursor, writeCursor } from '../src/engine/cursor';
import { fetchActiveFollowers } from '../src/engine/followers';
import { dispatchToFollower, type DispatchConfig } from '../src/engine/dispatch';
import { createEngineHealthStatus, startHealthServer, toEngineHealthResponse, type EngineHealthStatus } from '../src/health';
import { getLogsChunked, fetchInvalidatedIds } from './reconcile';
import { isEntry } from '../src/isEntry';

/** The typed SignalRecorded event item (for getLogs `event:`), mirroring reconcile.ts. */
const signalRecordedEvent = getAbiItem({ abi: sourceRegistryAbi, name: 'SignalRecorded' });

/** sleep — the inter-poll delay (mirrors index.ts). */
function sleep(ms: number): Promise<void> {
  return new Promise((res) => setTimeout(res, ms));
}

/**
 * dispatchConfigOf — project the validated EngineConfig down to the subset dispatchToFollower needs
 * (executor, quoter, fee, tokens, per-token decimals). The decimals come from the validated
 * addresses.json so the SELL dust floor is sized per token (USDC 6-dec, the 3 bases 18-dec).
 */
function dispatchConfigOf(cfg: EngineConfig): DispatchConfig {
  return {
    sequaExecutor: cfg.sequaExecutor,
    quoterV2: cfg.quoterV2,
    fee: cfg.fee,
    tokens: cfg.tokens,
    decimals: cfg.addrs.decimals,
  };
}

/**
 * pollOnce — one chunked-getLogs ingest tick (RESEARCH Pattern 4). Reads every SignalRecorded for the
 * agentId in `[cursor, latest]`, and for each: decodes (SHARED codec), classifies direction, fetches
 * the active forward-only followers (D-62), and dispatches SEQUENTIALLY (Pitfall 4) with a per-follower
 * isolate+skip (D-61). The cursor advances past a signal's block ONLY AFTER every active follower of
 * that signal is attempted (D-61) — because BUYs are NOT idempotent (a re-dispatch re-pulls capital);
 * SELLs are idempotent (D-51), so a SELL re-fire on restart is a safe no-op. Returns the new cursor.
 */
export async function pollOnce(
  pub: PublicClient,
  wallet: WalletClient,
  relayer: Account,
  cfg: EngineConfig,
  cursor: bigint,
  health: EngineHealthStatus,
): Promise<bigint> {
  const latest = await pub.getBlockNumber();
  if (latest < cursor) return cursor; // RPC reorg/lag guard — never scan backwards

  const dispatchCfg = dispatchConfigOf(cfg);
  const usdc = getAddress(cfg.tokens.usdc);

  const logs = await getLogsChunked(pub, cursor, latest, BLOCK_CHUNK, {
    address: cfg.sourceRegistry,
    event: signalRecordedEvent,
    args: { agentId: cfg.agentId },
  });

  // MIRROR-FIDELITY GUARD: re-read the source-invalidated signal set over THIS poll window before any
  // dispatch. The source's hot path is a 2-tx flow (recordSignal → swap → invalidateSignal-on-revert,
  // D-30); because the engine polls on its own ~7s cadence (D-67), by the time we ingest a SignalRecorded
  // the source may have ALREADY invalidated it (a thin-pool/slippage revert that reverted the source's
  // own swap). Mirroring a signal the source itself disowned breaks fidelity — followers would hold a
  // position the source does not. So we skip dispatch for any signalId in SignalInvalidated. We REUSE the
  // reconciler's fetchInvalidatedIds (D-40 — same code, never reimplemented). The window [cursor, latest]
  // is exactly right: a signal in this poll has recordBlock >= cursor, and its invalidation block is
  // >= recordBlock, so any invalidation visible at/below `latest` is caught here. A residual race remains —
  // an invalidation that lands AFTER `latest` (we already dispatched) cannot be caught at dispatch time;
  // that case is surfaced AFTER THE FACT by the reconciler's distinct 'mirrored-invalidated' anomaly bucket
  // (reconcile.ts classifyFollowerSwaps), NOT silently folded into 'skip'.
  const invalidatedIds = await fetchInvalidatedIds(pub, cfg.sourceRegistry, cfg.agentId, cursor, latest, BLOCK_CHUNK);

  for (const log of logs) {
    const blockNumber = log.blockNumber ?? cursor; // a pending log (null block) is unexpected here; fall back conservatively
    const parsed = decodeEventLog({
      abi: sourceRegistryAbi,
      data: log.data,
      topics: log.topics as [Hex, ...Hex[]],
    });
    if (parsed.eventName !== 'SignalRecorded') continue;
    const args = parsed.args as { signalId: bigint; signal: Hex; timestamp: bigint };

    // SKIP-INVALIDATED (before dispatch): the source already disowned this signal (its own swap reverted
    // → invalidateSignal, D-30). Do NOT mirror it. Advance past it WITHOUT fetching followers or signing a
    // single executeTrade — the skip happens strictly BEFORE any follower is contacted. This is distinct
    // from the direction SKIP below (out-of-pair) and from D-61 isolate+skip (a per-follower revert mid
    // dispatch): here no follower is ever touched. signalId is compared in its decimal-string form (the
    // shape fetchInvalidatedIds keys the set by), never as a bigint identity.
    if (invalidatedIds.has(args.signalId.toString())) {
      console.warn({ event: 'engine_signal_skipped_invalidated', signalId: args.signalId.toString(), block: blockNumber.toString() });
      await writeCursor(blockNumber + 1n);
      health.lastSignalProcessedBlock = blockNumber.toString();
      continue;
    }

    const decoded = decodeSignal(args.signal); // SHARED codec (D-40/D-56) — NEVER reimplement
    const signalTimestamp = args.timestamp; // uint64 block.timestamp (D-62 forward-only gate)

    // Direction (Claude's Discretion): BUY when tokenIn==USDC, SELL when tokenOut==USDC.
    const direction: 'BUY' | 'SELL' | 'SKIP' =
      getAddress(decoded.tokenIn) === usdc ? 'BUY' : getAddress(decoded.tokenOut) === usdc ? 'SELL' : 'SKIP';

    if (direction === 'SKIP') {
      // Non-USDC-quoted (out of the locked pair set) — should never happen for this agent. Advance past it.
      console.warn({ event: 'engine_signal_skipped_direction', signalId: args.signalId.toString(), block: blockNumber.toString() });
      await writeCursor(blockNumber + 1n);
      health.lastSignalProcessedBlock = blockNumber.toString();
      continue;
    }

    // Active forward-only followers for THIS signal (D-55/D-62: mirroredAt <= signalTimestamp).
    const active = await fetchActiveFollowers(pub, cfg, signalTimestamp);

    // SEQUENTIAL per-follower dispatch on the relayer key — never parallel/concurrent (Pitfall 4 nonce race).
    for (const { follower, capital } of active) {
      try {
        const result = await dispatchToFollower(pub, wallet, relayer, dispatchCfg, decoded, direction, follower, capital);
        if (result.status === 'mirrored') {
          health.lastDispatchAt = new Date().toISOString();
          console.log({
            event: 'follower_mirrored',
            signalId: args.signalId.toString(),
            follower,
            direction: result.direction,
            amountIn: result.amountIn.toString(),
            capped: result.capped,
            hash: result.hash,
          });
        } else {
          // zero/dust BUY or SELL no-op (D-51) — classified, not an error.
          console.log({ event: 'follower_noop', signalId: args.signalId.toString(), follower, direction: result.direction });
        }
      } catch (err) {
        // D-61 isolate+skip: one follower's failure (revert / exhausted transient retry) never blocks the rest.
        console.warn({ event: 'follower_dispatch_skipped', follower, signalId: args.signalId.toString(), err: String(err) });
        continue;
      }
    }

    // D-61: advance the cursor past this signal's block ONLY AFTER every active follower is attempted.
    // (BUYs are NOT idempotent — re-dispatch re-pulls capital; SELLs are — D-51. Per-signal granularity
    // bounds re-execution on restart to at most the in-flight signal.)
    await writeCursor(blockNumber + 1n);
    health.lastSignalProcessedBlock = blockNumber.toString();
    health.activeFollowers = active.length;
  }

  return latest + 1n;
}

/** Boot the mirror engine: fail-closed config → relayer client → engine /healthz → chunked-poll loop. */
async function main(): Promise<void> {
  // (1) W3 fail-closed guard FIRST — THROWS before any chain call if the relayer key / executor is unset.
  const cfg = assertEngineConfig();

  // (2) the read client + the relayer signing client (nonceManager sequences back-to-back mirrors, D-53).
  const pub = makePublicClient();
  const wallet = makeRelayerWalletClient(cfg.relayerKey);
  const relayer = relayerAccount(cfg.relayerKey);

  // (3) the engine /healthz on its OWN port (distinct from the agent's 8080) — reuse the proven server.
  const health = createEngineHealthStatus();
  startHealthServer(health, ENGINE_HEALTH_PORT, toEngineHealthResponse);

  // (4) the persisted cursor — the only durable progress marker (deploy-block floor, never genesis).
  let cursor = readCursor();

  console.log({
    event: 'engine_boot',
    agentId: cfg.agentId.toString(),
    sequaExecutor: cfg.sequaExecutor,
    relayer: relayer.address,
    cursor: cursor.toString(),
    pollMs: ENGINE_POLL_MS,
    healthPort: ENGINE_HEALTH_PORT,
  });

  // (5) the ~7s poll loop (D-67). A thrown poll is logged and the loop continues — one bad poll never
  // kills the long-running engine (the next poll re-scans from the persisted cursor).
  for (;;) {
    try {
      cursor = await pollOnce(pub, wallet, relayer, cfg, cursor, health);
    } catch (err) {
      console.warn({ event: 'engine_poll_error', err: String(err) });
    }
    await sleep(ENGINE_POLL_MS);
  }
}

// Only run the loop when executed directly (not when imported by a test).
if (isEntry(import.meta.url)) {
  main().catch((err) => {
    console.error({ event: 'engine_fatal', err: String(err) });
    process.exit(1);
  });
}

export { main, dispatchConfigOf };
