// chain/useFollowMirror.ts
// THE real one-tap follow, signed from the connected wallet. This replicates the CANONICAL on-chain
// onboarding in agent/scripts/setupFollowers.ts EXACTLY, for the live agent 147:
//
//   1. Idempotency read: followState(147, account). If `active` && executor matches → jump to success
//      ("already following"), signing nothing.
//   2. For each of the 4 tokens (USDC + WMNT + mETH + WETH, D-63) read allowance(account, executor);
//      skip the approve when allowance already covers `cap`. Otherwise approve(executor, cap) and wait.
//      USDC is the BUY path; WMNT/mETH/WETH let a SELL pull the holding (DEC-003 scoped allowance).
//   3. mirror(147, capital, executor) on FollowRegistry. Wait for the receipt; surface its tx hash.
//
// Capital scaling matches setupFollowers' capForToken: whole USDC → 6-dec raw = capital * 1_000000n,
// and cap == capital. The SAME raw bigint is approved on all 4 tokens (setupFollowers approves
// `f.capital` on every token regardless of its decimals — we mirror that verbatim so the executor's
// clamp-to-capital math is identical to the demo runbook).
//
// All writes go through viem's wallet client (getWalletClient) + a public client for the reads/receipt
// waits — the same two-client shape setupFollowers uses. Every step reports structured progress so the
// modal can show "Approving USDC (1/5)…" and announce it via aria-live. Errors are CLASSIFIED (user
// rejection vs insufficient funds vs revert) so the UI never shows a scary stack and never sticks in
// "Authorizing…".

import { useCallback, useState } from 'react';
import { useConfig } from 'wagmi';
import { getWalletClient, getPublicClient, switchChain } from 'wagmi/actions';
import type { Address, Hash } from 'viem';
import { ADDRESSES, TOKENS, CHAIN_ID } from './addresses';
import { erc20Abi, followRegistryAbi } from './abis';
import { SEQUA_AGENT_ID } from './agentId';

/** The 4 tokens the executor must be approved on (D-63), with display labels for per-step progress. */
const APPROVE_TOKENS: { key: keyof typeof TOKENS; label: string }[] = [
  { key: 'usdc', label: 'USDC' },
  { key: 'wmnt', label: 'WMNT' },
  { key: 'meth', label: 'mETH' },
  { key: 'weth', label: 'WETH' },
];

/** Whole USDC (from the slider) → 6-dec raw units. cap == capital (setupFollowers' capForToken). */
export function capitalToRaw(wholeUsdc: number): bigint {
  return BigInt(Math.round(wholeUsdc)) * 1_000000n;
}

export type FollowPhase =
  | 'idle'
  | 'connecting' // ensuring wallet/chain
  | 'checking' // reading followState + allowances
  | 'approving' // signing an approve
  | 'mirroring' // signing the mirror
  | 'success'
  | 'error';

export interface FollowProgress {
  phase: FollowPhase;
  /** Human label for the current step, e.g. "Approving USDC (1/5)…". Drives the UI + aria-live. */
  message: string;
  /** 1-based index of the current signed step (approves + mirror), for the "(n/total)" counter. */
  stepIndex: number;
  /** Total signed steps for this run (approves needed + 1 mirror), known after the checking phase. */
  stepTotal: number;
  /** The mirror tx hash once mirrored (or the already-following marker), for the Mantlescan link. */
  mirrorHash?: Hash;
  /** True when the account was already actively following — we skipped straight to success. */
  alreadyFollowing: boolean;
  /** Classified, user-friendly error (never a raw stack). */
  error?: string;
}

const INITIAL: FollowProgress = {
  phase: 'idle',
  message: '',
  stepIndex: 0,
  stepTotal: 0,
  alreadyFollowing: false,
};

/** Classify a thrown write/read error into a calm, honest, user-facing message. */
function classifyError(err: unknown): { message: string; rejected: boolean } {
  const e = err as { name?: string; shortMessage?: string; message?: string; cause?: { name?: string } };
  const text = `${e?.name ?? ''} ${e?.shortMessage ?? ''} ${e?.message ?? ''} ${e?.cause?.name ?? ''}`.toLowerCase();

  // User rejected in the wallet — NOT an error state; the caller routes back to step 2 quietly.
  if (
    text.includes('user rejected') ||
    text.includes('user denied') ||
    text.includes('userrejected') ||
    text.includes('rejected the request') ||
    text.includes('request rejected') ||
    (e?.name ?? '').toLowerCase().includes('userrejected')
  ) {
    return { message: 'Signature cancelled — nothing was authorized.', rejected: true };
  }
  if (text.includes('insufficient funds') || text.includes('insufficient balance') || text.includes('gas required exceeds')) {
    return {
      message: 'Not enough MNT for gas (or token balance) on this wallet. Top up and try again.',
      rejected: false,
    };
  }
  if (text.includes('chain') && (text.includes('mismatch') || text.includes('does not match'))) {
    return { message: 'Wrong network. Switch your wallet to Mantle Sepolia and try again.', rejected: false };
  }
  // A revert — surface the reason if viem extracted one, else a generic revert line.
  const reason = e?.shortMessage ?? e?.message;
  if (reason && reason.length < 160) {
    return { message: reason, rejected: false };
  }
  return { message: 'Transaction failed. Please try again.', rejected: false };
}

export interface UseFollowMirror {
  progress: FollowProgress;
  /** Run the full follow sequence for `wholeUsdc` capital. Resolves with the mirror hash (or undefined
   *  when already-following with no new tx). Throws nothing — surfaces via progress.phase==='error'. */
  follow: (wholeUsdc: number) => Promise<Hash | undefined>;
  /** Reset to idle (e.g. when re-opening the authorize step after a rejection). */
  reset: () => void;
}

export function useFollowMirror(account: Address | undefined): UseFollowMirror {
  const config = useConfig();
  const [progress, setProgress] = useState<FollowProgress>(INITIAL);

  const reset = useCallback(() => setProgress(INITIAL), []);

  const follow = useCallback(
    async (wholeUsdc: number): Promise<Hash | undefined> => {
      const executor = ADDRESSES.sequaExecutor as Address;
      const followRegistry = ADDRESSES.followRegistry as Address;
      const cap = capitalToRaw(wholeUsdc); // == capital (raw 6-dec); approved verbatim on all 4 tokens

      if (!account) {
        setProgress({ ...INITIAL, phase: 'error', error: 'Connect your wallet first.' });
        return undefined;
      }

      try {
        // ---- Guard: a wallet client on chain 5003. Drive a switch if the wallet is elsewhere. ----
        setProgress({ ...INITIAL, phase: 'connecting', message: 'Confirming network…' });
        let wallet = await getWalletClient(config, { account, chainId: CHAIN_ID });
        if (wallet.chain?.id !== CHAIN_ID) {
          await switchChain(config, { chainId: CHAIN_ID });
          wallet = await getWalletClient(config, { account, chainId: CHAIN_ID });
        }
        const pub = getPublicClient(config, { chainId: CHAIN_ID });
        if (!pub) throw new Error('No RPC client for Mantle Sepolia.');

        // ---- Idempotency: already actively following (147, executor)? → straight to success. ----
        // RESILIENT: a read failure (RPC hiccup, or a wrong-chain endpoint returning 0x) must NEVER block
        // the follow. On any read error we default to "not following" and proceed — the mirror() tx below
        // reverts AlreadyFollowing if that guess was wrong, which we catch and route to success.
        setProgress((p) => ({ ...p, phase: 'checking', message: 'Checking your position…' }));
        let alreadyActive = false;
        try {
          const state = (await pub.readContract({
            address: followRegistry,
            abi: followRegistryAbi,
            functionName: 'followState',
            args: [SEQUA_AGENT_ID, account],
          })) as readonly [bigint, Address, bigint, boolean];
          const [, stateExecutor, , active] = state;
          alreadyActive = active && stateExecutor.toLowerCase() === executor.toLowerCase();
        } catch {
          alreadyActive = false; // proceed as a fresh follow; mirror() reconciles if already following
        }

        // ---- Read all 4 allowances; collect the tokens whose allowance < cap (need an approve). ----
        // RESILIENT: if an allowance read fails, assume 0 (needs approve). An extra approve is harmless
        // (idempotent on-chain); a blocked read must not abort the flow.
        const toApprove: { token: Address; label: string }[] = [];
        for (const { key, label } of APPROVE_TOKENS) {
          const token = TOKENS[key] as Address;
          let allowance = 0n;
          try {
            allowance = (await pub.readContract({
              address: token,
              abi: erc20Abi,
              functionName: 'allowance',
              args: [account, executor],
            })) as bigint;
          } catch {
            allowance = 0n;
          }
          if (allowance < cap) toApprove.push({ token, label });
        }

        // Total signed steps = approves needed + (1 mirror, unless already actively following).
        const stepTotal = toApprove.length + (alreadyActive ? 0 : 1);

        // If already following AND every allowance already covers cap → nothing to sign at all.
        if (alreadyActive && toApprove.length === 0) {
          setProgress({
            ...INITIAL,
            phase: 'success',
            message: 'Already following — your mirror is live.',
            alreadyFollowing: true,
            stepTotal: 0,
          });
          return undefined;
        }

        let stepIndex = 0;

        // ---- Approves (idempotent): only the tokens that need it, each waited to a receipt. ----
        for (const { token, label } of toApprove) {
          stepIndex += 1;
          setProgress({
            phase: 'approving',
            message: `Approving ${label} (${stepIndex}/${stepTotal})…`,
            stepIndex,
            stepTotal,
            alreadyFollowing: false,
          });
          const hash = await wallet.writeContract({
            address: token,
            abi: erc20Abi,
            functionName: 'approve',
            args: [executor, cap],
            account,
            chain: wallet.chain,
          });
          await pub.waitForTransactionReceipt({ hash });
        }

        // ---- Mirror (skip if already actively following — FollowRegistry.mirror reverts otherwise). ----
        let mirrorHash: Hash | undefined;
        if (!alreadyActive) {
          stepIndex += 1;
          setProgress({
            phase: 'mirroring',
            message: `Authorizing mirror (${stepIndex}/${stepTotal})…`,
            stepIndex,
            stepTotal,
            alreadyFollowing: false,
          });
          try {
            mirrorHash = await wallet.writeContract({
              address: followRegistry,
              abi: followRegistryAbi,
              functionName: 'mirror',
              args: [SEQUA_AGENT_ID, cap, executor],
              account,
              chain: wallet.chain,
            });
            await pub.waitForTransactionReceipt({ hash: mirrorHash });
          } catch (err) {
            // If our (read-derived) "not following" guess was wrong, mirror() reverts AlreadyFollowing.
            // The approvals already landed, so the mirror IS effectively live — treat as success, not error.
            const t = `${(err as { shortMessage?: string })?.shortMessage ?? ''} ${(err as { message?: string })?.message ?? ''}`.toLowerCase();
            if (t.includes('alreadyfollowing') || t.includes('already following')) {
              setProgress({
                phase: 'success',
                message: 'Already following — allowances refreshed, your mirror is live.',
                stepIndex,
                stepTotal,
                alreadyFollowing: true,
              });
              return undefined;
            }
            throw err; // a real failure — let the outer catch classify it
          }
        }

        setProgress({
          phase: 'success',
          message: alreadyActive ? 'Allowances refreshed — your mirror is live.' : 'Mirror authorized.',
          stepIndex,
          stepTotal,
          mirrorHash,
          alreadyFollowing: alreadyActive,
        });
        return mirrorHash;
      } catch (err) {
        const { message } = classifyError(err);
        setProgress((p) => ({ ...p, phase: 'error', error: message }));
        return undefined;
      }
    },
    [account, config],
  );

  return { progress, follow, reset };
}
