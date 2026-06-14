// chain/useFollowPosition.ts
// The LIVE portfolio position for the connected wallet against agent 147, plus the non-custodial REVOKE.
//
// Reads (wagmi useReadContracts, off whatever transport — public RPC; refetched so a fresh mirror/revoke
// shows up):
//   • followState(147, account) → (capital 6-dec raw, executor, mirroredAt, active)
//   • USDC balanceOf(account)   → the wallet's spendable USDC (the "you hold the keys" balance)
//   • allowance(token, account→executor) for all 4 tokens → so we can show "authorized" and so revoke
//     can skip a token already at 0.
//
// Revoke = the non-custodial kill (the load-bearing "you always hold the keys" story). The FollowRegistry
// ABI exposes NO unmirror/unfollow function — so zeroing the executor's allowances IS the revoke: once
// every allowance is 0 the executor can pull NOTHING, so nothing mirrors again. This matches the design's
// "revoke anytime" promise and the canonical comment in setupFollowers.ts (`approve(executor, 0)` fully
// revokes). We zero all 4 tokens (only those with a non-zero allowance need a tx) and surface the LAST
// tx hash as a Mantlescan link.

import { useCallback, useMemo, useState } from 'react';
import { useConfig, useReadContracts } from 'wagmi';
import { getWalletClient, getPublicClient, switchChain } from 'wagmi/actions';
import type { Address, Hash } from 'viem';
import { ADDRESSES, TOKENS, CHAIN_ID } from './addresses';
import { erc20Abi, followRegistryAbi } from './abis';
import { SEQUA_AGENT_ID } from './agentId';

const REVOKE_TOKENS: { key: keyof typeof TOKENS; label: string }[] = [
  { key: 'usdc', label: 'USDC' },
  { key: 'wmnt', label: 'WMNT' },
  { key: 'meth', label: 'mETH' },
  { key: 'weth', label: 'WETH' },
];

export interface LiveFollowPosition {
  /** committed capital in whole USDC (followState capital is 6-dec raw → /1e6). */
  capitalUsdc: number;
  /** raw 6-dec capital as read on-chain (kept for exactness). */
  capitalRaw: bigint;
  executor?: Address;
  mirroredAt: bigint;
  active: boolean;
  /** the wallet's USDC balance in whole USDC (balanceOf / 1e6). */
  usdcBalance: number;
  loading: boolean;
}

export type RevokePhase = 'idle' | 'connecting' | 'revoking' | 'success' | 'error';

export interface RevokeProgress {
  phase: RevokePhase;
  message: string;
  txHash?: Hash;
  error?: string;
}

const REVOKE_INITIAL: RevokeProgress = { phase: 'idle', message: '' };

export function useFollowPosition(account: Address | undefined) {
  const config = useConfig();
  const [revoke, setRevoke] = useState<RevokeProgress>(REVOKE_INITIAL);

  const enabled = !!account;
  const read = useReadContracts({
    allowFailure: true,
    contracts: [
      {
        address: ADDRESSES.followRegistry as Address,
        abi: followRegistryAbi,
        functionName: 'followState',
        args: [SEQUA_AGENT_ID, (account ?? '0x0000000000000000000000000000000000000000') as Address],
      },
      {
        address: TOKENS.usdc as Address,
        abi: erc20Abi,
        functionName: 'balanceOf',
        args: [(account ?? '0x0000000000000000000000000000000000000000') as Address],
      },
    ],
    query: { enabled, refetchInterval: 20_000, staleTime: 10_000 },
  });

  const position = useMemo<LiveFollowPosition>(() => {
    const stateRes = read.data?.[0];
    const balRes = read.data?.[1];

    let capitalRaw = 0n;
    let executor: Address | undefined;
    let mirroredAt = 0n;
    let active = false;
    if (stateRes?.status === 'success') {
      const s = stateRes.result as readonly [bigint, Address, bigint, boolean];
      capitalRaw = s[0] ?? 0n;
      executor = s[1];
      mirroredAt = s[2] ?? 0n;
      active = s[3] ?? false;
    }
    const usdcRaw = balRes?.status === 'success' ? (balRes.result as bigint) : 0n;

    return {
      capitalRaw,
      capitalUsdc: Number(capitalRaw) / 1e6,
      executor,
      mirroredAt,
      active,
      usdcBalance: Number(usdcRaw) / 1e6,
      loading: enabled && read.isLoading,
    };
  }, [read.data, read.isLoading, enabled]);

  const resetRevoke = useCallback(() => setRevoke(REVOKE_INITIAL), []);

  /** The non-custodial kill: zero the executor's allowance on every token that still has one. */
  const doRevoke = useCallback(async (): Promise<Hash | undefined> => {
    const executor = ADDRESSES.sequaExecutor as Address;
    if (!account) {
      setRevoke({ phase: 'error', message: '', error: 'Connect your wallet first.' });
      return undefined;
    }
    try {
      setRevoke({ phase: 'connecting', message: 'Confirming network…' });
      let wallet = await getWalletClient(config, { account, chainId: CHAIN_ID });
      if (wallet.chain?.id !== CHAIN_ID) {
        await switchChain(config, { chainId: CHAIN_ID });
        wallet = await getWalletClient(config, { account, chainId: CHAIN_ID });
      }
      const pub = getPublicClient(config, { chainId: CHAIN_ID });
      if (!pub) throw new Error('No RPC client for Mantle Sepolia.');

      let lastHash: Hash | undefined;
      let zeroedAny = false;
      for (const { key, label } of REVOKE_TOKENS) {
        const token = TOKENS[key] as Address;
        const current = (await pub.readContract({
          address: token,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [account, executor],
        })) as bigint;
        if (current === 0n) continue; // already revoked on this token
        zeroedAny = true;
        setRevoke({ phase: 'revoking', message: `Revoking ${label} authorization…` });
        const hash = await wallet.writeContract({
          address: token,
          abi: erc20Abi,
          functionName: 'approve',
          args: [executor, 0n],
          account,
          chain: wallet.chain,
        });
        await pub.waitForTransactionReceipt({ hash });
        lastHash = hash;
      }

      setRevoke({
        phase: 'success',
        message: zeroedAny ? 'Revoked — the executor can no longer touch your funds.' : 'Already revoked — no allowances remained.',
        txHash: lastHash,
      });
      await read.refetch();
      return lastHash;
    } catch (err) {
      const e = err as { name?: string; shortMessage?: string; message?: string };
      const text = `${e?.name ?? ''} ${e?.shortMessage ?? ''} ${e?.message ?? ''}`.toLowerCase();
      const rejected =
        text.includes('user rejected') || text.includes('user denied') || text.includes('userrejected');
      setRevoke({
        phase: 'error',
        message: '',
        error: rejected ? 'Revoke cancelled — your authorization is unchanged.' : (e?.shortMessage ?? 'Revoke failed. Please try again.'),
      });
      return undefined;
    }
  }, [account, config, read]);

  return { position, revoke, doRevoke, resetRevoke, refetch: read.refetch };
}
