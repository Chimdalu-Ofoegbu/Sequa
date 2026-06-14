/**
 * fundDemo.ts — one-command pre-stage for the Phase 2 mirror demo.
 *
 * Funds the three throwaway Sepolia EOAs (relayer + 2 followers) so the
 * Plan 02-06 deploy checkpoint and the Plan 02-07 live demo are copy-paste:
 *   - MNT gas  → relayer / follower1 / follower2 (sent from DEPLOYER_PRIVATE_KEY)
 *   - mUSDC    → follower1 (500) / follower2 (1000) via the public MockERC20.mint
 *               (different capital per follower proves D-50 proportional scaling)
 *
 * Idempotent: tops up only what's missing; safe to re-run. Reads addresses from
 * the gitignored .env (RELAYER_ADDRESS / FOLLOWER_1_ADDRESS / FOLLOWER_2_ADDRESS)
 * and the USDC address from addresses.json. Moves only testnet value.
 *
 * Run from agent/:  npx tsx scripts/fundDemo.ts
 */
import { config } from 'dotenv';
import { createWalletClient, createPublicClient, http, parseEther, getAddress, formatEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mantleSepoliaTestnet } from 'viem/chains';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)); // agent/scripts
config({ path: resolve(here, '..', '..', '.env') });  // root .env  (deployer key, rpc, addresses)
config({ path: resolve(here, '..', '.env') });        // agent/.env (addresses too — harmless overlap)

const RPC = process.env.MANTLE_SEPOLIA_RPC ?? 'https://rpc.sepolia.mantle.xyz';
const addrs = JSON.parse(readFileSync(resolve(here, '..', '..', 'addresses.json'), 'utf8'));
const USDC = getAddress(addrs.tokens.usdc);

function req(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} not set — run the Phase 2 key generation first`);
  return v;
}
const gasPk = req('DEPLOYER_PRIVATE_KEY');
const account = privateKeyToAccount((gasPk.startsWith('0x') ? gasPk : `0x${gasPk}`) as `0x${string}`);
const wallet = createWalletClient({ account, chain: mantleSepoliaTestnet, transport: http(RPC) });
const pub = createPublicClient({ chain: mantleSepoliaTestnet, transport: http(RPC) });

const relayer = getAddress(req('RELAYER_ADDRESS'));
const f1 = getAddress(req('FOLLOWER_1_ADDRESS'));
const f2 = getAddress(req('FOLLOWER_2_ADDRESS'));

const mintAbi = [{ type: 'function', name: 'mint', stateMutability: 'nonpayable', inputs: [{ name: 'to', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [] }] as const;
const balAbi = [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ type: 'uint256' }] }] as const;

async function ensureGas(to: `0x${string}`, label: string, target: bigint) {
  const bal = await pub.getBalance({ address: to });
  if (bal >= target) { console.log(`  ${label.padEnd(9)} MNT ok      ${formatEther(bal)}`); return; }
  const value = target - bal;
  const hash = await wallet.sendTransaction({ to, value });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`  ${label.padEnd(9)} MNT +${formatEther(value)}  ${hash}`);
}
async function ensureUsdc(to: `0x${string}`, label: string, target: bigint) {
  const bal = (await pub.readContract({ address: USDC, abi: balAbi, functionName: 'balanceOf', args: [to] })) as bigint;
  if (bal >= target) { console.log(`  ${label.padEnd(9)} USDC ok     ${bal}`); return; }
  const amount = target - bal;
  const hash = await wallet.writeContract({ address: USDC, abi: mintAbi, functionName: 'mint', args: [to, amount] });
  await pub.waitForTransactionReceipt({ hash });
  console.log(`  ${label.padEnd(9)} USDC +${amount}  ${hash}`);
}

async function main() {
  console.log(`Funding from deployer ${account.address} on chain ${mantleSepoliaTestnet.id}\n`);
  console.log('Gas (MNT):');
  await ensureGas(relayer, 'relayer', parseEther('1.5'));
  await ensureGas(f1, 'follower1', parseEther('0.6'));
  await ensureGas(f2, 'follower2', parseEther('0.6'));
  console.log('Capital (mUSDC, 6-dec):');
  await ensureUsdc(f1, 'follower1', 500_000000n);   // 500 USDC
  await ensureUsdc(f2, 'follower2', 1000_000000n);  // 1000 USDC — DIFFERENT capital (D-57) proves D-50 scaling
  console.log('\nDone — relayer gas-funded; followers hold 500 vs 1000 USDC.');
}
main().catch((e) => { console.error(e); process.exit(1); });
