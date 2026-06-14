// chain/useSequaAgent.ts
// The live-data hook for the ONE real Sequa agent (agentId 147) on Mantle Sepolia. It mirrors the
// agent's reputation.ts read logic EXACTLY:
//   1. read followersOf(147), performance(147), ownerOf(147), getAgentWallet(147) in one batch
//   2. EMPTY-FOLLOWERS GUARD (Pitfall 2 / 03-ADR-clientAddresses): getSummary with an EMPTY
//      clientAddresses[] REVERTS "clientAddresses required". So getSummary is ONLY enabled when
//      followersOf(147) is non-empty — and it's passed exactly [...followers], tag1='copy-trade',
//      tag2='settled'. Empty followers → count 0, "Awaiting first settled feedback", NEVER a getSummary call.
//   3. summaryValue is the SIGNED MEAN realized return in bps at decimals=4. Display percent =
//      Number(summaryValue)/100 (e.g. +500 bps → +5.0%). It is the MEAN across followers, not a sum.
//
// All on-chain integers stay BigInt until the final, bounded Number() at display scale (no 2^53 loss:
// counts/signals are tiny; pnlBps is clamped to a sane band). Reads run off the PUBLIC RPC transport, so
// the agent hydrates with NO wallet connected. Every read degrades gracefully — a failed reputation read
// shows "reputation unavailable", never NaN / a white screen.

import { useMemo } from 'react';
import { useReadContracts } from 'wagmi';
import type { Address } from 'viem';
import { ADDRESSES } from './addresses';
import {
  reputationRegistryAbi,
  followRegistryAbi,
  sourceRegistryAbi,
  identityRegistryAbi,
} from './abis';
import { SEQUA_AGENT_ID, SEQUA_AGENT_KEY } from './agentId';

/** tag pair the agent's reputation.ts aggregates over — copy-trade × settled (D-91). */
const FEEDBACK_TAG1 = 'copy-trade';
const FEEDBACK_TAG2 = 'settled';

/** The distinct reputation values, never blended (mirrors ReputationSummary in reputation.ts). */
export interface LiveReputation {
  /** how many settled feedback entries the registry aggregated (uint64 → bigint). */
  count: bigint;
  /** SIGNED mean realized pnl in bps at `decimals` (the headline credential). */
  meanPnlBps: bigint;
  /** fixed-point scale of meanPnlBps (=4). */
  decimals: number;
}

/** The live, AGENTS[]-shaped Sequa agent + the raw on-chain facts the profile surfaces. */
export interface SequaAgent {
  // ---- AGENTS[] shape (so it slots straight into the leaderboard/profile/cards) ----
  id: string;
  name: string;
  handle: string;
  emblem: string;
  hue: number;
  tier: 'elite' | 'strong' | 'steady' | 'new';
  ret: number; // meanPnlBps / 100  → percent
  retWindow: string;
  followers: number;
  aum: string;
  since: string;
  strategy: string;
  traits: string[];
  rep: { score: number; level: string; attest: number };
  record: { win: number | string; dd: number | string; trades: number | string; sharpe: number | string; age: string };
  addr: string; // agent wallet (on-chain), truncated for display
  moves: { t: string; act: string; asset: string; size: string; why: string; dir: 'up' | 'down' }[];
  spark: number[];

  // ---- the LIVE markers + raw on-chain facts (profile uses these for the verifiable panel) ----
  live: true;
  loading: boolean;
  reputationError: boolean;
  reputation: LiveReputation;
  signalCount: bigint;
  lastSignalAt: bigint;
  followerCount: number;
  agentWallet?: Address;
  owner?: Address;
  onChainAgentId: string; // "147"
}

/** Truncate an address like the design's mock pills: 0x7a3F…d91C. */
export function shortAddr(addr?: string): string {
  if (!addr || addr.length < 10) return addr ?? '—';
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** Tier from the live mean realized return (same spirit as the mock tiers, honest about a fresh agent). */
function tierFromRet(ret: number, hasRecord: boolean): SequaAgent['tier'] {
  if (!hasRecord) return 'new';
  if (ret >= 100) return 'elite';
  if (ret >= 40) return 'strong';
  if (ret >= 5) return 'steady';
  return 'new';
}

// A calm, deterministic sparkline for the live card (visual only — never implies fake P&L history).
// Kept flat-ish so it reads as "building its record" rather than a fabricated curve.
const LIVE_SPARK = [50, 50.4, 50.1, 50.6, 50.3, 50.9, 50.5, 51.0, 50.8, 51.3, 51.0, 51.6];

export function useSequaAgent(): SequaAgent {
  // ---- Batch 1: the always-safe reads (no empty-array revert risk) ----
  const base = useReadContracts({
    allowFailure: true,
    contracts: [
      {
        address: ADDRESSES.followRegistry,
        abi: followRegistryAbi,
        functionName: 'followersOf',
        args: [SEQUA_AGENT_ID],
      },
      {
        address: ADDRESSES.sourceRegistry,
        abi: sourceRegistryAbi,
        functionName: 'performance',
        args: [SEQUA_AGENT_ID],
      },
      {
        address: ADDRESSES.identityRegistry,
        abi: identityRegistryAbi,
        functionName: 'ownerOf',
        args: [SEQUA_AGENT_ID],
      },
      {
        address: ADDRESSES.identityRegistry,
        abi: identityRegistryAbi,
        functionName: 'getAgentWallet',
        args: [SEQUA_AGENT_ID],
      },
    ],
    query: {
      // The live track-record headline; refetch occasionally so a fresh signal/follower shows up.
      refetchInterval: 30_000,
      staleTime: 15_000,
    },
  });

  const followersResult = base.data?.[0];
  const performanceResult = base.data?.[1];
  const ownerResult = base.data?.[2];
  const walletResult = base.data?.[3];

  const followers: readonly Address[] =
    followersResult?.status === 'success' ? (followersResult.result as readonly Address[]) : [];
  const hasFollowers = followers.length > 0;

  // ---- Batch 2: getSummary — ONLY when followers is non-empty (the empty-followers revert guard) ----
  // `enabled: hasFollowers` is the guard: we NEVER issue getSummary with [] (it reverts
  // "clientAddresses required"). args pass exactly [...followers], tag1='copy-trade', tag2='settled'.
  const summary = useReadContracts({
    allowFailure: true,
    contracts: [
      {
        address: ADDRESSES.reputationRegistry,
        abi: reputationRegistryAbi,
        functionName: 'getSummary',
        args: [SEQUA_AGENT_ID, [...followers], FEEDBACK_TAG1, FEEDBACK_TAG2],
      },
    ],
    query: {
      enabled: hasFollowers,
      refetchInterval: 30_000,
      staleTime: 15_000,
    },
  });

  const summaryResult = summary.data?.[0];

  return useMemo<SequaAgent>(() => {
    const loading =
      base.isLoading || (hasFollowers && summary.isLoading && summaryResult === undefined);

    // performance(147) → (signalCount, lastSignalAt). Tuple comes back as [bigint, bigint].
    let signalCount = 0n;
    let lastSignalAt = 0n;
    if (performanceResult?.status === 'success') {
      const perf = performanceResult.result as readonly [bigint, bigint];
      signalCount = perf[0] ?? 0n;
      lastSignalAt = perf[1] ?? 0n;
    }

    const owner = ownerResult?.status === 'success' ? (ownerResult.result as Address) : undefined;
    const agentWallet =
      walletResult?.status === 'success' ? (walletResult.result as Address) : undefined;

    // Reputation: only meaningful when followers exist AND getSummary succeeded. Empty followers → zeros
    // WITHOUT having called getSummary (the guard). A non-empty-followers getSummary failure → error flag.
    let reputation: LiveReputation = { count: 0n, meanPnlBps: 0n, decimals: 4 };
    let reputationError = false;
    if (hasFollowers) {
      if (summaryResult?.status === 'success') {
        const s = summaryResult.result as readonly [bigint, bigint, number];
        reputation = { count: s[0] ?? 0n, meanPnlBps: s[1] ?? 0n, decimals: Number(s[2] ?? 4) };
      } else if (summaryResult?.status === 'failure') {
        reputationError = true;
      }
    }

    // A reputation read that fails for the always-safe batch (RPC hiccup) is also surfaced honestly.
    if (base.isError && !loading) reputationError = reputationError || true;

    // Display percent from the SIGNED mean bps: Number(bps)/100 (e.g. +500 bps → +5.0%). The bps value is
    // tiny (clamped on-chain to ±1e5), so Number() is precision-safe. Honest 0.0% until first settled point.
    const hasRecord = reputation.count > 0n;
    const ret = hasRecord ? Number(reputation.meanPnlBps) / 100 : 0;
    const followerCount = followers.length;
    const repCount = Number(reputation.count);

    // A score for the credential bar (0–1000), derived honestly from the live mean. Fresh agent → a low
    // "Emerging"-style score, never a fabricated 900. Only used for the visual gauge.
    const score = hasRecord ? Math.max(0, Math.min(1000, Math.round(500 + ret * 4))) : 500;
    const level = !hasRecord
      ? 'Emerging'
      : ret >= 100
        ? 'Sovereign'
        : ret >= 40
          ? 'Trusted'
          : 'Emerging';

    const tier = tierFromRet(ret, hasRecord);

    const recordValue = hasRecord
      ? {
          win: '—',
          dd: '—',
          trades: Number(signalCount),
          sharpe: '—',
          age: 'live',
        }
      : { win: '—', dd: '—', trades: Number(signalCount), sharpe: '—', age: 'live' };

    return {
      id: SEQUA_AGENT_KEY,
      name: 'SEQUA',
      handle: 'sequa.eth',
      emblem: 'S',
      hue: 84, // the brand lime hue family
      tier,
      ret,
      retWindow: 'LIVE',
      followers: followerCount,
      aum: hasFollowers ? `${followerCount} live` : '—',
      since: 'On-chain',
      strategy:
        'The live Sequa agent. A moving-average-crossover model whose every signal is recorded on-chain (SourceRegistry) and whose realized returns are attested by followers via ERC-8004 — no marketing math, only settled trades.',
      traits: ['Live on-chain', 'MA-crossover', 'ERC-8004 verified', 'Non-custodial'],
      rep: { score, level, attest: repCount },
      record: recordValue,
      addr: shortAddr(agentWallet ?? owner),
      moves: [
        {
          t: 'live',
          act: 'SIGNAL',
          asset: 'WMNT/USDC',
          size: signalCount > 0n ? `${Number(signalCount)} recorded` : 'awaiting',
          why:
            signalCount > 0n
              ? 'Moving-average crossover signals recorded on-chain via SourceRegistry — every one reconcilable to the agent wallet.'
              : 'Agent is live; its first crossover signal will record on-chain here.',
          dir: 'up',
        },
      ],
      spark: LIVE_SPARK,

      live: true,
      loading,
      reputationError,
      reputation,
      signalCount,
      lastSignalAt,
      followerCount,
      agentWallet,
      owner,
      onChainAgentId: SEQUA_AGENT_ID.toString(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    base.isLoading,
    base.isError,
    hasFollowers,
    summary.isLoading,
    summaryResult,
    performanceResult,
    ownerResult,
    walletResult,
    followers,
  ]);
}
