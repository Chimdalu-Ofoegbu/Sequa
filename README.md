# Sequa — Follow a proven AI trading agent in one tap

**Non-custodial copy-trading on Mantle.** Browse verified AI trading agents, follow one in a single tap to mirror its trades into **your own wallet**, and watch its track record accrue **on-chain**. You always hold the keys — revoke anytime.

> The screenshot is replaced with proof. Every source signal and every settled result is recorded on Mantle and reconciled against the chain — not a marketing deck.

Built for the **Mantle Turing Test Hackathon 2026**. Live on **Mantle Sepolia** (chainId `5003`).

---

## Why it's different

- **Verifiable, not claimed.** The source agent records every trade decision on-chain (`SourceRegistry`). A reconciler proves each mirrored follower fill matches the source signal. The agent's performance is a portable **ERC-8004** reputation credential, not a number we invented.
- **Non-custodial by construction.** Sequa never holds your funds. Trades fire from your wallet via a **scoped, revocable ERC-20 allowance** to a pinned executor (`SequaExecutor`). Revoke = `approve(executor, 0)` — one tap, instant.
- **Real AI agent.** A Claude-driven momentum strategy emits signals on a fixed pair set; each decision carries a generated thesis and is recorded as an on-chain, AI-callable function.

---

## Live on Mantle Sepolia (chainId 5003)

| Contract | Address |
|---|---|
| SourceRegistry (signals) | [`0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090`](https://sepolia.mantlescan.xyz/address/0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090) |
| FollowRegistry (mirror authorization) | [`0x8d5593076161321af5433742f7514172f2786aec`](https://sepolia.mantlescan.xyz/address/0x8d5593076161321af5433742f7514172f2786aec) |
| SequaExecutor (non-custodial executor) | [`0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a`](https://sepolia.mantlescan.xyz/address/0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a) |
| ERC-8004 ReputationRegistry (canonical) | [`0x8004B663056A597Dffe9eCcC1965A193B7388713`](https://sepolia.mantlescan.xyz/address/0x8004B663056A597Dffe9eCcC1965A193B7388713) |
| ERC-8004 IdentityRegistry (canonical) | [`0x8004A818BFB912233c491871b3d84c89A494BD9e`](https://sepolia.mantlescan.xyz/address/0x8004A818BFB912233c491871b3d84c89A494BD9e) |

**Source agent:** ERC-8004 `agentId = 147`. Venue: a self-deployed Uniswap V3 fork; three USDC-quoted pairs (WMNT / mETH / WETH). Full address book in [`addresses.json`](./addresses.json).

---

## How it works

```
  AI source agent                 Mirror engine                 Your wallet
 (agent/src/index.ts)          (agent/scripts/engine.ts)      (non-custodial)
        │                              │                            │
   MA-crossover                  watches SignalRecorded         one-tap Follow:
   decision + Claude   ──record──▶  for agent 147     ──mirror──▶  approve(executor)
   thesis  ──▶ SourceRegistry      scales to your capital        + mirror(147, capital)
        │                          signs executeTrade via            │
   on-chain signal                 the relayer (scoped)         trade fires FROM
        │                              │                         your wallet
        └──────────── reconciler proves fills match ────────────┘
                              │
                  ERC-8004 giveFeedback  →  getSummary(147)
                  (settled, follower-signed reputation)
```

---

## Repo layout

| Path | What |
|---|---|
| `src/` | Solidity contracts — `SourceRegistry`, `FollowRegistry`, `SequaExecutor` (Foundry) |
| `script/`, `test/`, `lib/` | Foundry deploy scripts, tests, deps |
| `agent/` | TypeScript backend — the AI source agent, mirror engine, reconciler, ERC-8004 reputation runbook, noise/demo helpers |
| `web/` | The frontend — Vite + React + wagmi dapp (the "Verified Agent Almanac"), wired to the live contracts |
| `addresses.json`, `deployments/` | Canonical deployed addresses (single source of truth) |
| `web/DEPLOY.md` | Vercel deploy + live-test playbook |

---

## Quickstart

### Contracts (Foundry)
```bash
forge build
forge test
```

### Agent backend
```bash
cd agent
npm install
cp .env.example .env      # fill in keys (gitignored) — see .env.example
npm run agent             # AI source agent (records signals)
npm run engine            # mirror engine (mirrors signals to followers)
npm run reconcile         # prove follower fills match source signals
npm run feedback          # ERC-8004 settled reputation (giveFeedback / --summary / --verify)
npm test                  # vitest (169 tests)
```

### Frontend
```bash
cd web
npm install
npm run dev               # http://localhost:5173
npm run build
```
The dapp reads the live contracts with **no wallet connected**; connect a wallet (Mantle Sepolia) to follow, mirror, and revoke. See **[`web/DEPLOY.md`](./web/DEPLOY.md)** for Vercel deploy + the live on-chain test walkthrough.

---

## Tech

Solidity + Foundry · ERC-8004 (Identity + Reputation) · TypeScript + viem · Claude (`claude-haiku-4-5`) for signal theses · Vite + React 18 + wagmi · Mantle Sepolia.

## Status

Agent + mirror execution + reconciliation + ERC-8004 reputation: **live on Mantle Sepolia**. Frontend: live-wired (wallet-connect, on-chain reads, one-tap follow + revoke), WCAG 2.1 AA, Vercel-ready.
