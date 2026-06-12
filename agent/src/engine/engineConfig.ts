// engine/engineConfig.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  The engine's FAIL-CLOSED boot guard + the LOCKED strategy constants (mirrors config.ts's
//  assertConfig / requireNonZeroAddress shape). The engine signs `executeTrade` with a dedicated
//  throwaway relayer EOA (D-53), so `assertEngineConfig()` THROWS at boot if RELAYER_PRIVATE_KEY is
//  unset OR the SequaExecutor address is unset/zero — a misconfigured boot is a LOUD crash here,
//  never a silent wrong-address signing path (W3).
//
//  dotenv is loaded once at config.ts (the canonical place); we import it here too so any entry
//  point that constructs the engine config standalone still gets .env populated (config.ts line 16
//  precedent — idempotent).
//
//  The SOURCE_BASELINE / SLIPPAGE_BPS constants are pinned here as the single source of truth the
//  scaler + dispatcher read (D-50/D-54). They are bigints because they feed the pure BigInt scaler.
// ════════════════════════════════════════════════════════════════════════════════════════════════

import 'dotenv/config';
import { isAddress, getAddress, zeroAddress, type Address } from 'viem';
import {
  loadAddresses,
  requireRelayerKey,
  type RuntimeAddresses,
} from '../chain/clients';

// ---------------------------------------------------------------------------------------------
//  LOCKED engine constants — the single source of truth (D-50/D-54/D-67).
// ---------------------------------------------------------------------------------------------

/**
 * The source's reference starting USDC — 10,000 USDC (6-dec). The denominator of the D-50
 * proportional scale: a follower with `followerCapital == SOURCE_BASELINE` mirrors the source size
 * 1:1. Pinned (D-50/D-11; corroborated by Phase1Deployer.OPERATOR_USDC_START = 10_000e6). Raw
 * base units (bigint) — NO parseUnits, feeds the pure BigInt scaler directly.
 */
export const SOURCE_BASELINE = 10_000_000000n; // 10,000 USDC, 6-dec

/** 1% slippage band — the same band as the agent's deriveSwapAmounts (D-54). */
export const SLIPPAGE_BPS = 100n;

/** Basis-points denominator (10_000 = 100%). */
export const BPS = 10_000n;

/** ~7s poll cadence — an on-camera-snappy ~5–10s mirror latency (D-67). */
export const ENGINE_POLL_MS = 7_000;

/**
 * The engine /healthz port (D-66). DISTINCT from the source agent's HEALTH_PORT (8080) so both
 * processes can co-host locally without an EADDRINUSE clash. Overridable via ENGINE_HEALTH_PORT.
 */
export const ENGINE_HEALTH_PORT = Number(process.env.ENGINE_HEALTH_PORT ?? 8081);

/** Per-scan block range cap (reuse DEFAULT_RECONCILE_BLOCK_CHUNK — the public-RPC eth_getLogs range cap). */
export const BLOCK_CHUNK = 9000n;

/** The live source agentId default (addresses.json `agentId`); overridden by loadAddresses().agentId when present. */
export const AGENT_ID = 147n;

// ---------------------------------------------------------------------------------------------
//  The resolved, validated engine config (consumed after assertEngineConfig() passes).
// ---------------------------------------------------------------------------------------------

export interface EngineConfig {
  addrs: RuntimeAddresses;
  sequaExecutor: Address;
  followRegistry: Address;
  sourceRegistry: Address;
  quoterV2: Address;
  swapRouter: Address;
  tokens: { usdc: Address; wmnt: Address; meth: Address; weth: Address };
  fee: number;
  agentId: bigint;
  relayerKey: `0x${string}`;
  deployBlock: bigint;
}

/** A non-zero, well-formed 0x address. Throws (fail-closed, W3) on undefined/empty/zero/malformed. */
function requireNonZeroAddress(label: string, value: string | undefined): Address {
  if (!value || value.length === 0) {
    throw new Error(`assertEngineConfig: required address "${label}" is unset/empty (fail-closed, W3).`);
  }
  if (!isAddress(value)) {
    throw new Error(`assertEngineConfig: "${label}" = "${value}" is not a valid 0x address (fail-closed, W3).`);
  }
  const checksummed = getAddress(value);
  if (checksummed === zeroAddress) {
    throw new Error(`assertEngineConfig: "${label}" is the zero address (fail-closed, W3 — refuse to boot).`);
  }
  return checksummed;
}

/**
 * assertEngineConfig — the engine's FAIL-CLOSED boot guard (W3). Validates the executor + follow
 * registry + source registry + venue + the 4 tokens + the relayer signing key, THROWS on any
 * missing/zero/placeholder, and returns the resolved EngineConfig. Call this at the TOP of the
 * engine daemon (Plan 02-05) before constructing any chain context.
 *
 * Specifically rejects (each a LOUD crash, never a silent wrong-address signing path):
 *   - sequaExecutor unset/zero  → no signing against a dead/wrong executor (Plan 02-06 writes it).
 *   - followRegistry unset/zero → no follower discovery against a dead registry.
 *   - sourceRegistry / swapRouter / quoterV2 / the 4 tokens unset/zero.
 *   - RELAYER_PRIVATE_KEY unset → cannot sign executeTrade (D-53; a dedicated throwaway key).
 */
export function assertEngineConfig(addressesOverride?: RuntimeAddresses): EngineConfig {
  const addrs = addressesOverride ?? loadAddresses();

  const sequaExecutor = requireNonZeroAddress('sequaExecutor', addrs.sequaExecutor);
  const followRegistry = requireNonZeroAddress('followRegistry', addrs.followRegistry);
  const sourceRegistry = requireNonZeroAddress('sourceRegistry', addrs.sourceRegistry);
  const swapRouter = requireNonZeroAddress('swapRouter', addrs.venue?.swapRouter);
  const quoterV2 = requireNonZeroAddress('quoterV2', addrs.venue?.quoterV2);

  const usdc = requireNonZeroAddress('tokens.usdc', addrs.tokens?.usdc);
  const wmnt = requireNonZeroAddress('tokens.wmnt', addrs.tokens?.wmnt);
  const meth = requireNonZeroAddress('tokens.meth', addrs.tokens?.meth);
  const weth = requireNonZeroAddress('tokens.weth', addrs.tokens?.weth);

  const fee = Number(addrs.fee);
  if (!Number.isInteger(fee) || fee <= 0) {
    throw new Error(`assertEngineConfig: \`fee\` = "${addrs.fee}" must be a positive integer tier (fail-closed, W3).`);
  }

  // agentId: a POSITIVE integer (registerIdentity.ts persists the real mint; default AGENT_ID otherwise).
  let agentId: bigint;
  if (addrs.agentId === undefined || addrs.agentId === null || String(addrs.agentId).length === 0) {
    agentId = AGENT_ID;
  } else {
    try {
      agentId = BigInt(String(addrs.agentId));
    } catch {
      throw new Error(`assertEngineConfig: \`agentId\` = "${addrs.agentId}" is not an integer (fail-closed, W3).`);
    }
    if (agentId <= 0n) {
      throw new Error(`assertEngineConfig: \`agentId\` = ${agentId.toString()} must be a POSITIVE integer (fail-closed, W3).`);
    }
  }

  // The relayer signing key — THROWS if RELAYER_PRIVATE_KEY is unset (clients.ts, D-53).
  const relayerKey = requireRelayerKey();

  // The cursor's init floor — the SourceRegistry deploy block (never genesis; D-56/D-61).
  const deployBlock = BigInt(addrs.sourceRegistryDeployBlock ?? 39799266);

  return {
    addrs,
    sequaExecutor,
    followRegistry,
    sourceRegistry,
    quoterV2,
    swapRouter,
    tokens: { usdc, wmnt, meth, weth },
    fee,
    agentId,
    relayerKey,
    deployBlock,
  };
}
