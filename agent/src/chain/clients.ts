// chain/clients.ts
// viem clients + the SINGLE runtime address source for the chain layer.
//
// W2 / D-43 discipline: every venue + registry address is read AT RUNTIME from the repo-root
// addresses.json (Plan 01 write-back; Plan 06 fills `sourceRegistry`; registerIdentity.ts fills
// `agentId`). NOTHING in this layer hard-codes a deployed address — see the grep gate in the plan
// (`grep -nE "0x[a-fA-F0-9]{40}" recordSignal.ts` must be empty). The ERC-8004 IdentityRegistry is
// the one canonical, immutable protocol address (DEC-004), so it is read from env-or-default in
// registerIdentity.ts, never baked into the hot path.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  createPublicClient,
  createWalletClient,
  http,
  defineChain,
  getAddress,
  type PublicClient,
  type WalletClient,
  type Address,
  type Account,
} from 'viem';
import { privateKeyToAccount, nonceManager } from 'viem/accounts';

/** Mantle Sepolia (chain 5003) — the Phase 1 venue (D-41, Sepolia-only). */
export const MANTLE_SEPOLIA_RPC = 'https://rpc.sepolia.mantle.xyz';

export const mantleSepolia = defineChain({
  id: 5003,
  name: 'Mantle Sepolia',
  nativeCurrency: { name: 'Mantle', symbol: 'MNT', decimals: 18 },
  rpcUrls: { default: { http: [MANTLE_SEPOLIA_RPC] } },
  testnet: true,
});

/** The 4 mock tokens + their decimals (addresses.json shape, Plan 01). */
export interface TokenAddresses {
  usdc: Address;
  wmnt: Address;
  meth: Address;
  weth: Address;
}

/** The self-deployed UniV3 fork venue (addresses.json `venue`, Plan 01 / D-43). */
export interface VenueAddresses {
  factory: Address;
  swapRouter: Address;
  quoterV2: Address;
  nonfungiblePositionManager: Address;
}

/** The 3 self-deployed UniV3 pools (addresses.json `pools`, Plan 01 / D-43). All fee=3000. */
export interface PoolAddresses {
  wmntUsdc: Address;
  methUsdc: Address;
  wethUsdc: Address;
}

/**
 * RuntimeAddresses — the parsed, checksummed view of addresses.json the chain layer consumes.
 * `sourceRegistry` and `agentId` are OPTIONAL here: Plan 06 writes the redeployed `sourceRegistry`
 * and registerIdentity.ts writes `agentId` at mint time. A consumer that needs them calls
 * requireSourceRegistry() / requireAgentId(), which throw a clear error if not yet populated —
 * NEVER a silent fallback to a stale dev address (W2).
 */
export interface RuntimeAddresses {
  chainId: number;
  venue: VenueAddresses;
  pools: PoolAddresses;
  tokens: TokenAddresses;
  fee: number;
  decimals: { usdc: number; wmnt: number; meth: number; weth: number };
  /** Filled by Plan 06's SourceRegistry redeploy write-back. */
  sourceRegistry?: Address;
  /** The Phase-2 SequaExecutor — written by Plan 02-06's deploy. The engine signs executeTrade against it (D-52). */
  sequaExecutor?: Address;
  /** The dedicated relayer EOA address (D-53) — written by Plan 02-06's setRelayer allowlist step. */
  relayer?: Address;
  /** The live FollowRegistry the engine reads for follower discovery (D-55). */
  followRegistry?: Address;
  /**
   * The canonical, IMMUTABLE ERC-8004 ReputationRegistry (DEC-004) — written in addresses.json by
   * Plan 03-02. The Phase-3 getSummary read-helper + the follower-signed giveFeedback runbook read it
   * at runtime via requireReputationRegistry(); never a hard-coded literal in the consuming module (W2).
   */
  reputationRegistry?: Address;
  /**
   * Block the SourceRegistry was deployed in (decimal). The reconciler defaults its `fromBlock` to
   * this so it scans `[deploy, latest]` instead of from genesis — scanning from 0 would make the D-40
   * gate time out on the public Mantle RPC (no registry events exist before this block anyway).
   */
  sourceRegistryDeployBlock?: number;
  /** Filled by registerIdentity.ts at ERC-8004 mint time (NOT 1 — Pitfall 6). */
  agentId?: string;
}

/** Locate the repo-root addresses.json relative to this module (agent/src/chain → repo root). */
export function addressesJsonPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  // agent/src/chain  ->  ../../..  -> repo root
  return resolve(here, '..', '..', '..', 'addresses.json');
}

/** Read + checksum-normalize addresses.json once. Throws if the file or a required field is absent. */
export function loadAddresses(path: string = addressesJsonPath()): RuntimeAddresses {
  const raw = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const venue = raw.venue as Record<string, string> | undefined;
  const pools = raw.pools as Record<string, string> | undefined;
  const tokens = raw.tokens as Record<string, string> | undefined;
  if (!venue || !tokens) throw new Error(`addresses.json missing venue/tokens (read ${path})`);
  if (!pools) throw new Error(`addresses.json missing pools (read ${path})`);

  const out: RuntimeAddresses = {
    chainId: Number(raw.chainId),
    venue: {
      factory: getAddress(venue.factory!),
      swapRouter: getAddress(venue.swapRouter!),
      quoterV2: getAddress(venue.quoterV2!),
      nonfungiblePositionManager: getAddress(venue.nonfungiblePositionManager!),
    },
    pools: {
      wmntUsdc: getAddress(pools.wmntUsdc!),
      methUsdc: getAddress(pools.methUsdc!),
      wethUsdc: getAddress(pools.wethUsdc!),
    },
    tokens: {
      usdc: getAddress(tokens.usdc!),
      wmnt: getAddress(tokens.wmnt!),
      meth: getAddress(tokens.meth!),
      weth: getAddress(tokens.weth!),
    },
    fee: Number(raw.fee),
    decimals: raw.decimals as RuntimeAddresses['decimals'],
  };
  if (typeof raw.sourceRegistry === 'string' && raw.sourceRegistry.length > 0) {
    out.sourceRegistry = getAddress(raw.sourceRegistry);
  }
  if (typeof raw.sequaExecutor === 'string' && raw.sequaExecutor.length > 0) {
    out.sequaExecutor = getAddress(raw.sequaExecutor);
  }
  if (typeof raw.relayer === 'string' && raw.relayer.length > 0) {
    out.relayer = getAddress(raw.relayer);
  }
  if (typeof raw.followRegistry === 'string' && raw.followRegistry.length > 0) {
    out.followRegistry = getAddress(raw.followRegistry);
  }
  if (typeof raw.reputationRegistry === 'string' && raw.reputationRegistry.length > 0) {
    out.reputationRegistry = getAddress(raw.reputationRegistry);
  }
  if (raw.sourceRegistryDeployBlock !== undefined && raw.sourceRegistryDeployBlock !== null) {
    const block = Number(raw.sourceRegistryDeployBlock);
    if (Number.isInteger(block) && block >= 0) out.sourceRegistryDeployBlock = block;
  }
  if (raw.agentId !== undefined && raw.agentId !== null) {
    out.agentId = String(raw.agentId);
  }
  return out;
}

/**
 * The SourceRegistry address — read at runtime from addresses.json (W2). Throws (never falls back
 * to a hard-coded dev address) if Plan 06 has not yet written it. This is the function the hot path
 * uses so no literal address ever appears in recordSignal.ts.
 */
export function requireSourceRegistry(addrs: RuntimeAddresses): Address {
  if (!addrs.sourceRegistry) {
    throw new Error(
      'addresses.json has no `sourceRegistry` yet — Plan 06 redeploys SourceRegistry and writes its address. ' +
        'The hot path reads it at runtime; refusing to use any hard-coded throwaway address (W2).',
    );
  }
  return addrs.sourceRegistry;
}

/**
 * The SequaExecutor address — read at runtime from addresses.json (W2). Throws (never a hard-coded
 * fallback) if Plan 02-06 has not yet deployed + written it. The engine signs executeTrade against
 * exactly this address; refusing to sign against a stale/placeholder executor is the W2/W3 guard.
 */
export function requireSequaExecutor(addrs: RuntimeAddresses): Address {
  if (!addrs.sequaExecutor) {
    throw new Error(
      'addresses.json has no `sequaExecutor` yet — Plan 02-06 deploys SequaExecutor and writes its address. ' +
        'The engine reads it at runtime; refusing to sign executeTrade against any hard-coded address (W2/W3).',
    );
  }
  return addrs.sequaExecutor;
}

/** The FollowRegistry address — read at runtime from addresses.json (D-55/W2). Throws if unset. */
export function requireFollowRegistry(addrs: RuntimeAddresses): Address {
  if (!addrs.followRegistry) {
    throw new Error(
      'addresses.json has no `followRegistry` yet — the live FollowRegistry the engine reads for ' +
        'follower discovery (D-55). The engine reads it at runtime; refusing to scan a hard-coded address (W2).',
    );
  }
  return addrs.followRegistry;
}

/**
 * The canonical ERC-8004 ReputationRegistry address — read at runtime from addresses.json (DEC-004 / W2).
 * Throws (never falls back to a hard-coded literal) if Plan 03-02 has not written it. The getSummary
 * read-helper + the follower-signed giveFeedback runbook call this so no registry literal ever appears
 * in a consuming module — the address lives ONCE in addresses.json (the W2 single source of truth).
 */
export function requireReputationRegistry(addrs: RuntimeAddresses): Address {
  if (!addrs.reputationRegistry) {
    throw new Error(
      'addresses.json has no `reputationRegistry` yet — Plan 03-02 writes the canonical ERC-8004 ' +
        'ReputationRegistry address (DEC-004). The read-helper/runbook reads it at runtime; refusing to ' +
        'call getSummary/giveFeedback against a hard-coded address (W2).',
    );
  }
  return addrs.reputationRegistry;
}

/** The ERC-8004 agentId — read at runtime from addresses.json (persisted by registerIdentity.ts). */
export function requireAgentId(addrs: RuntimeAddresses): bigint {
  if (addrs.agentId === undefined) {
    throw new Error(
      'addresses.json has no `agentId` yet — registerIdentity.ts mints the ERC-8004 identity and ' +
        'persists the agentId captured from the mint event (NOT 1 — Pitfall 6).',
    );
  }
  return BigInt(addrs.agentId);
}

/** A read-only public client (quotes, receipts, log reads) on Mantle Sepolia. */
export function makePublicClient(rpcUrl: string = MANTLE_SEPOLIA_RPC): PublicClient {
  return createPublicClient({ chain: mantleSepolia, transport: http(rpcUrl) });
}

/**
 * A wallet client signing from the operator EOA (D-26). The key is read from OPERATOR_PRIVATE_KEY
 * (gitignored .env, T-1-01) ONLY when this is called — module import never reads secrets, so the
 * offline test/eval gates load this file without a key present.
 */
export function makeOperatorWalletClient(
  privateKey: `0x${string}` = requireOperatorKey(),
  rpcUrl: string = MANTLE_SEPOLIA_RPC,
): WalletClient {
  const account = privateKeyToAccount(privateKey);
  return createWalletClient({ account, chain: mantleSepolia, transport: http(rpcUrl) });
}

/** The operator account (address + signer) derived from OPERATOR_PRIVATE_KEY. */
export function operatorAccount(privateKey: `0x${string}` = requireOperatorKey()) {
  return privateKeyToAccount(privateKey);
}

/** Read OPERATOR_PRIVATE_KEY from the environment, normalizing the 0x prefix. Throws if absent. */
export function requireOperatorKey(): `0x${string}` {
  const raw = process.env.OPERATOR_PRIVATE_KEY;
  if (!raw) throw new Error('OPERATOR_PRIVATE_KEY not set (gitignored .env, D-26).');
  const hex = raw.startsWith('0x') ? raw : `0x${raw}`;
  return hex as `0x${string}`;
}

// ---------------------------------------------------------------------------------------------
//  The RELAYER signing triple (Phase 2 engine, D-52/D-53). A DEDICATED throwaway EOA, separate from
//  the operator + noise-bot keys, that signs SequaExecutor.executeTrade. The account carries viem's
//  `nonceManager` so the engine can fire back-to-back mirror txs without manual nonce bookkeeping
//  (02-RESEARCH Pattern 3) — many BUYs across many followers may dispatch in one poll tick.
//  Mirrors requireOperatorKey/operatorAccount/makeOperatorWalletClient VERBATIM but reads
//  RELAYER_PRIVATE_KEY; module import never reads the secret (lazy — offline gates load this file
//  without a key present).
// ---------------------------------------------------------------------------------------------

/** Read RELAYER_PRIVATE_KEY from the environment, normalizing the 0x prefix. Throws if absent (D-53). */
export function requireRelayerKey(): `0x${string}` {
  const raw = process.env.RELAYER_PRIVATE_KEY;
  if (!raw) throw new Error('RELAYER_PRIVATE_KEY not set (gitignored .env, D-53).');
  const hex = raw.startsWith('0x') ? raw : `0x${raw}`;
  return hex as `0x${string}`;
}

/** The relayer account (address + signer) derived from RELAYER_PRIVATE_KEY, with the nonceManager. */
export function relayerAccount(privateKey: `0x${string}` = requireRelayerKey()): Account {
  return privateKeyToAccount(privateKey, { nonceManager });
}

/**
 * A wallet client signing from the relayer EOA (D-53). The key is read from RELAYER_PRIVATE_KEY
 * (gitignored .env) ONLY when called — module import never reads secrets. The account's nonceManager
 * sequences concurrent executeTrade txs within a poll tick.
 */
export function makeRelayerWalletClient(
  privateKey: `0x${string}` = requireRelayerKey(),
  rpcUrl: string = MANTLE_SEPOLIA_RPC,
): WalletClient {
  const account = privateKeyToAccount(privateKey, { nonceManager });
  return createWalletClient({ account, chain: mantleSepolia, transport: http(rpcUrl) });
}

// ---------------------------------------------------------------------------------------------
//  The FOLLOWER signing triple (Phase 3 reputation accrual, D-71/D-74). These sign
//  ReputationRegistry.giveFeedback so `msg.sender == follower` — the credential's whole trust story
//  (ERC-8004 attributes feedback to msg.sender; there is no "from" param). The follower is a DISTINCT
//  signer from the relayer (D-53 one-process-per-key) and the operator/owner — NEVER sign feedback
//  with the operator/relayer/owner key: the registry reverts "Self-feedback not allowed" because those
//  are authorized-or-owner of agent 147 (Pitfall 1). The runtime assert (signer ∉ {owner, approved})
//  lands in the 03-04/03-06 runbook; this layer only constructs the per-follower wallet.
//
//  Parameterized by the follower index `n` (there are MULTIPLE distinct demo followers, D-74) — it
//  reads FOLLOWER_${n}_PRIVATE_KEY, agreeing with setupFollowers.ts's discoverFollowers mapping
//  (FOLLOWER_n_PRIVATE_KEY ↔ FOLLOWER_n_ADDRESS ↔ the address found in followersOf(147)). The account
//  carries viem's `nonceManager` so back-to-back giveFeedback txs for one follower sequence without
//  manual nonce bookkeeping. Module import never reads a secret (lazy — offline gates load this file
//  without keys present). Keys live ONLY in the gitignored agent/.env (throwaway, gas-only — D-76).
// ---------------------------------------------------------------------------------------------

/**
 * Read FOLLOWER_${n}_PRIVATE_KEY from the environment, normalizing the 0x prefix. Throws if absent
 * (D-71/D-76). NEVER logs the key.
 */
export function requireFollowerKey(n: number): `0x${string}` {
  const raw = process.env[`FOLLOWER_${n}_PRIVATE_KEY`];
  if (!raw) throw new Error(`FOLLOWER_${n}_PRIVATE_KEY not set (gitignored .env, D-71/D-76).`);
  const hex = raw.startsWith('0x') ? raw : `0x${raw}`;
  return hex as `0x${string}`;
}

/** The follower-n account (address + signer) derived from FOLLOWER_${n}_PRIVATE_KEY, with the nonceManager. */
export function followerAccount(n: number, privateKey: `0x${string}` = requireFollowerKey(n)): Account {
  return privateKeyToAccount(privateKey, { nonceManager });
}

/**
 * A wallet client signing from follower-n's EOA (D-71). The key is read from FOLLOWER_${n}_PRIVATE_KEY
 * (gitignored .env) ONLY when called — module import never reads secrets. giveFeedback signed by this
 * client lands on-chain as `msg.sender == follower` (NewFeedback.clientAddress == this address).
 */
export function makeFollowerWalletClient(n: number, rpcUrl: string = MANTLE_SEPOLIA_RPC): WalletClient {
  const account = privateKeyToAccount(requireFollowerKey(n), { nonceManager });
  return createWalletClient({ account, chain: mantleSepolia, transport: http(rpcUrl) });
}
