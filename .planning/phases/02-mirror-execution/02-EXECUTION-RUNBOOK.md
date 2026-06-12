# Phase 2 — Execution Runbook

> **Purpose:** everything pre-stageable for Phase 2 is already done (keys, env, funded wallets, green baseline). During `/gsd-execute-phase 2` you only need to act at the **two deliberate on-chain checkpoints** below — and both are copy-paste because the env + funding are ready.
>
> **Prepared:** 2026-06-12. Sepolia, chainId 5003. All keys are throwaway, gitignored, Sepolia-only.

---

## ✅ Already done (no action needed)

| Item | State |
|------|-------|
| Baseline green | `forge test` 31/31 · `vitest` 119/119 · `tsc --noEmit` clean |
| Throwaway keys generated | relayer + follower1 + follower2 → written to gitignored `agent/.env` |
| Deploy env wired | `RELAYER_ADDRESS` added to root `.env` (forge `setRelayer`); `DEPLOYER_PRIVATE_KEY` + `MANTLESCAN_API_KEY` already present |
| Engine env wired | `RELAYER_PRIVATE_KEY` in `agent/.env` (the engine's relayer triple reads it) |
| Wallets funded | see table |

### Pre-staged addresses + balances

| Role | Address | Funded |
|------|---------|--------|
| relayer (engine signer, D-53) | `0x28071D753010D01E1E4F1b9b98585520fD316675` | 1.5 MNT gas |
| follower1 (D-57) | `0x5a9659916ad33Ba5c459050F2A861d464DE0BBC5` | 0.6 MNT + **500** mUSDC |
| follower2 (D-57, different capital) | `0x3A21Ddc4412dE034Cb0Ea2fCe4C2AeA6BE1c860A` | 0.6 MNT + **1000** mUSDC |
| deployer / owner (existing) | `0x0C837aDA52E8Dd4b16Ae39D864FD5eEB82B80b21` | ~34 MNT |
| operator (source agent, existing) | `0xd813506F6F8a646154964C625f893C5059db5304` | ~4.5 MNT + ~7.9k mUSDC |

> The 500 vs 1000 USDC split is the point of D-57: it proves D-50 proportional scaling on camera (follower2's mirrored fills are 2× follower1's).
> **Re-fund anytime** (idempotent): `cd agent && npx tsx scripts/fundDemo.ts`

---

## How execution flows

`/gsd-execute-phase 2` runs 7 plans in 4 waves. Waves 0–1 and most of wave 2 are **autonomous** (tests + contract + engine modules + deploy *scripts*). It will **pause and hand to you** only at:

- **Checkpoint A** — Plan 02-06, the live executor deploy (wave 2)
- **Checkpoint B** — Plan 02-07, the live 2-follower mirror demo (wave 3)

Everything below is what you do at each pause. Resume the executor by typing the resume-signal it asks for.

---

## ▶ Checkpoint A — deploy `SequaExecutor` (Plan 02-06)

Env is ready (`DEPLOYER_PRIVATE_KEY`, `RELAYER_ADDRESS`, `MANTLESCAN_API_KEY` all set; deployer + relayer funded). Run from the **repo root**:

```bash
# 1. SIMULATE (no broadcast) — confirms router pins 0x3b8e…c1E0 + the 6 owner-setup calls don't revert
forge script script/DeploySequaExecutor.s.sol --rpc-url https://rpc.sepolia.mantle.xyz

# 2. BROADCAST — capture the printed "SequaExecutor:" address + the deploy tx hash
forge script script/DeploySequaExecutor.s.sol --rpc-url https://rpc.sepolia.mantle.xyz --broadcast

# 3. VERIFY source on Mantle Explorer (solc 0.8.28, Etherscan V2)
bash script/VerifySequaExecutor.sh

# 4. WRITE BACK addresses (executor + relayer + followRegistry → addresses.json / deployments/sepolia.json)
cd agent && npx tsx ../script/persistSequaExecutor.ts <EXECUTOR_ADDRESS> <DEPLOY_TX> ; cd ..
```

**Confirm on Explorer** (`https://sepolia.mantlescan.xyz/address/<EXECUTOR>#code`):
- source-verified green check
- `router()` == `0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0` (UniV3-fork, **not** FusionX)
- `isRelayer(0x28071D75…6675)` == true
- per-token ceilings non-zero

**Resume:** type `deployed` with the executor address + verification URL.

---

## ▶ Checkpoint B — live 2-follower mirror demo (Plan 02-07)

The contract is deployed (A), the engine is built. Followers are already funded (500 / 1000 USDC). Run from `agent/`:

```bash
# 1. SETUP followers — approve(executor, cap) on all 4 tokens + mirror(147, capital, executor)
cd agent && npx tsx scripts/setupFollowers.ts
#    → confirm followState(147, followerN).active == true with the SequaExecutor as executor

# 2. START THE ENGINE (relayer-signed, separate process/key from the agent — one-process-per-key, D-53)
npm run engine
#    → GET http://localhost:<port>/healthz shows activeFollowers >= 1

# 3. In a SECOND terminal, run the source agent so it records a real SignalRecorded
cd agent && npm run agent
#    → within ~10–30s (D-67) the engine dispatches executeTrade per follower
#    → watch per-follower TradeMirrored on Explorer; output token lands in EACH follower wallet

# 4. ACCEPTANCE GATE (D-65) — MUST exit 0 (orphan == 0); prints source-vs-follower side-by-side
npx tsx scripts/reconcile.ts --assert
```

**Optional on-camera beats:**
```bash
# Revocation (criterion #2): from one follower, approve(executor, 0) on USDC →
#   that follower's next BUY skips/reverts while the other keeps mirroring (isolate+skip, D-61)
# Kill switch (criterion #3): owner kill() → all executeTrade revert; unkill() restores
```

**Resume:** type `mirror verified` with the `reconcile --assert` exit code (0) + the per-follower `TradeMirrored` tx hashes. Note if you used the 1-follower D-57 fallback.

---

## Fallbacks

- **1-follower demo (D-57 fallback):** skip follower2 — run with follower1 only. Still proves end-to-end mirror; you just can't show the 2× proportionality side-by-side.
- **Relayer/follower out of gas mid-demo:** `cd agent && npx tsx scripts/fundDemo.ts` tops up.
- **Nonce weirdness on the relayer:** never run two processes on the relayer key. The agent uses the operator key, the engine uses the relayer key, the noise bot uses its own — keep them as separate processes (D-53).
