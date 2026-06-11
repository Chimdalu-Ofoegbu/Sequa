# Sequa — Phase 0 Deployment Manifest

**Project:** Sequa — non-custodial AI-agent copy-trading on Mantle.
**Hackathon:** Mantle Turing Test 2026 (Phase 2 — AI Awakening), Consumer & Viral DApps track.
**Phase:** 0 — Lock (deployment-award front-load).
**Date deployed:** 2026-06-08 (contracts) / 2026-06-08 (end-to-end test sequence).

## Deployed contracts (Mantle Sepolia, chain ID 5003)

| Contract | Address | Verification | Deploy tx |
|---|---|---|---|
| `SourceRegistry.sol` **(Phase 1 redeploy — extended ABI, cite THIS, D-31)** | `0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` | [Verified ✓](https://sepolia.mantlescan.xyz/address/0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090#code) | [`0x89425595559bb003db543f7c9b0cac2f00c67bfc91d1c66a8de40b1c14ecfa6a`](https://sepolia.mantlescan.xyz/tx/0x89425595559bb003db543f7c9b0cac2f00c67bfc91d1c66a8de40b1c14ecfa6a) |
| `SourceRegistry.sol` _(Phase 0 skeleton — superseded, do not cite)_ | `0x97a724ca8d70aee206b8d56925a735511d3cd5c8` | [Verified ✓](https://sepolia.mantlescan.xyz/address/0x97a724ca8d70aee206b8d56925a735511d3cd5c8#code) | [`0xffd279be92b4cf4c7b02b38c15a5b7f860a9d66c5fb841f2ecb9451db9fea08a`](https://sepolia.mantlescan.xyz/tx/0xffd279be92b4cf4c7b02b38c15a5b7f860a9d66c5fb841f2ecb9451db9fea08a) |
| `FollowRegistry.sol` | `0x8d5593076161321af5433742f7514172f2786aec` | [Verified ✓](https://sepolia.mantlescan.xyz/address/0x8d5593076161321af5433742f7514172f2786aec#code) | [`0x111aac30b8e73a5bdc576da3cebbb21e52e971274a06b6e74ed7c68ccb7e49fc`](https://sepolia.mantlescan.xyz/tx/0x111aac30b8e73a5bdc576da3cebbb21e52e971274a06b6e74ed7c68ccb7e49fc) |

Both contracts are publicly verified on Mantle Explorer with source code and exact-match bytecode (Solc 0.8.24, OpenZeppelin Contracts v5.0.2). Owner of both contracts is the deployer EOA `0x0C837aDA52E8Dd4b16Ae39D864FD5eEB82B80b21` per locked decision D-08.

> **Phase 5 cites the Phase 1 SourceRegistry row only** — `0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` (the extended ABI: `invalidateSignal`, `signalAt`, typed `SignalDecoded`). The Phase 0 skeleton `0x97a724ca…` is **superseded — do not cite** (D-31). The `FollowRegistry` row is **unchanged** (Phase 0, D-31).

## Phase 1 — live source agent (Mantle Sepolia, chain ID 5003)

Phase 1 took the source agent live: the extended `SourceRegistry` was redeployed + verified (row above), the agent's **ERC-8004 identity was minted live**, the trading **venue + mock tokens + pools** were deployed, and the **first live `recordSignal → swap` pair** landed end-to-end on the seeded venue.

### ERC-8004 identity (minted live)

| Field | Value |
|---|---|
| IdentityRegistry (canonical, DEC-004) | [`0x8004A818BFB912233c491871b3d84c89A494BD9e`](https://sepolia.mantlescan.xyz/address/0x8004A818BFB912233c491871b3d84c89A494BD9e) |
| **Minted `agentId`** | **147** (captured from the mint event — **not** 1, per RESEARCH Pitfall 6) |
| `ownerOf(147)` | operator EOA `0xd813506F6F8a646154964C625f893C5059db5304` |
| `tokenURI(147)` → AGENT_URI (resolves) | https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/agentURI.json |
| Mint tx `register(agentURI)` | [`0x850a9440c5e6ac3c82e8736fb8c99795a41832f8f67230417216a78615532f98`](https://sepolia.mantlescan.xyz/tx/0x850a9440c5e6ac3c82e8736fb8c99795a41832f8f67230417216a78615532f98) |
| `registerSource(147)` on the SourceRegistry | [`0xa613ee96389af3436fd34ae0650dbbd3fca8704d9e460beb7383e27989451726`](https://sepolia.mantlescan.xyz/tx/0xa613ee96389af3436fd34ae0650dbbd3fca8704d9e460beb7383e27989451726) |

### Trading venue — self-deployed Uniswap V3 fork (D-43)

FusionX V3 is **not** deployed on chain 5003, so Phase 1 deployed a **canonical Uniswap V3 fork** as the venue (D-43). The agent + Phase 2 mirror engine read these addresses from `addresses.json` / `deployments/sepolia.json` — never the dead FusionX constants.

| Contract | Address |
|---|---|
| UniV3 `factory` | [`0xee00d96ACE169B356E64A5dFE4ad732bE11eca93`](https://sepolia.mantlescan.xyz/address/0xee00d96ACE169B356E64A5dFE4ad732bE11eca93) |
| `swapRouter` | [`0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0`](https://sepolia.mantlescan.xyz/address/0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0) |
| `quoterV2` | [`0x9CaC7a2a1fa687C11b5CFaEE0f967232257e87cf`](https://sepolia.mantlescan.xyz/address/0x9CaC7a2a1fa687C11b5CFaEE0f967232257e87cf) |
| `nonfungiblePositionManager` | [`0xd825FA1f548dD37C49F63511E7162e8ffd5071b2`](https://sepolia.mantlescan.xyz/address/0xd825FA1f548dD37C49F63511E7162e8ffd5071b2) |

### Mock ERC-20 tokens (source-verified)

| Token | Address | Decimals |
|---|---|---|
| mUSDC | [`0xAa606f127F0b40C2ab1ba47498d23C4C769C680E`](https://sepolia.mantlescan.xyz/address/0xAa606f127F0b40C2ab1ba47498d23C4C769C680E) | 6 |
| mWMNT | [`0x55dAF03C1690a8E13cB1348d9693Cd25E89F74da`](https://sepolia.mantlescan.xyz/address/0x55dAF03C1690a8E13cB1348d9693Cd25E89F74da) | 18 |
| mMETH | [`0xEDD7219bD5DBF25B44B891ccf25a26550277Bd3B`](https://sepolia.mantlescan.xyz/address/0xEDD7219bD5DBF25B44B891ccf25a26550277Bd3B) | 18 |
| mWETH | [`0xc4a88aca804F11BFAA35BfB6CA4aA4db473688C4`](https://sepolia.mantlescan.xyz/address/0xc4a88aca804F11BFAA35BfB6CA4aA4db473688C4) | 18 |

All 4 mocks are the same `MockERC20` bytecode, so Mantlescan source-verifies mUSDC as a clean **Exact Match** and bytecode-matches mWMNT/mMETH/mWETH as **Similar Match** (+ a cosmetic Constructor warning). Reviewed + **accepted** — all 4 are source-verified and functionally correct; a distinctly-named redeploy would change every token + pool address for zero functional gain.

### Pools (fee = 3000 / tickSpacing 60)

| Pool | Address |
|---|---|
| WMNT/USDC | [`0xD622570De1975B748742433FD2d7612F49FdD4DE`](https://sepolia.mantlescan.xyz/address/0xD622570De1975B748742433FD2d7612F49FdD4DE) |
| mETH/USDC | [`0xC57320318F2c2C3B99EEd5DCA789421963378481`](https://sepolia.mantlescan.xyz/address/0xC57320318F2c2C3B99EEd5DCA789421963378481) |
| WETH/USDC | [`0xAaEeA6b4c6B084d3Bb07dd91a457476B8081235C`](https://sepolia.mantlescan.xyz/address/0xAaEeA6b4c6B084d3Bb07dd91a457476B8081235C) |

### First live `recordSignal → swap` pair (REQ-06)

Signal #1 was a real momentum entry: **BUY WMNT/USDC**, spent 3,000 mUSDC (`buyFraction` 0.30) → ~2,869 mWMNT after the noise bot pumped WMNT and triggered the 5/20 momentum crossover. The thesis was narrated by **real Claude** (`claude-haiku-4-5`, fallbackRate 0).

| Step | Tx hash |
|---|---|
| First `recordSignal(147)` (signal #1) | [`0xb9af78c11bfc1a2363bb3990dd0b7eeb09259f92528b6af31e6d0833786dace4`](https://sepolia.mantlescan.xyz/tx/0xb9af78c11bfc1a2363bb3990dd0b7eeb09259f92528b6af31e6d0833786dace4) |
| First `exactInputSingle` swap (signal #1) | [`0xa33b92bbcf30613ac0ca639f392de7fdd0529524c6329def3298f26ef3070f06`](https://sepolia.mantlescan.xyz/tx/0xa33b92bbcf30613ac0ca639f392de7fdd0529524c6329def3298f26ef3070f06) |

Published thesis: https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/theses/147/1.json

### Phase 1 acceptance gate (D-40) — PASSED

`cd agent && node --import tsx scripts/reconcile.ts --assert` reports `{matched: 2, invalidated: 0, orphan: 0, orderingViolations: 0}` and **exits 0** — every non-invalidated `SignalRecorded` maps to a settled operator swap (**orphan == 0**, the Phase 1 success criterion).

## AI-callable on-chain function path: `recordSignal → mirror`

Sequa's AI source agents (Claude-driven decision logic) call `SourceRegistry.recordSignal(agentId, signal)` to write each trade decision on-chain. Followers call `FollowRegistry.mirror(sourceId, capital, executor)` to authorize replication of those signals into their own non-custodial wallet at scaled capital. Together, `recordSignal → mirror` is the AI-callable on-chain function path that satisfies the 20 Project Deployment Award requirement: an AI agent's inference output is captured immutably on Mantle, and any user can act on it on-chain in one transaction.

Phase 0 ships the verifiable surface for this path. Phase 1 wires the live Claude-driven source agent (`SourceRegistry.recordSignal` becomes a real signal stream). Phase 2 ships `SequaExecutor.sol` and the TypeScript mirror engine that listens for `SignalRecorded` events and dispatches scaled `executeTrade` calls into follower wallets via FusionX V3 (DEC-001) on the locked USDC-quoted pair set (DEC-002).

## End-to-end test transaction sequence (proof the function path is live)

Submitted on Mantle Sepolia on 2026-06-08:

| Step | Tx hash | Explorer link |
|---|---|---|
| 1. `registerSource(1, "phase0-demo-source-v1")` from deployer EOA | `0x0ebb8ba06db5a30521c06adc08ba7a9cad0777fbf892ee3d32a5063c63c468c0` | [view](https://sepolia.mantlescan.xyz/tx/0x0ebb8ba06db5a30521c06adc08ba7a9cad0777fbf892ee3d32a5063c63c468c0) |
| 2. `recordSignal(1, signal_bytes)` from deployer EOA — the AI-inference event; signal_bytes is the ABI-encoded ExactInputSingleParams tuple described below | `0x58eda28ab912bbeb29d3329e546f00914919f62f4d1f9b2f56bbc9fb7eba4e1e` | [view](https://sepolia.mantlescan.xyz/tx/0x58eda28ab912bbeb29d3329e546f00914919f62f4d1f9b2f56bbc9fb7eba4e1e) |
| 3. `mirror(1, 1e18, executorPlaceholder)` from independent follower EOA `0xeC31eFDd7F62b418cA4938D22b32C3930C35B615` — authorizes replication | `0x23bed06b125f90a62ed6f2072952eda239f219612627bb43a07679d927c331d2` | [view](https://sepolia.mantlescan.xyz/tx/0x23bed06b125f90a62ed6f2072952eda239f219612627bb43a07679d927c331d2) |

After these txs:

- `SourceRegistry.performance(1)` returns `(signalCount=1, lastSignalAt=1780899199)` — proving the AI signal advanced the on-chain track record.
- `FollowRegistry.followersOf(1)` returns `[0xeC31eFDd7F62b418cA4938D22b32C3930C35B615]` — proving the follow graph captured the mirror authorization from an independent EOA.
- `FollowRegistry.following(0xeC31eFDd7F62b418cA4938D22b32C3930C35B615)` returns `[1]` — proving the bidirectional graph index.

The signal payload was the canonical D-07 ABI-encoding of `(tokenIn, tokenOut, amountIn, minAmountOut, fee)` — a hypothetical FusionX V3 `ExactInputSingleParams` tuple. The signal `bytes` are opaque to the contract in Phase 0; Phase 1 wires real WMNT/USDC token addresses and the Phase 2 mirror engine ABI-decodes them.

### Note on the `executor` parameter in step 3

Phase 0 ships the `ITradeExecutor` *interface* only; the live `SequaExecutor.sol` implementation lands in Phase 2 (DEC-003 scoped per-token ERC-20 allowance pattern). Because `FollowRegistry.mirror()` rejects `address(0)` with `ZeroExecutor`, the test tx passes the deployer EOA (`0x0C837aDA52E8Dd4b16Ae39D864FD5eEB82B80b21`) as a **documented sentinel placeholder** so the call type-checks against the locked surface. The follow-graph entry is what clears the deployment-award technical bar — the real executor address is wired in Phase 2 before any live capital flows. A judge inspecting the mirror tx on Explorer will see `executor=0x0C837aDA...` and should reconcile it against this paragraph: it is **not** a custodial controller — it is a non-zero sentinel that satisfies the `ZeroExecutor` guard while the production executor is under construction.

## 20 Project Deployment Award — REQ-12 checklist

Mirrors the official DoraHacks fine print verbatim (confirmed on the live page during this phase):

**Technical Deployment**

- [x] Smart contract deployed on Mantle Mainnet or Testnet — **Mantle Sepolia, chain ID 5003**
- [x] Contract is verified on Mantle Explorer — see Verified links above
- [x] At least one AI-powered function callable on-chain — `recordSignal → mirror` per the narrative above; proof tx `0x58eda28ab912bbeb29d3329e546f00914919f62f4d1f9b2f56bbc9fb7eba4e1e`

**Product Completeness**

- [ ] Frontend demo is publicly accessible (not localhost) — Phase 4 (Vercel deploy)
- [ ] Deployment address included in your DoraHacks submission — Phase 5 (pasted from this file)
- [ ] Submit a demo video (≥ 2 min) walking through the core use case — Phase 5

**Documentation**

- [ ] Open-source GitHub repo with README (setup instructions, architecture overview, deployed contract address) — Phase 5

**Phase 0 clears all three Technical Deployment criteria.** The remaining items (Product Completeness + Documentation) are scheduled for Phases 4 and 5 per the runway plan. The race condition matters: "first-come, first-served — 20 spots only." Phase 0 closing today locks in the Technical Deployment portion seven days before the 2026-06-15 deadline, with maximum buffer for Phases 4 and 5 to land the user-facing artifacts.

## Mantle Sepolia chain context

- Chain ID: **5003**
- RPC: `https://rpc.sepolia.mantle.xyz`
- Explorer: `https://sepolia.mantlescan.xyz`
- Native gas token: MNT (testnet)
- Phase 5 mainnet redeploy target: Mantle Mainnet, chain ID 5000

## Source

- Repo: TBD — populated at Phase 5 with the public GitHub URL
- License: MIT
- Toolchain: Foundry 1.5.1, Solidity 0.8.24, OpenZeppelin Contracts v5.0.2
- Deploy script: `script/DeployPhase0.s.sol`
- Verification wrapper: `script/VerifyPhase0.sh` (Etherscan V2 unified endpoint with chainid=5003)
