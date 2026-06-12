# Phase 2: Mirror execution - Pattern Map

**Mapped:** 2026-06-12
**Files analyzed:** 13 (5 NEW contracts/scripts, 6 NEW engine modules, 2 MODIFY)
**Analogs found:** 13 / 13 (every new/modified file has a concrete in-repo analog)

> All analogs are in-repo and on-chain-verified. Phase 2 is composition of existing primitives — the planner should treat any urge to write a NEW codec / paginator / quoter-read / config-guard / health-server / deploy-scaffold as a red flag (RESEARCH "Don't Hand-Roll"). Line numbers below are exact as of 2026-06-12.

---

## File Classification

| New/Modified File | Role | Data Flow | Closest Analog | Match Quality |
|-------------------|------|-----------|----------------|---------------|
| `src/SequaExecutor.sol` (NEW) | contract / executor | request-response (relayer-gated fund-pull + swap) | `src/SourceRegistry.sol` + `src/FollowRegistry.sol` (OZ scaffold) + `lib/v3-periphery/.../ISwapRouter.sol` (struct) + `src/interfaces/ITradeExecutor.sol` (surface) | role + flow match (composed from 4) |
| `src/interfaces/ISwapRouter.sol` (NEW or reuse vendored) | interface | n/a | `lib/v3-periphery/contracts/interfaces/ISwapRouter.sol` | exact (vendored — reuse it) |
| `test/SequaExecutor.t.sol` (NEW) | test (Forge) | unit + integration | `test/FollowRegistry.t.sol` | exact (same Test base, prank/expectRevert/expectEmit) |
| `script/DeploySequaExecutor.s.sol` (NEW) | deploy script | batch (forge broadcast) | `script/DeployPhase1.s.sol` + `script/Phase1Deployer.sol` | role match (simpler — one contract, no venue) |
| `script/VerifySequaExecutor.sh` (NEW) | verify script | batch (CLI) | `script/VerifyPhase1.sh` | exact (same forge verify-contract invocation) |
| `addresses.json` write-back (MODIFY at deploy) | config | file-I/O | `agent/scripts/registerIdentity.ts` `persistAgentIdToAddresses` (lines 96-102) | exact (JSON merge-and-rewrite) |
| `agent/src/engine/scaling.ts` (NEW) | utility (PURE) | transform | `agent/src/index.ts` `deriveSwapAmounts` BUY branch (lines 333-337) + bigint discipline in `reconcile-shared.ts` | flow match (BUY-only, pure) |
| `agent/src/engine/cursor.ts` (NEW) | store | file-I/O | `agent/scripts/registerIdentity.ts` `writeFileSync` JSON pattern (lines 96-114) + `clients.ts` `addressesJsonPath`/`loadAddresses` (lines 87-135) | role match (small JSON artifact) |
| `agent/src/engine/followers.ts` (NEW) | service | request-response (read graph) | `agent/scripts/reconcile.ts` `fetchOperatorSwaps` read-loop (lines 283-337) + `FollowRegistry.followersOf`/`followState` surface | role + flow match |
| `agent/src/engine/dispatch.ts` (NEW) | service | request-response (write) | `agent/src/chain/recordSignal.ts` `recordSignalThenSwap` + `waitForReceipt` (lines 56-251) + `index.ts` per-signal isolation (lines 254-296) | role + flow match |
| `agent/src/engine/engineConfig.ts` (NEW) | config | n/a | `agent/src/config.ts` `assertConfig` (lines 82-162) + `clients.ts` `requireOperatorKey` (lines 186-192) | exact (fail-closed guard) |
| `agent/scripts/engine.ts` (NEW) | controller / daemon | event-driven poll loop | `agent/src/index.ts` `main`+`runForever` loop (lines 362-421) + `reconcile.ts` `getLogsChunked` (lines 55-70) | role + flow match |
| `agent/scripts/reconcile.ts` (MODIFY in place) | test / verifier | batch (CLI gate) | `agent/scripts/reconcile.ts` itself (`classify` lines 137-201, `fetchOperatorSwaps` lines 283-337) | extend in place |
| `agent/test/reconcile.test.ts` (MODIFY) | test (vitest) | unit | `agent/test/reconcile.test.ts` itself (lines 41-95 fixture pattern) | extend in place |
| `agent/src/chain/clients.ts` (MODIFY — add relayer helpers) | utility | n/a | `clients.ts` `makeOperatorWalletClient`/`operatorAccount`/`requireOperatorKey` (lines 173-192) | exact (mirror the operator triple) |
| `agent/src/chain/abis.ts` (MODIFY — add `sequaExecutorAbi` + `followRegistryAbi`) | config | n/a | `abis.ts` existing `as const` ABIs (lines 16-310) | exact (same trimmed-ABI style) |

---

## Pattern Assignments

### `src/SequaExecutor.sol` (contract, request-response)

This is the genuinely-new contract. It is **composed** from 4 analogs — no single file matches. Copy each piece from its source.

**Analog A — OZ scaffold (imports + `Ownable(msg.sender)` ctor + custom errors + events + `nonReentrant`):** `src/SourceRegistry.sol` and `src/FollowRegistry.sol`

Import block + contract header to mirror (`SourceRegistry.sol` lines 1-18, extended with `Pausable`+`SafeERC20` per RESEARCH Standard Stack):
```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;                                 // <-- MUST stay ^0.8.20 → auto-detect compiles 0.8.28 (verify with --compiler-version 0.8.28)

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";              // NEW vs registries (kill switch, D-58)
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol"; // forceApprove/safeTransferFrom
import {ITradeExecutor} from "./interfaces/ITradeExecutor.sol";

contract SequaExecutor is ITradeExecutor, Ownable, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;
    constructor(address router_) Ownable(msg.sender) { router = router_; }       // <-- OZ v5 explicit-owner ctor, copied from registries
```

Custom-error + event declaration style to copy verbatim (`SourceRegistry.sol` lines 34-52 — `event X(... indexed ...)` then `error X(...)` blocks above the constructor):
```solidity
// from SourceRegistry.sol — same placement (events then errors, before ctor):
event SourceRegistered(uint256 indexed agentId, address indexed owner, string strategyMeta);
error NotSourceOwner(uint256 agentId, address caller);
```
→ SequaExecutor mirror: `event TradeMirrored(address indexed follower, address indexed tokenIn, address indexed tokenOut, uint256 amountIn, uint256 amountOut);`, `event RelayerSet(address indexed relayer, bool allowed);`, `error NotRelayer(address caller);`, `error AmountExceedsCeiling(address token, uint256 amountIn, uint256 ceiling);` (RESEARCH Pattern 1, lines 243-247).

Owner-gated mutator style to copy (`SourceRegistry.registerSource` lines 58-68 — the `revert CustomError()` + `emit Event(...)` shape) for `setRelayer` / `setPerTokenCeiling` / `setMaxSlippageBps`.

`nonReentrant` placement (`FollowRegistry.mirror` line 59 — `external nonReentrant`) → `executeTrade(...) external override nonReentrant whenNotPaused onlyRelayer`.

**Analog B — interface surface:** `src/interfaces/ITradeExecutor.sol` (lines 8-16, read in full)
```solidity
interface ITradeExecutor {
    function executeTrade(address follower, bytes calldata signal) external;  // signal = D-07 5-field abi.encode
    function kill() external;
}
```
SequaExecutor MUST mark both `override`. `kill()` body = OZ `_pause()` (RESEARCH 266-267); add an owner-only `unkill()` → `_unpause()` (D-58 owner trips AND clears). The signal decode inside `executeTrade` is `abi.decode(signal, (address, address, uint256, uint256, uint24))` — the SAME 5-field tuple `reconcile-shared.ts SIGNAL_TUPLE_PARAMS` encodes (lines 23-29). NEVER the 8-field router struct.

**Analog C — the router struct (the load-bearing non-custodial swap):** `lib/v3-periphery/contracts/interfaces/ISwapRouter.sol` (lines 10-24, read in full) — 8 fields WITH `deadline`:
```solidity
struct ExactInputSingleParams {
    address tokenIn; address tokenOut; uint24 fee; address recipient;
    uint256 deadline;        // <-- PRESENT (original SwapRouter, selector 0x414bf389 — NOT SwapRouter02)
    uint256 amountIn; uint256 amountOutMinimum; uint160 sqrtPriceLimitX96;
}
function exactInputSingle(ExactInputSingleParams calldata params) external payable returns (uint256 amountOut);
```
The call body to build (RESEARCH 287-306) — `recipient: follower` is the non-custodial invariant; `deadline: block.timestamp`:
```solidity
IERC20(tokenIn).safeTransferFrom(follower, address(this), amountIn);   // pull (needs follower approve(executor,cap), D-63)
IERC20(tokenIn).forceApprove(router, amountIn);                        // transient, approve-race-safe (OZ v5: NOT safeApprove)
ISwapRouter.ExactInputSingleParams memory p = ISwapRouter.ExactInputSingleParams({
    tokenIn: tokenIn, tokenOut: tokenOut, fee: fee,
    recipient: follower,            // <<< output settles in follower wallet (REQ-03 invariant)
    deadline: block.timestamp,      // <<< REQUIRED (Pitfall 1)
    amountIn: amountIn, amountOutMinimum: minAmountOut, sqrtPriceLimitX96: 0
});
uint256 amountOut = ISwapRouter(router).exactInputSingle(p);
```
The off-chain mirror of this exact struct is `agent/src/chain/recordSignal.ts` lines 212-222 (`exactInputSingle` args with `recipient`, `deadline`, `amountOutMinimum`) and the typed ABI is `abis.ts swapRouterAbi` lines 132-155 — reference both so the Solidity struct and the engine's `executeTrade` calldata agree.

**Critical:** pin `router` as `immutable` set in the constructor from the **UniV3-fork** address `addresses.json venue.swapRouter = 0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0` (`SequaConstants.UNIV3_SWAP_ROUTER_SEPOLIA` line 27). NEVER `FUSIONX_*_SEPOLIA` (DEAD, codesize 0 — `SequaConstants.sol` lines 12-19, D-43).

---

### `test/SequaExecutor.t.sol` (test, Forge unit + integration)

**Analog:** `test/FollowRegistry.t.sol` (read in full)

**Imports + setUp + labeled actors** (lines 1-30):
```solidity
import {Test} from "forge-std/Test.sol";
import {FollowRegistry} from "../src/FollowRegistry.sol";
contract FollowRegistryTest is Test {
    address internal alice = address(0xA11CE);
    address internal executor = address(0xEEEEEEEE);
    // events RE-DECLARED at test-contract level for vm.expectEmit topic-matching (lines 21-22):
    event Mirrored(uint256 indexed sourceId, address indexed follower, uint256 capital, address executor);
    function setUp() public { registry = new FollowRegistry(); vm.label(alice, "alice"); }
}
```
→ SequaExecutor test needs labeled `owner`/`relayer`/`follower`, deploys `MockERC20` tokens + a mock router (or forks Sepolia), re-declares `TradeMirrored`/`RelayerSet` for `expectEmit`.

**The three cheatcode patterns to copy** (FollowRegistry.t.sol):
- `vm.prank(alice)` before a state-change (line 36) → `vm.prank(relayer)` / `vm.prank(owner)`.
- `vm.expectRevert(FollowRegistry.ZeroCapital.selector)` (line 53) and the **arg-bearing** form `vm.expectRevert(abi.encodeWithSelector(FollowRegistry.AlreadyFollowing.selector, SOURCE_A, alice))` (line 68) → the MANDATORY `vm.expectRevert(abi.encodeWithSelector(SequaExecutor.NotRelayer.selector, address(this)))`.
- `vm.expectEmit(true, true, false, true, address(registry))` then `emit Mirrored(...)` then the call (lines 33-36).

**The mandatory test bodies** are spelled out in RESEARCH lines 572-590 (`test_executeTrade_revertsForNonRelayer` D-52, `test_executeTrade_succeedsForRelayer` with executor-balances-~0 non-custodial assertion, `test_executeTrade_revertsWhenPaused` D-58). Test→Req map: RESEARCH lines 681-685 (also `test_executeTrade_revertsAboveCeiling` D-59, `test_executeTrade_respectsMinOut`). MockERC20 to mint/approve is `src/mocks/MockERC20.sol` (ctor `(name,symbol,decimals)`, `.mint(addr, amount)` — see `Phase1Deployer.sol` lines 116-122).

---

### `script/DeploySequaExecutor.s.sol` (deploy script, batch)

**Analog:** `script/DeployPhase1.s.sol` (read in full) + `script/Phase1Deployer.sol`

`run()` shape to copy (`DeployPhase1.s.sol` lines 18-39 — env key → `vm.addr` → `vm.startBroadcast(key)` → deploy → `vm.stopBroadcast()` → `console2.log`):
```solidity
function run() external {
    uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
    vm.startBroadcast(deployerKey);
    SequaExecutor executor = new SequaExecutor(ROUTER);   // router pinned from SequaConstants.UNIV3_SWAP_ROUTER_SEPOLIA
    executor.setRelayer(RELAYER_EOA, true);               // D-52 allowlist the relayer at deploy
    executor.setPerTokenCeiling(USDC, ...);               // D-59 owner ceilings (demo-small)
    executor.setMaxSlippageBps(100);                      // D-54 (~1% per A6)
    vm.stopBroadcast();
    console2.log("SequaExecutor:", address(executor));    // <-- write-back source (copy into addresses.json)
}
```
Named-constants discipline (NO inline magic numbers) per `Phase1Deployer.sol` lines 25-57 — declare ceilings/slippage/router as `internal constant` with a `D-xx` comment. Run command + "simulate first WITHOUT --broadcast" note: copy `DeployPhase1.s.sol` doc-comment lines 12-16.

**Write-back is console-log → manual/script JSON merge**, NOT `vm.writeJson` (the repo logs addresses and merges via the TS `writeFileSync` pattern below; deploy scripts only `console2.log`).

---

### `addresses.json` + `deployments/sepolia.json` write-back (config, file-I/O)

**Analog:** `agent/scripts/registerIdentity.ts` `persistAgentIdToAddresses` (lines 96-102, read in full)
```typescript
function persistAgentIdToAddresses(agentId: bigint): void {
  const path = addressesJsonPath();
  const json = JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
  json.agentId = agentId.toString();                                  // <-- merge ONE field, keep the rest
  writeFileSync(path, JSON.stringify(json, null, 2) + '\n', 'utf8');  // 2-space indent + trailing newline
}
```
→ A `persistSequaExecutor(addr, relayer)` helper merges `sequaExecutor` + `relayer` into `addresses.json` the same way. The `addresses.json` shape to extend is read in full (top-level `sourceRegistry`, `venue{}`, `tokens{}`, `pools{}`, `agentId`, `sourceRegistryDeployBlock: 39799266`). Add a `deployments/sepolia.json` `contracts.sequaExecutor` entry mirroring the `followRegistry` block (sepolia.json lines 15-21: `address`/`deployTx`/`explorerUrl`/`verificationUrl`/`verified`). The engine reads `sequaExecutor`/`relayer` via the **same** `loadAddresses()` (`clients.ts` lines 94-135) extended with the two optional fields (mirror the `sourceRegistry?`/`agentId?` optional-field handling, lines 124-133).

---

### `agent/src/engine/scaling.ts` (utility, transform — PURE, vitest)

**Analog:** `agent/src/index.ts` `deriveSwapAmounts` BUY branch (lines 333-337) + bigint discipline in `reconcile-shared.ts`

BUY sizing today (index.ts 333-337) uses `parseUnits` + a `SLIPPAGE_BPS`/`BPS` bigint band; Phase-2 scaling adds the proportional ratio. The exact pure function is RESEARCH lines 327-342:
```typescript
export function scaleBuyAmount(sourceAmountIn: bigint, followerCapital: bigint, sourceBaseline: bigint)
  : { amountIn: bigint; capped: boolean } {
  let amountIn = (sourceAmountIn * followerCapital) / sourceBaseline;  // BigInt division = floor (D-50 round-down)
  let capped = false;
  if (amountIn > followerCapital) { amountIn = followerCapital; capped = true; }  // clamp to committed capital
  return { amountIn, capped };
}
```
`sourceBaseline` is the pinned constant `10_000_000000` (USDC 6-dec, D-11; corroborated by `Phase1Deployer.OPERATOR_USDC_START = 10_000e6` line 36) — declare it in `engineConfig.ts` as a LOCKED constant exactly like `config.ts` declares `BUY_FRACTION`/`COOLDOWN_MS` (config.ts lines 26-64). SELL has NO scaling (D-51 reads `balanceOf`); see dispatch.ts.

---

### `agent/src/engine/cursor.ts` (store, file-I/O — vitest)

**Analog:** `registerIdentity.ts` `writeFileSync` JSON pattern (lines 96-114) + `clients.ts addressesJsonPath` (lines 87-91)

Locate the artifact relative to the module exactly like `addressesJsonPath` (lines 87-91, `dirname(fileURLToPath(import.meta.url))` + `resolve(...)`). Read/write a `{ lastProcessedBlock: string }` JSON with `JSON.stringify(json, null, 2) + '\n'`. **Atomicity (RESEARCH Open Q4 lines 637-640):** write-temp-then-rename so a crash never half-writes. Initialize to `addresses.json sourceRegistryDeployBlock` (`39799266`) — read it via `loadAddresses().sourceRegistryDeployBlock` (clients.ts lines 74-81, 127-130). Advance the cursor only after every active follower of a signal is attempted (D-56/D-61; RESEARCH Pattern 4 lines 389-407 shows the per-signal `writeCursor(log.blockNumber + 1n)` granularity).

---

### `agent/src/engine/followers.ts` (service, request-response read)

**Analog:** `reconcile.ts fetchOperatorSwaps` read-loop (lines 283-337) for the chunked-read shape + `FollowRegistry.followersOf`/`followState` surface (FollowRegistry.sol lines 122-143)

The contract surface to read (FollowRegistry.sol):
```solidity
function followersOf(uint256 sourceId) external view returns (address[] memory);          // line 122
function followState(uint256 sourceId, address follower) external view
    returns (uint256 capital, address executor, uint64 mirroredAt, bool active);          // line 136
```
The viem read-loop to copy (RESEARCH Pattern 5 lines 416-432) — `readContract({ functionName: 'followersOf' })` then per-follower `followState`, filter `active && getAddress(executor) === sequaExecutor && mirroredAt <= signalTimestamp`. The cached-read + `Promise.all` style is in `fetchOperatorSwaps` lines 296-299; the per-follower `for…of` accumulation is lines 308-335.

**Pitfall 5 (RESEARCH 490-494, FollowRegistry.sol line 74 `mirroredAt: uint64(block.timestamp)`):** `mirroredAt` is a TIMESTAMP — gate against `SignalRecorded.timestamp` (abis.ts SignalRecorded event has `timestamp uint64` non-indexed, lines 91-98), NOT `log.blockNumber`. Add a `followRegistryAbi` to `abis.ts` (mirror the trimmed `as const` style of `sourceRegistryAbi` lines 16-125; include `followersOf`, `followState`, and `Mirrored`/`Unmirrored` events from FollowRegistry.sol lines 42-43).

---

### `agent/src/engine/dispatch.ts` (service, request-response write)

**Analog:** `recordSignal.ts recordSignalThenSwap` + `waitForReceipt` (lines 56-251) for the write+receipt+isolate shape; `index.ts deriveSwapAmounts` SELL branch (lines 342-358) for the balance-read no-op

`waitForReceipt` (recordSignal.ts lines 56-76) is the bounded-timeout+retry helper to REUSE (do not hand-roll — RESEARCH "Don't Hand-Roll" / Pitfall 5):
```typescript
async function waitForReceipt(pub, hash, timeout = RECEIPT_TIMEOUT_MS, retries = RECEIPT_RETRIES) {
  let lastErr; for (let a = 0; a <= retries; a++) { try { return await pub.waitForTransactionReceipt({ hash, timeout }); } catch (e) { lastErr = e; } }
  throw lastErr;
}
```
`writeContract` call shape (recordSignal.ts lines 208-226) — copy the `{ address, abi, functionName, args:[...], account, chain: wallet.chain }` form for `executeTrade(follower, encodedSignal)`. **SELL no-op** copy `index.ts` lines 342-354: one `balanceOf` read, `dustFloor = 10n ** BigInt(baseDec)`, `if (held <= 0n || held < dustFloor) return null` (graceful skip, D-51). **Per-quote re-quote** reuses `quote.ts quote()` (lines 49-75) then `minOut = (expectedOut * (BPS - 100n)) / BPS` exactly as `deriveSwapAmounts` lines 336/357 (D-54). Encode the executor signal via `encodeSignal(...)` from `reconcile-shared.ts` (lines 45-53) — NEVER reimplement.

**Per-follower isolation** copy `index.ts runTick` per-signal try/catch (lines 266-295) — `try { dispatch } catch (err) { console.warn({ event: 'follower_dispatch_skipped', ... }); continue; }` (D-61). **Sequential, never `Promise.all`** (RESEARCH Pattern 3 lines 363-372, Pitfall 4) — `for (const follower of activeFollowers) { await dispatchToFollower(...) }`.

---

### `agent/src/engine/engineConfig.ts` (config, fail-closed guard)

**Analog:** `agent/src/config.ts assertConfig` (lines 82-162, read in full) + `clients.ts requireOperatorKey` (lines 186-192)

Copy the `requireNonZeroAddress` helper (config.ts lines 82-95 — `isAddress` → `getAddress` → reject `zeroAddress`, "fail-closed W3" message) and the `assertConfig` shape (lines 108-162 — validate every required value, THROW on missing/zero, return a resolved typed `EngineConfig`). The relayer-key reader mirrors `requireOperatorKey` (clients.ts 186-192) EXACTLY but reads `RELAYER_PRIVATE_KEY` (D-53, separate from `OPERATOR_PRIVATE_KEY`):
```typescript
export function requireRelayerKey(): `0x${string}` {
  const raw = process.env.RELAYER_PRIVATE_KEY;
  if (!raw) throw new Error('RELAYER_PRIVATE_KEY not set (gitignored .env, D-53).');
  return (raw.startsWith('0x') ? raw : `0x${raw}`) as `0x${string}`;
}
```
LOCKED constants (`SOURCE_BASELINE = 10_000_000000n`, `SLIPPAGE_BPS = 100n`, poll interval ~5_000–10_000 ms per D-67, `BLOCK_CHUNK` reusing `DEFAULT_RECONCILE_BLOCK_CHUNK = 9000n`) declared with `D-xx` comments exactly like config.ts lines 29-64. `import 'dotenv/config'` once here (config.ts line 16 precedent).

---

### `agent/scripts/engine.ts` (controller / daemon, event-driven poll loop)

**Analog:** `agent/src/index.ts main` + `runForever` (lines 362-421) for the daemon shell; `reconcile.ts getLogsChunked` (lines 55-70) for the ingest

Boot order to copy (index.ts 362-416): `assertEngineConfig()` FIRST (fail-closed) → build public + relayer wallet clients → `startHealthServer(health, port)` → `for (;;) { try { await pollOnce(...) } catch { log } ; await sleep(POLL_MS) }`. The relayer wallet is built like `makeOperatorWalletClient` (clients.ts 173-179) but with `privateKeyToAccount(key, { nonceManager })` (RESEARCH Pattern 3 lines 356-360 — `import { nonceManager } from 'viem/accounts'`).

The ingest loop (RESEARCH Pattern 4 lines 384-405) reuses `getLogsChunked` + `decodeSignal` + the `SignalRecorded` event item from `getAbiItem({ abi: sourceRegistryAbi, name: 'SignalRecorded' })` (reconcile.ts lines 28, 386-387). Run-as-entry guard `if (isEntry(import.meta.url))` (index.ts 424-428 / reconcile.ts 395-399). Add `"engine": "tsx scripts/engine.ts"` to `agent/package.json scripts` (mirror `"agent"`/`"reconcile"` lines, package.json scripts block).

---

### `agent/scripts/reconcile.ts` (test/verifier, MODIFY in place — D-60/D-65)

**Analog:** itself (extend, don't rewrite). The `classify` pure core (lines 137-201) and `fetchOperatorSwaps` (lines 283-337) already filter pool `Swap` logs by `args: { recipient }` (line 305). The Phase-2 extension calls `fetchOperatorSwaps` once per **follower** address (`recipient == follower`) to recover follower mirror swaps (RESEARCH lines 561-569), then matches each against the source `SignalRecorded` set using `matchKey` over the **scaled** amount — import the SAME `scaleBuyAmount` the engine uses (RESEARCH Open Q3 lines 632-635, "same code not reimplemented"). Extend `SignalClass` (line 96) with `'capped' | 'zero-noop' | 'skip'` buckets; keep `--assert` exiting non-zero ONLY on a true `orphan` (lines 384-391, the D-65 gate). The `--assert` exit-code + JSON-report + `console.table` shape (lines 374-391) is the contract Phase 4 reads.

---

### `agent/test/reconcile.test.ts` (test, MODIFY — vitest)

**Analog:** itself (lines 41-95, read). Copy the fixture-builder helpers `sig(...)`/`swap(...)` (lines 34-39) and the `describe`/`it`/`expect(report.matched).toBe(n)` style (lines 41-95). Add cases for the new buckets: a `capped` BUY (follower swap `amountIn === scaleBuyAmount(...).amountIn` with `capped: true`), a `zero-noop` SELL (no follower swap, zero balance → classified, not orphan), a forward-only-excluded signal (`mirroredAt > signalTimestamp`). The pure-classifier-takes-fixture-arrays discipline (no network, header lines 1-12) is the rule to preserve.

---

## Shared Patterns

### Fail-closed boot guard (W3)
**Source:** `agent/src/config.ts` `assertConfig` + `requireNonZeroAddress` (lines 82-162)
**Apply to:** `engineConfig.ts` (new), and the top of `engine.ts` / the extended `reconcile.ts` (reconcile.ts already calls `assertConfig()` at line 347).
Mirror the exact "validate every required on-chain value, THROW with a `fail-closed, W3` message on any missing/zero, return a typed resolved config" contract. Add `RELAYER_PRIVATE_KEY` + `sequaExecutor` (non-zero address) to the checks.

### Runtime address loading (W2 — no hard-coded addresses)
**Source:** `agent/src/chain/clients.ts` `loadAddresses` / `addressesJsonPath` / `requireSourceRegistry` (lines 87-150)
**Apply to:** every engine module that needs `sequaExecutor`, `followRegistry`, `relayer`, venue, tokens.
Extend `RuntimeAddresses` (lines 67-84) with optional `sequaExecutor?: Address` + `relayer?: Address`, parse+checksum them in `loadAddresses` (mirror the `sourceRegistry?` block lines 124-126), and add `requireSequaExecutor(addrs)` mirroring `requireSourceRegistry` (lines 142-150). The grep gate (no `0x…40-hex` literal in chain modules — clients.ts header) applies to the engine too.

### Relayer wallet client + dedicated key (D-53)
**Source:** `agent/src/chain/clients.ts` `makeOperatorWalletClient` / `operatorAccount` / `requireOperatorKey` (lines 173-192)
**Apply to:** `clients.ts` (add `makeRelayerWalletClient` / `relayerAccount` / `requireRelayerKey`) consumed by `dispatch.ts` + `engine.ts`.
Copy the triple verbatim, swap `OPERATOR_PRIVATE_KEY`→`RELAYER_PRIVATE_KEY`, and add `{ nonceManager }` to `privateKeyToAccount` for the relayer (RESEARCH Pattern 3). One-process-per-key: the engine is the SOLE process on the relayer key.

### Bounded receipt-wait (Pitfall 5)
**Source:** `agent/src/chain/recordSignal.ts` `waitForReceipt` + `RECEIPT_TIMEOUT_MS`/`RECEIPT_RETRIES` (lines 39-76)
**Apply to:** `dispatch.ts` — every `executeTrade` write must `waitForReceipt`, never a bare `waitForTransactionReceipt`, so a stuck tx can't wedge the dispatch loop.

### Chunked getLogs (RPC range cap)
**Source:** `agent/scripts/reconcile.ts` `getLogsChunked` + `DEFAULT_RECONCILE_BLOCK_CHUNK = 9000n` (lines 39-70) — already `export`ed.
**Apply to:** `engine.ts` ingest. IMPORT it from reconcile.ts; do not write a second paginator.

### Shared D-07 codec (D-40/D-56/D-60)
**Source:** `agent/src/chain/reconcile-shared.ts` `encodeSignal` / `decodeSignal` / `matchKey` (lines 45-79)
**Apply to:** `engine.ts` (decode incoming `SignalRecorded`), `dispatch.ts` (encode `executeTrade` signal), extended `reconcile.ts` (match). ONE codec; reimplementing it is the flagged anti-pattern.

### QuoterV2 re-quote via simulateContract (Pitfall 2)
**Source:** `agent/src/chain/quote.ts` `quote()` (lines 49-75)
**Apply to:** `dispatch.ts` per-follower `minAmountOut` (D-54). REUSE `quote()`; a `readContract` of QuoterV2 reverts (it is NON-VIEW).

### /healthz server
**Source:** `agent/src/health.ts` `startHealthServer` + `HealthStatus` + `toHealthResponse` (lines 14-86, read in full)
**Apply to:** `engine.ts`. Reuse `startHealthServer`; define a new status/response shape `{ lastSignalProcessedBlock, lastDispatchAt, activeFollowers, paused }` (D-66) by mirroring `createHealthStatus`/`toHealthResponse` (lines 31-59) — the listen-error-degrades-not-crashes behavior (lines 79-81) is the rule to keep.

### Foundry verify (Pitfall 7)
**Source:** `script/VerifyPhase1.sh` (read in full — the `forge verify-contract … --chain 5003 --verifier etherscan --verifier-url "$VERIFIER_URL" --compiler-version "0.8.28" --constructor-args "$(cast abi-encode …)" --watch` invocation, lines 36-39)
**Apply to:** `VerifySequaExecutor.sh`. `VERIFIER_URL="https://api.etherscan.io/v2/api?chainid=5003"` (line 15); `--compiler-version 0.8.28` (src/ auto-detect); constructor args = `cast abi-encode 'constructor(address)' "$ROUTER"`. Read `MANTLESCAN_API_KEY` from env (lines 9-12) and the deployed address from `deployments/sepolia.json` via the `j()` jq helper (lines 17-26).

---

## No Analog Found

None. Every new/modified file has a concrete in-repo analog (or is an in-place extension of an existing file). The only NEW *logic* with no direct copy-source is the executor's `executeTrade` token-pull body, the pure `scaleBuyAmount`, and the per-follower dispatch loop — and each of those has its exact target code spelled out in RESEARCH (Patterns 1-5, Code Examples lines 521-590) plus a structural analog (recordSignal.ts / index.ts) above. The planner should pull the executor body from RESEARCH Pattern 1 (lines 222-308) and the test bodies from RESEARCH lines 572-590 directly.

---

## Metadata

**Analog search scope:** `src/`, `src/interfaces/`, `src/config/`, `src/mocks/`, `script/`, `test/`, `agent/src/`, `agent/src/chain/`, `agent/scripts/`, `agent/test/`, `lib/v3-periphery/contracts/interfaces/`, `addresses.json`, `deployments/sepolia.json`, `foundry.toml`.
**Files scanned (read in full or targeted):** 17 — `ITradeExecutor.sol`, `FollowRegistry.sol`, `SourceRegistry.sol` (head), `SequaConstants.sol`, `FollowRegistry.t.sol`, `DeployPhase1.s.sol`, `Phase1Deployer.sol`, `VerifyPhase1.sh`, `reconcile.ts`, `reconcile-shared.ts`, `clients.ts`, `config.ts`, `health.ts`, `quote.ts`, `recordSignal.ts`, `index.ts`, `abis.ts`, `registerIdentity.ts` (write-back slice), `reconcile.test.ts` (head), `ISwapRouter.sol`, `addresses.json`, `deployments/sepolia.json`.
**Pattern extraction date:** 2026-06-12
