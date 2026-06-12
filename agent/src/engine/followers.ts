// engine/followers.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Follower discovery (FollowRegistry.followersOf / followState) + the PURE forward-only filter
//  (D-55/D-62). Turns the Plan 02-02 spec (src/engine/followers.test.ts) GREEN.
//
//  THE D-62 TRAP (02-RESEARCH Pitfall 5 / T-02-28): `mirroredAt` from FollowRegistry.followState is
//  a uint64 **block.timestamp** (set as `uint64(block.timestamp)` in FollowRegistry.mirror), NOT a
//  block number. The forward-only gate MUST compare it against the SIGNAL's **timestamp**
//  (SourceRegistry.SignalRecorded.timestamp, also a uint64 block.timestamp) — NEVER against a block
//  number. Conflating the two scales (timestamps ≈ 1.7e9, block numbers ≈ 4e7) makes the gate
//  effectively "always include" or "never include": a late-joining follower would mirror backfilled
//  signals (a D-62 violation), or never mirror anything. This module therefore compares
//  `mirroredAt <= signalTimestamp` and NEVER references a block number.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { getAddress, type Address, type PublicClient } from 'viem';
import { followRegistryAbi } from '../chain/abis';

/** The minimum config surface fetchActiveFollowers needs (a subset of EngineConfig). */
export interface FollowerScanConfig {
  followRegistry: Address;
  sequaExecutor: Address;
  agentId: bigint;
}

/**
 * isForwardOnlyActive — the PURE forward-only follower gate (D-62). A follower mirrors a signal iff:
 *   - the follow is active, AND
 *   - it authorized THIS executor (executor === sequaExecutor), AND
 *   - the signal is AT/AFTER the follow timestamp (mirroredAt <= signalTimestamp) — no backfill of
 *     pre-follow signals.
 *
 * `mirroredAt` is a uint64 block.timestamp (Pitfall 5) — it is compared to the SIGNAL TIMESTAMP, never
 * to a block number. A signal timestamp BELOW mirroredAt (including a block-number-magnitude value
 * masquerading as a timestamp) is excluded.
 */
export function isForwardOnlyActive(
  state: { active: boolean; executor: Address; mirroredAt: bigint },
  sequaExecutor: Address,
  signalTimestamp: bigint,
): boolean {
  return (
    state.active &&
    getAddress(state.executor) === getAddress(sequaExecutor) &&
    state.mirroredAt <= signalTimestamp // mirroredAt is a uint64 block.timestamp (Pitfall 5) — compare to the SIGNAL TIMESTAMP, never a block number
  );
}

/**
 * fetchActiveFollowers — reads FollowRegistry.followersOf(agentId), then per-follower followState,
 * applies the forward-only filter against `signalTimestamp`, and returns the active, in-window
 * followers with their committed capital. Read-only: no signing happens here (dispatch is Plan 02-05).
 */
export async function fetchActiveFollowers(
  pub: PublicClient,
  cfg: FollowerScanConfig,
  signalTimestamp: bigint,
): Promise<{ follower: Address; capital: bigint }[]> {
  const followers = (await pub.readContract({
    address: cfg.followRegistry,
    abi: followRegistryAbi,
    functionName: 'followersOf',
    args: [cfg.agentId],
  })) as readonly Address[];

  const active: { follower: Address; capital: bigint }[] = [];
  for (const f of followers) {
    const [capital, executor, mirroredAt, isActive] = (await pub.readContract({
      address: cfg.followRegistry,
      abi: followRegistryAbi,
      functionName: 'followState',
      args: [cfg.agentId, f],
    })) as [bigint, Address, bigint, boolean];

    if (isForwardOnlyActive({ active: isActive, executor, mirroredAt }, cfg.sequaExecutor, signalTimestamp)) {
      active.push({ follower: f, capital });
    }
  }
  return active;
}
