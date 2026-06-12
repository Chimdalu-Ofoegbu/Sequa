// engine/dispatch.ts
// ════════════════════════════════════════════════════════════════════════════════════════════════
//  THE PER-FOLLOWER MIRROR DISPATCH (D-50/D-51/D-54/D-61). For ONE decoded source signal and ONE
//  active follower, this signs `SequaExecutor.executeTrade(follower, signal)` with the relayer EOA —
//  the only new signing logic in Phase 2. Everything else is COMPOSITION of verified Phase-1
//  primitives (RESEARCH "Don't Hand-Roll"):
//    - scaleBuyAmount  (engine/scaling.ts)        — D-50 proportional BUY sizing (BigInt, no float)
//    - quote           (chain/quote.ts)           — D-54 re-quote via simulateContract (Pitfall 2)
//    - encodeSignal    (chain/reconcile-shared.ts)— the ONE 5-field codec (D-40 — never reimplement)
//    - waitForReceipt  (chain/recordSignal.ts)    — the bounded receipt wait (a stuck tx can't wedge us)
//    - sequaExecutorAbi(chain/abis.ts)            — executeTrade(follower, bytes signal)
//
//  Direction (Claude's Discretion, RESEARCH §Code Examples): BUY when tokenIn == USDC, SELL when
//  tokenOut == USDC. The engine (engine.ts) classifies direction from the decoded tuple and passes it
//  in; this module trusts that classification.
//
//  D-51 idempotent SELL no-op: `sellAmountOrSkip` returns null for a zero/dust on-chain balance so a
//  SELL re-fire is safe (re-selling a zero/dust balance is a no-op). That idempotency is what lets the
//  engine be conservative on the cursor for BUYs (which are NOT idempotent — a re-dispatch re-pulls
//  capital) while tolerating SELL replays (D-61, Pitfall 3).
//
//  Caller isolation (D-61): a bounded retry wraps the write+receipt for TRANSIENT RPC/timeout errors;
//  a genuine revert (allowance/slippage/ceiling) is NOT retried (it would just re-revert) — it throws
//  immediately so the engine's per-follower try/catch logs+skips it. On retry exhaustion we also throw.
//  One follower's failure never blocks the rest (Pitfall 4 — sequential `for…of` on the relayer key).
// ════════════════════════════════════════════════════════════════════════════════════════════════

import { getAddress, type Address, type Hex, type PublicClient, type WalletClient, type Account } from 'viem';
import { encodeSignal, type DecodedSignal } from '../chain/reconcile-shared';
import { waitForReceipt } from '../chain/recordSignal';
import { quote } from '../chain/quote';
import { erc20Abi, sequaExecutorAbi } from '../chain/abis';
import { scaleBuyAmount } from './scaling';
import { SOURCE_BASELINE, SLIPPAGE_BPS, BPS } from './engineConfig';

/**
 * sellAmountOrSkip — the PURE D-51 SELL no-op guard. A SELL flat-sells 100% of the follower's on-chain
 * balance, but a ZERO or DUST balance must return a graceful no-op skip (null), NOT attempt a swap.
 *
 *   dustFloor = 10^baseDecimals (one whole base token — matches the agent's deriveSwapAmounts floor).
 *   held <= 0 || held < dustFloor → null (skip);  else → held (sell 100%).
 *
 * All amounts are raw base units (bigint) — NO parseUnits, NO floats. This is the Plan 02-02
 * `dispatch.test.ts` spec; it is also the same floor `engine/scaling.ts`'s SELL counterpart relies on,
 * and the reconciler's follower classifier (02-07) reuses this idempotency contract.
 */
export function sellAmountOrSkip(held: bigint, baseDecimals: number): bigint | null {
  const dustFloor = 10n ** BigInt(baseDecimals); // 1 whole base token (matches the agent's dust floor)
  if (held <= 0n || held < dustFloor) return null; // graceful no-op (D-51) — classified, not an error
  return held; // sell 100% of the on-chain balance
}

/** The minimal config surface dispatchToFollower needs (a subset of EngineConfig). */
export interface DispatchConfig {
  sequaExecutor: Address;
  quoterV2: Address;
  fee: number;
  tokens: { usdc: Address; wmnt: Address; meth: Address; weth: Address };
  /** Per-token decimals (addresses.json `decimals`) — used to size the SELL dust floor per token. */
  decimals: { usdc: number; wmnt: number; meth: number; weth: number };
}

/** The outcome of a single per-follower dispatch (classification, not just success/failure). */
export type DispatchResult =
  | { status: 'mirrored'; direction: 'BUY' | 'SELL'; amountIn: bigint; minOut: bigint; capped: boolean; hash: Hex }
  | { status: 'zero-noop'; direction: 'BUY' | 'SELL' };

/** How many transient-error retries to attempt before giving up and throwing (caller isolates+skips). */
export const DISPATCH_TRANSIENT_RETRIES = 2;

/**
 * baseDecimalsFor — map a token address to its decimals from the engine config. Defaults to 18 for an
 * unknown token (the conservative dust floor) rather than throwing, so an unexpected token classifies
 * as a no-op skip instead of crashing the whole dispatch loop. USDC is 6-dec; the 3 base tokens 18-dec.
 */
export function baseDecimalsFor(token: Address, cfg: DispatchConfig): number {
  const t = getAddress(token);
  if (t === getAddress(cfg.tokens.usdc)) return cfg.decimals.usdc;
  if (t === getAddress(cfg.tokens.wmnt)) return cfg.decimals.wmnt;
  if (t === getAddress(cfg.tokens.meth)) return cfg.decimals.meth;
  if (t === getAddress(cfg.tokens.weth)) return cfg.decimals.weth;
  return 18; // unknown token → conservative 1-whole-token floor (a SELL of an unknown token no-ops)
}

/**
 * isTransientDispatchError — only a momentary RPC/timeout warrants a retry. A contract REVERT
 * (insufficient allowance per Pitfall 6, slippage, the executor's per-token ceiling) is deterministic:
 * retrying just re-reverts and (worse) churns the relayer nonce, so we DO NOT retry it — it throws
 * immediately and the engine isolates+skips that follower. Heuristic by message; conservative (an
 * unrecognized error is treated as NON-transient so we never loop on a real failure).
 */
function isTransientDispatchError(err: unknown): boolean {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  // A revert / known business failure is NOT transient — do not retry it.
  if (
    msg.includes('revert') ||
    msg.includes('notrelayer') ||
    msg.includes('amountexceedsceiling') ||
    msg.includes('insufficient') ||
    msg.includes('allowance') ||
    msg.includes('slippage') ||
    msg.includes('too little received')
  ) {
    return false;
  }
  // Momentary infra hiccups ARE transient — a bounded retry is worth it.
  return (
    msg.includes('timeout') ||
    msg.includes('timed out') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('socket') ||
    msg.includes('fetch failed') ||
    msg.includes('network') ||
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('503') ||
    msg.includes('504') ||
    msg.includes('rate limit')
  );
}

/**
 * signExecuteTrade — encode the 5-field signal (SHARED codec) and sign executeTrade with the relayer,
 * then await the bounded receipt. Wrapped in a small TRANSIENT-only retry (D-61): a real revert throws
 * on the first attempt (not retried — it would re-revert and churn the nonce); a transient RPC/timeout
 * is retried up to DISPATCH_TRANSIENT_RETRIES times; on exhaustion the last error throws so the caller
 * isolates+skips this follower. Sequential by construction — the engine awaits this per follower.
 */
async function signExecuteTrade(
  pub: PublicClient,
  wallet: WalletClient,
  relayer: Account,
  cfg: DispatchConfig,
  follower: Address,
  tokenIn: Address,
  tokenOut: Address,
  amountIn: bigint,
  minOut: bigint,
): Promise<Hex> {
  const sig = encodeSignal(tokenIn, tokenOut, amountIn, minOut, cfg.fee); // SHARED codec (D-40) — NEVER reimplement
  let lastErr: unknown;
  for (let attempt = 0; attempt <= DISPATCH_TRANSIENT_RETRIES; attempt++) {
    try {
      const hash = await wallet.writeContract({
        address: cfg.sequaExecutor,
        abi: sequaExecutorAbi,
        functionName: 'executeTrade',
        args: [follower, sig],
        account: relayer,
        chain: wallet.chain,
      });
      await waitForReceipt(pub, hash); // bounded wait (REUSE) — a stuck mirror tx must not wedge the loop
      return hash;
    } catch (err) {
      lastErr = err;
      // A deterministic revert (allowance/slippage/ceiling) will not succeed on retry — throw now so
      // the engine isolates+skips this follower (D-61). Only loop on a momentary infra error.
      if (!isTransientDispatchError(err)) break;
    }
  }
  throw lastErr;
}

/**
 * dispatchToFollower — mirror ONE decoded source signal to ONE active follower (D-50/D-51/D-54).
 *
 *   BUY  (tokenIn == USDC): amountIn = scaleBuyAmount(source.amountIn, capital, SOURCE_BASELINE) — the
 *        pure D-50 proportional scale clamped to the follower's committed capital. A scaled amount of 0
 *        is a no-op skip (`zero-noop`). Then re-quote minOut at the 1% band (D-54) and executeTrade.
 *   SELL (tokenOut == USDC): held = balanceOf(follower, tokenIn); amt = sellAmountOrSkip(held, dec). A
 *        zero/dust balance is a no-op skip (`zero-noop`, D-51). Otherwise sell 100% — re-quote + dispatch.
 *
 * Returns a DispatchResult classification (mirrored | zero-noop). Throws ONLY on a genuine dispatch
 * failure (after the bounded transient retry) so the engine's per-follower try/catch isolates+skips it
 * (D-61). NEVER call this with Promise.all — the relayer key is sequential (Pitfall 4); the engine
 * awaits this in a `for…of`.
 *
 * @param pub      a viem public client (balance reads + the re-quote simulate + the bounded receipt)
 * @param wallet   the relayer wallet client (signs executeTrade)
 * @param relayer  the relayer account (nonceManager-backed — sequences back-to-back mirror txs)
 * @param cfg      the dispatch config subset (executor, quoter, fee, tokens, decimals)
 * @param decoded  the decoded 5-field source signal (tokenIn, tokenOut, amountIn, minAmountOut, fee)
 * @param direction 'BUY' | 'SELL' — classified by the engine from the decoded tuple vs USDC
 * @param follower the follower address being mirrored
 * @param capital  the follower's committed capital (USDC 6-dec raw units) — the BUY scale denominator side
 */
export async function dispatchToFollower(
  pub: PublicClient,
  wallet: WalletClient,
  relayer: Account,
  cfg: DispatchConfig,
  decoded: DecodedSignal,
  direction: 'BUY' | 'SELL',
  follower: Address,
  capital: bigint,
): Promise<DispatchResult> {
  let tokenIn: Address;
  let tokenOut: Address;
  let amountIn: bigint;
  let capped = false;

  if (direction === 'BUY') {
    // BUY: spend USDC for the base token. tokenIn = USDC (the source's tokenIn), tokenOut = base.
    tokenIn = decoded.tokenIn;
    tokenOut = decoded.tokenOut;
    const scaled = scaleBuyAmount(decoded.amountIn, capital, SOURCE_BASELINE); // D-50 (BigInt floor + clamp)
    amountIn = scaled.amountIn;
    capped = scaled.capped;
    if (amountIn === 0n) return { status: 'zero-noop', direction }; // scaled to nothing → no-op skip
  } else {
    // SELL: flat-sell the follower's full holding of the base token for USDC. tokenIn = base, tokenOut = USDC.
    tokenIn = decoded.tokenIn;
    tokenOut = decoded.tokenOut;
    const held = (await pub.readContract({
      address: tokenIn,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [follower],
    })) as bigint;
    const amt = sellAmountOrSkip(held, baseDecimalsFor(tokenIn, cfg)); // D-51 zero/dust no-op
    if (amt === null) return { status: 'zero-noop', direction }; // zero/dust balance → no-op skip (idempotent)
    amountIn = amt;
  }

  // Re-quote the per-follower minOut at the locked 1% band (D-54) — via simulateContract (Pitfall 2),
  // NEVER a view read of QuoterV2. The executor's router floor enforces this minOut on-chain (T-02-17).
  const expectedOut = await quote(pub, cfg.quoterV2, tokenIn, tokenOut, amountIn, cfg.fee);
  const minOut = (expectedOut * (BPS - SLIPPAGE_BPS)) / BPS;

  // Encode (shared codec) + sign executeTrade with the relayer + bounded receipt wait + transient retry.
  const hash = await signExecuteTrade(pub, wallet, relayer, cfg, follower, tokenIn, tokenOut, amountIn, minOut);

  return { status: 'mirrored', direction, amountIn, minOut, capped, hash };
}
