/**
 * pumpWmnt.ts — DEMO-ONLY price driver (not a Phase-2 deliverable).
 *
 * Drives the WMNT/USDC pool price UP with a sustained run of real USDC->WMNT swaps so the live source
 * agent's 5/20 momentum MAs cross upward and it emits an organic BUY (which the engine then mirrors to
 * the followers). Used to force the on-camera BUY mirror when ambient noise is too slow. Signs with the
 * NOISE_BOT key (already funded + router-approved) — run ONLY while the noise bot process is stopped
 * (one-process-per-key, D-53). Moves only testnet value.
 *
 * Run from agent/:  npx tsx scripts/pumpWmnt.ts [count] [usdcPerSwap]
 */
import { config } from 'dotenv';
import { createWalletClient, createPublicClient, http, parseUnits, getAddress, maxUint256 } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mantleSepoliaTestnet } from 'viem/chains';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(here, '..', '..', '.env') });
config({ path: resolve(here, '..', '.env') });

const RPC = process.env.MANTLE_SEPOLIA_RPC ?? 'https://rpc.sepolia.mantle.xyz';
const addrs = JSON.parse(readFileSync(resolve(here, '..', '..', 'addresses.json'), 'utf8'));
const USDC = getAddress(addrs.tokens.usdc);
const OUT_SYM = (process.argv[4] ?? 'wmnt').toLowerCase();
const TOKEN_OUT = getAddress(addrs.tokens[OUT_SYM]);
const ROUTER = getAddress(addrs.venue?.swapRouter ?? addrs.swapRouter);
const FEE = Number(addrs.venue?.fee ?? addrs.fee ?? 3000);

const COUNT = Number(process.argv[2] ?? 10);
const USDC_PER_SWAP = Number(process.argv[3] ?? 200);

const pk = process.env.NOISE_BOT_PRIVATE_KEY!;
const account = privateKeyToAccount((pk.startsWith('0x') ? pk : `0x${pk}`) as `0x${string}`);
const wallet = createWalletClient({ account, chain: mantleSepoliaTestnet, transport: http(RPC) });
const pub = createPublicClient({ chain: mantleSepoliaTestnet, transport: http(RPC) });

const erc20 = [
  { type: 'function', name: 'allowance', stateMutability: 'view', inputs: [{ name: 'o', type: 'address' }, { name: 's', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'approve', stateMutability: 'nonpayable', inputs: [{ name: 's', type: 'address' }, { name: 'a', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ type: 'uint256' }] },
] as const;

const routerAbi = [
  {
    type: 'function', name: 'exactInputSingle', stateMutability: 'payable',
    inputs: [{ name: 'params', type: 'tuple', components: [
      { name: 'tokenIn', type: 'address' }, { name: 'tokenOut', type: 'address' }, { name: 'fee', type: 'uint24' },
      { name: 'recipient', type: 'address' }, { name: 'deadline', type: 'uint256' }, { name: 'amountIn', type: 'uint256' },
      { name: 'amountOutMinimum', type: 'uint256' }, { name: 'sqrtPriceLimitX96', type: 'uint160' },
    ] }],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
] as const;

async function main() {
  console.log(`pump: ${COUNT} swaps x ${USDC_PER_SWAP} USDC -> ${OUT_SYM.toUpperCase()} on router ${ROUTER} fee ${FEE} as ${account.address}`);
  const allowance = (await pub.readContract({ address: USDC, abi: erc20, functionName: 'allowance', args: [account.address, ROUTER] })) as bigint;
  if (allowance < parseUnits(String(USDC_PER_SWAP * COUNT), 6)) {
    const h = await wallet.writeContract({ address: USDC, abi: erc20, functionName: 'approve', args: [ROUTER, maxUint256] });
    await pub.waitForTransactionReceipt({ hash: h });
    console.log(`approved USDC -> router (${h})`);
  }
  const amountIn = parseUnits(String(USDC_PER_SWAP), 6);
  for (let i = 1; i <= COUNT; i++) {
    try {
      const hash = await wallet.writeContract({
        address: ROUTER, abi: routerAbi, functionName: 'exactInputSingle',
        args: [{ tokenIn: USDC, tokenOut: TOKEN_OUT, fee: FEE, recipient: account.address, deadline: BigInt(Math.floor(Date.now() / 1000) + 600), amountIn, amountOutMinimum: 0n, sqrtPriceLimitX96: 0n }],
      });
      await pub.waitForTransactionReceipt({ hash });
      console.log(`  pump ${i}/${COUNT} USDC->WMNT ${amountIn} ${hash}`);
    } catch (e) {
      console.warn(`  pump ${i}/${COUNT} failed: ${String(e).split('\n')[0]}`);
    }
  }
  console.log('pump done — WMNT price driven up; the source agent should emit a BUY within ~1-3 ticks.');
}
main().catch((e) => { console.error(e); process.exit(1); });
