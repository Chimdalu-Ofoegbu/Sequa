// scripts/setupFollowers.ts — THE 2-FOLLOWER DEMO RUNBOOK (D-57/D-63, Plan 02-07 checkpoint).
//
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  Prepares the demo followers for the LIVE mirror gate. For each follower key present in the env
//  (FOLLOWER_1_PRIVATE_KEY, FOLLOWER_2_PRIVATE_KEY — the 2nd is optional, the documented D-57
//  1-follower fallback), this script, from THAT follower's own EOA:
//
//    1. approve(sequaExecutor, cap) on ALL 4 tokens — USDC + WMNT + mETH + WETH (D-63). The
//       SequaExecutor pulls the follower's tokens via this SCOPED allowance (DEC-003); a BUY pulls
//       USDC, a SELL pulls the base token, so all 4 must be approved up front. The allowance is the
//       follower's one-tap revocable authorization — `approve(executor, 0)` fully revokes (criterion #2).
//    2. mirror(147, capital, sequaExecutor) on the live FollowRegistry — authorizes the executor to
//       mirror source 147's trades for this follower at `capital` scale (D-57: each follower commits a
//       DIFFERENT capital so the proportional scaling is visible on camera).
//
//  IDEMPOTENT: an approve whose current allowance already covers `cap` is skipped; a mirror for a
//  follower already `active` on (147, executor) is skipped (FollowRegistry.mirror reverts
//  AlreadyFollowing otherwise). Re-running the runbook is safe.
//
//  THIS PERFORMS ON-CHAIN WRITES from funded follower EOAs — it is the demo runbook the Plan 02-07
//  human-action checkpoint runs, NOT part of the build/CI gate. It reads every address at runtime from
//  addresses.json (W2 — no hard-coded address; the only 0x literal here is in env-provided keys).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import 'dotenv/config'; // load agent/.env (FOLLOWER_*_PRIVATE_KEY) — this script doesn't import config.ts
import {
  createPublicClient,
  createWalletClient,
  http,
  getAddress,
  type Address,
  type PublicClient,
  type WalletClient,
  type Account,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  mantleSepolia,
  MANTLE_SEPOLIA_RPC,
  loadAddresses,
  requireSequaExecutor,
  requireFollowRegistry,
  requireAgentId,
  type RuntimeAddresses,
} from '../src/chain/clients';
import { erc20Abi, followRegistryAbi } from '../src/chain/abis';
import { waitForReceipt } from '../src/chain/recordSignal';
import { isEntry } from '../src/isEntry';

/**
 * Per-follower demo capital (USDC 6-dec raw units). DIFFERENT per follower (D-57) so the on-camera
 * mirror shows two proportionally-different fills off the SAME source signal. Follower 1 commits 500
 * USDC, follower 2 commits 1,000 USDC (each well under the 10,000-USDC SOURCE_BASELINE so every BUY
 * scales DOWN — the trust signal). Overridable via FOLLOWER_N_CAPITAL_USDC (whole USDC).
 */
const DEFAULT_CAPITAL_USDC: Record<number, bigint> = {
  1: 500_000000n, // 500 USDC
  2: 1_000_000000n, // 1,000 USDC
};

/** The per-token allowance cap the executor is granted. Sized to the follower's committed capital — a
 *  BUY never pulls more than capital (the executor clamps to it, D-50), so `cap == capital` on USDC is
 *  sufficient for BUYs; the 3 base tokens are approved at the same cap so a SELL can pull the holding. */
function capForToken(capital: bigint): bigint {
  return capital;
}

/** Resolve a follower's committed capital: FOLLOWER_N_CAPITAL_USDC (whole USDC) or the D-57 default. */
function capitalForFollower(n: number): bigint {
  const override = process.env[`FOLLOWER_${n}_CAPITAL_USDC`];
  if (override && override.trim().length > 0) {
    return BigInt(override.trim()) * 1_000000n; // whole USDC → 6-dec raw
  }
  const fallback = DEFAULT_CAPITAL_USDC[n];
  if (fallback === undefined) {
    throw new Error(`no default capital for follower ${n} — set FOLLOWER_${n}_CAPITAL_USDC (whole USDC).`);
  }
  return fallback;
}

/** A discovered follower: its index, signing account, and committed capital. */
interface FollowerSetup {
  index: number;
  account: Account;
  wallet: WalletClient;
  capital: bigint;
}

/** Collect every FOLLOWER_N_PRIVATE_KEY present in the env (N = 1,2,…) into a signing context list. */
function discoverFollowers(pub: PublicClient): FollowerSetup[] {
  void pub;
  const out: FollowerSetup[] = [];
  for (let n = 1; n <= 8; n += 1) {
    const raw = process.env[`FOLLOWER_${n}_PRIVATE_KEY`];
    if (!raw || raw.trim().length === 0) continue;
    const key = (raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`;
    const account = privateKeyToAccount(key);
    const wallet = createWalletClient({ account, chain: mantleSepolia, transport: http(MANTLE_SEPOLIA_RPC) });
    out.push({ index: n, account, wallet, capital: capitalForFollower(n) });
  }
  if (out.length === 0) {
    throw new Error(
      'no FOLLOWER_*_PRIVATE_KEY set — set FOLLOWER_1_PRIVATE_KEY (and optionally FOLLOWER_2_PRIVATE_KEY ' +
        'for the 2-follower demo; 1 follower is the documented D-57 fallback). Each must be a funded Sepolia EOA.',
    );
  }
  return out;
}

/** The 4 tokens the executor must be approved on (D-63: USDC + the 3 base tokens). */
function allFourTokens(addrs: RuntimeAddresses): Address[] {
  return [
    getAddress(addrs.tokens.usdc),
    getAddress(addrs.tokens.wmnt),
    getAddress(addrs.tokens.meth),
    getAddress(addrs.tokens.weth),
  ];
}

/**
 * approveExecutorOnAllTokens — idempotent `approve(executor, cap)` on all 4 tokens for ONE follower.
 * Skips a token whose current allowance already covers `cap` (re-running does not spam approvals).
 */
async function approveExecutorOnAllTokens(
  pub: PublicClient,
  f: FollowerSetup,
  executor: Address,
  addrs: RuntimeAddresses,
): Promise<void> {
  const cap = capForToken(f.capital);
  for (const token of allFourTokens(addrs)) {
    const current = (await pub.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [f.account.address, executor],
    })) as bigint;

    if (current >= cap) {
      console.log({ event: 'approve_skipped', follower: f.account.address, token, current: current.toString(), note: 'allowance already covers cap (idempotent)' });
      continue;
    }

    const hash = await f.wallet.writeContract({
      address: token,
      abi: erc20Abi,
      functionName: 'approve',
      args: [executor, cap],
      account: f.account,
      chain: f.wallet.chain,
    });
    await waitForReceipt(pub, hash);
    console.log({ event: 'approved', follower: f.account.address, token, cap: cap.toString(), hash });
  }
}

/**
 * mirrorFollower — idempotent `mirror(agentId, capital, executor)` for ONE follower. Skips if the
 * follower is already `active` on (agentId, executor) — FollowRegistry.mirror reverts AlreadyFollowing
 * for an active edge, so re-running the runbook must not attempt a duplicate mirror.
 */
async function mirrorFollower(
  pub: PublicClient,
  f: FollowerSetup,
  followRegistry: Address,
  executor: Address,
  agentId: bigint,
): Promise<void> {
  const [capital, stateExecutor, mirroredAt, active] = (await pub.readContract({
    address: followRegistry,
    abi: followRegistryAbi,
    functionName: 'followState',
    args: [agentId, f.account.address],
  })) as [bigint, Address, bigint, boolean];

  if (active && getAddress(stateExecutor) === getAddress(executor)) {
    console.log({
      event: 'mirror_skipped',
      follower: f.account.address,
      capital: capital.toString(),
      mirroredAt: mirroredAt.toString(),
      note: 'already actively following (147, executor) — idempotent',
    });
    return;
  }

  const hash = await f.wallet.writeContract({
    address: followRegistry,
    abi: followRegistryAbi,
    functionName: 'mirror',
    args: [agentId, f.capital, executor],
    account: f.account,
    chain: f.wallet.chain,
  });
  await waitForReceipt(pub, hash);
  console.log({ event: 'mirrored', follower: f.account.address, agentId: agentId.toString(), capital: f.capital.toString(), executor, hash });
}

/**
 * setupFollowers — the runbook entry point. For each env follower: approve the executor on all 4 tokens
 * (D-63) then mirror(147, capital, executor) on the live FollowRegistry (D-57). Idempotent throughout.
 * Reads every address at runtime from addresses.json (W2). Returns the prepared follower addresses.
 */
export async function setupFollowers(): Promise<Address[]> {
  const addrs = loadAddresses();
  const executor = requireSequaExecutor(addrs); // throws (W2) if Plan 02-06 hasn't written it
  const followRegistry = requireFollowRegistry(addrs);
  const agentId = requireAgentId(addrs);

  const pub = createPublicClient({ chain: mantleSepolia, transport: http(MANTLE_SEPOLIA_RPC) });
  const followers = discoverFollowers(pub);

  console.log({
    event: 'setup_followers_start',
    executor,
    followRegistry,
    agentId: agentId.toString(),
    followers: followers.map((f) => ({ index: f.index, address: f.account.address, capital: f.capital.toString() })),
  });

  for (const f of followers) {
    await approveExecutorOnAllTokens(pub, f, executor, addrs); // D-63: all 4 tokens
    await mirrorFollower(pub, f, followRegistry, executor, agentId); // D-57: per-follower capital
  }

  const addresses = followers.map((f) => f.account.address);
  console.log({ event: 'setup_followers_done', followers: addresses });
  return addresses;
}

// Run only when executed directly (`tsx scripts/setupFollowers.ts`) — importable by tests without side effects.
if (isEntry(import.meta.url)) {
  setupFollowers()
    .then((addresses) => {
      console.log(`prepared ${addresses.length} follower(s): ${addresses.join(', ')}`);
      process.exit(0);
    })
    .catch((err) => {
      console.error({ event: 'setup_followers_fatal', err: String(err) });
      process.exit(1);
    });
}
