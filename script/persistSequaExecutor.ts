// script/persistSequaExecutor.ts
// DEPLOY WRITE-BACK for Plan 02-06 (W2 — addresses.json is the single source of truth).
//
// ┌──────────────────────────────────────────────────────────────────────────────────────────┐
// │ RUN ONLY AFTER THE LIVE BROADCAST. This mirrors persistAgentIdToAddresses                  │
// │ (agent/scripts/registerIdentity.ts): a MERGE-one-field write — read JSON, set the new      │
// │ fields, write back with 2-space indent + a trailing newline, KEEPING the rest. It performs │
// │ NO on-chain calls and persists only ADDRESSES (never a private key, T-02-21).              │
// │ Usage (from the deploy that captured them):                                                │
// │   cd agent && npx tsx ../script/persistSequaExecutor.ts <executor> <deployTx>              │
// └──────────────────────────────────────────────────────────────────────────────────────────┘

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

/**
 * The live Phase-0 FollowRegistry the Phase-2 engine reads (D-55). Reused VERBATIM (untouched);
 * recorded into addresses.json so loadAddresses() exposes it alongside the executor + relayer.
 */
const FOLLOW_REGISTRY = '0x8d5593076161321af5433742f7514172f2786aec';

/** repo root = script/.. (this file lives at <repo>/script/persistSequaExecutor.ts). */
function repoRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..');
}

/** Read RELAYER_ADDRESS from env (the public relayer address — never the key, T-02-21). */
function requireRelayerAddress(): string {
  const relayer = process.env.RELAYER_ADDRESS;
  if (!relayer) {
    throw new Error(
      'RELAYER_ADDRESS not set — export the relayer EOA ADDRESS (the same one passed to the deploy ' +
        "script's setRelayer). The write-back persists the PUBLIC address only, never the key (T-02-21).",
    );
  }
  return relayer;
}

/**
 * Merge sequaExecutor + relayer + followRegistry into addresses.json — the single source of truth
 * the engine + reconciler + Phase-4 read. Merge (not clobber): keep every existing field; 2-space
 * indent + trailing newline (mirrors persistAgentIdToAddresses).
 */
function persistToAddresses(executor: string, relayer: string): void {
  const path = resolve(repoRoot(), 'addresses.json');
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  json.sequaExecutor = executor;
  json.relayer = relayer;
  json.followRegistry = FOLLOW_REGISTRY;
  writeFileSync(path, JSON.stringify(json, null, 2) + '\n', 'utf8');
}

/**
 * Add a contracts.sequaExecutor block to deployments/sepolia.json mirroring the followRegistry
 * block shape (address / deployTx / explorerUrl / verificationUrl / verified). `verified` starts
 * false; VerifySequaExecutor.sh flips it to true once Mantlescan renders the green check.
 */
function persistToDeployments(executor: string, deployTx: string): void {
  const path = resolve(repoRoot(), 'deployments', 'sepolia.json');
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  const contracts = (json.contracts ?? {}) as Record<string, unknown>;
  const explorerBase = 'https://sepolia.mantlescan.xyz/address/';
  contracts.sequaExecutor = {
    address: executor,
    deployTx,
    explorerUrl: `${explorerBase}${executor}`,
    verificationUrl: `${explorerBase}${executor}#code`,
    verified: false,
    note:
      'Non-custodial mirror executor (REQ-03 / DEC-003). Router constructor-pinned to the UniV3-fork ' +
      '(D-43); relayer allowlisted, per-token ceilings + maxSlippageBps set at deploy (D-52/D-54/D-59). ' +
      'Deployed by script/DeploySequaExecutor.s.sol. Set verified=true after VerifySequaExecutor.sh.',
  };
  json.contracts = contracts;
  writeFileSync(path, JSON.stringify(json, null, 2) + '\n', 'utf8');
}

function main(): void {
  const [executor, deployTx] = process.argv.slice(2);
  if (!executor || !deployTx) {
    console.error('usage: npx tsx ../script/persistSequaExecutor.ts <executor> <deployTx>');
    process.exit(1);
    return;
  }
  const relayer = requireRelayerAddress();

  persistToAddresses(executor, relayer);
  persistToDeployments(executor, deployTx);

  console.log(
    JSON.stringify({
      sequaExecutor: executor,
      relayer,
      followRegistry: FOLLOW_REGISTRY,
      deployTx,
      wroteAddressesJson: true,
      wroteDeploymentsSepoliaJson: true,
    }),
  );
}

main();
