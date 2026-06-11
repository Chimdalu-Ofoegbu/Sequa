# Running Sequa's source agent

Sequa's source agent (**MOMENTUM**) is a Claude-driven copy-trading signal source on **Mantle Sepolia (chain ID 5003)**. It runs a deterministic strategy, records **every** decision on-chain via `SourceRegistry.recordSignal`, executes the matching swap on a Uniswap-V3 venue, and narrates each decision with a real Claude thesis published off-chain. Followers mirror those signals into their own non-custodial wallets (Phase 2). This doc is the reproducibility + failover story (D-39 / D-42).

> Secrets are referenced **by name only** here and never committed. The real values live in `agent/.env`, which is gitignored (D-26 / D-41 — testnet-only throwaway keys).

---

## The strategy

- **Deterministic 5/20 moving-average crossover.** When the 5-period MA crosses above the 20-period MA on a pair, the agent emits a **BUY** signal (spends `buyFraction = 0.30` of its USDC into that pair); the reverse crossover exits.
- **3 pairs**, evaluated in a fixed order (D-16): `WMNT/USDC → mETH/USDC → WETH/USDC`.
- **30-second poll loop.** Each tick reads the live portfolio + spot quotes, decides signals, and (if any) records + swaps.
- **Guardrails:** per-pair cooldown 3–5 min (`COOLDOWN_MS = 240_000`, D-06), ~20 signals/day soft cap across all pairs (`DAILY_SOFT_CAP = 20`, D-10), and a pause flag (D-11).
- **Narration:** each recorded signal gets a real Claude thesis (`claude-haiku-4-5`). Narration runs **off the hot path** (never awaited) and **fail-closed**: a `signalFidelity` + `bannedPhrases` guard substitutes a deterministic fallback thesis on any trip, incrementing `fallbackRate`. A slow/failed Claude call can never delay or block a tick or a trade (AI-SPEC §4 / Pitfall 5).

---

## Live addresses (copy-pasteable)

These are the single source of truth; the runtime reads them from `addresses.json` (repo root) — never hard-coded, never the dead FusionX constants (D-43).

| Thing | Value |
|---|---|
| Chain | Mantle Sepolia, **chain ID 5003** |
| RPC | `https://rpc.sepolia.mantle.xyz` |
| Explorer | `https://sepolia.mantlescan.xyz` |
| **SourceRegistry** (extended ABI — Phase 5 cites this, D-31) | `0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090` |
| ERC-8004 IdentityRegistry (DEC-004) | `0x8004A818BFB912233c491871b3d84c89A494BD9e` |
| **agentId** (minted live — not 1, Pitfall 6) | **147** |
| Operator EOA (`ownerOf(147)`) | `0xd813506F6F8a646154964C625f893C5059db5304` |
| AGENT_URI (resolves) | `https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/agentURI.json` |
| UniV3 factory | `0xee00d96ACE169B356E64A5dFE4ad732bE11eca93` |
| UniV3 swapRouter | `0x3b8eA15B067eC1ff9255AbdF519e3F91bEb7c1E0` |
| UniV3 quoterV2 | `0x9CaC7a2a1fa687C11b5CFaEE0f967232257e87cf` |
| UniV3 nonfungiblePositionManager | `0xd825FA1f548dD37C49F63511E7162e8ffd5071b2` |
| mUSDC (6 dec) | `0xAa606f127F0b40C2ab1ba47498d23C4C769C680E` |
| mWMNT (18) | `0x55dAF03C1690a8E13cB1348d9693Cd25E89F74da` |
| mMETH (18) | `0xEDD7219bD5DBF25B44B891ccf25a26550277Bd3B` |
| mWETH (18) | `0xc4a88aca804F11BFAA35BfB6CA4aA4db473688C4` |
| WMNT/USDC pool (fee 3000) | `0xD622570De1975B748742433FD2d7612F49FdD4DE` |
| mETH/USDC pool | `0xC57320318F2c2C3B99EEd5DCA789421963378481` |
| WETH/USDC pool | `0xAaEeA6b4c6B084d3Bb07dd91a457476B8081235C` |

---

## Environment (names only — set in `agent/.env`, never committed)

| Var | Purpose |
|---|---|
| `OPERATOR_PRIVATE_KEY` | Operator EOA — holds capital + gas, registers the source, signs `recordSignal` + swaps (D-26). **Required** for `agent` + `reconcile`. |
| `ANTHROPIC_API_KEY` | Anthropic Messages API key for the per-signal Claude thesis. Required for live narration; offline unit tests run with no key. |
| `GITHUB_PAT` | Fine-scoped PAT (single repo, contents-write only) — publishes the off-chain thesis JSON via the GitHub Contents API (D-37). |
| `AGENT_URI` | The published, resolvable agent-identity JSON URL (the AGENT_URI row above). |
| `THESIS_GIT_REMOTE` | The PAT-embeddable HTTPS remote the theses are published to (the `sequa-agent` repo). |
| `NOISE_BOT_PRIVATE_KEY` | A **separate** EOA from the operator (D-24). Only the noise bot reads it; its swaps are **not** part of the track record. |
| `HEALTH_PORT` *(optional)* | `/healthz` port. Defaults to `8080`. |
| `RECONCILE_FROM_BLOCK` *(optional)* | `getLogs` floor for the reconciler. Defaults to `0`; narrow it to the SourceRegistry deploy block (`39799266`) to speed scans. |

`agentId` (147) is read from `addresses.json` (the source of truth `config.ts` validates fail-closed) and is also mirrored to `agent/.env` as `AGENT_ID` for reference. See `agent/.env.example` for the full template.

---

## Commands

The agent is run with **`node --import tsx`** for single-process, orphan-resilient execution (a bare `npx tsx` wrapper can orphan child processes across restarts). The `npm` scripts work too.

```bash
# Poll loop — the always-on runtime
cd agent && node --import tsx src/index.ts        # or: npm run agent

# Ambient noise bot (SEPARATE EOA) — random small swaps so the momentum MAs keep crossing
cd agent && node --import tsx scripts/noiseBot.ts  # or: npm run noise

# The Phase 1 acceptance gate (D-40) — see below
cd agent && node --import tsx scripts/reconcile.ts --assert  # or: npm run reconcile -- --assert
```

All three call `assertConfig()` **first** (fail-closed boot guard, W3): they throw at boot on an unset/zero `agentId`, a missing `sourceRegistry`/`swapRouter`/`quoterV2`, any of the 4 token addresses, or the operator key — so a misconfigured boot can never call `recordSignal` with a placeholder `agentId` (Pitfall 6 / T-1-13).

---

## Health endpoint (D-38)

```
GET http://<host>:8080/healthz  →  200 JSON
{ "lastTickAt": "2026-…Z", "lastSignalAt": "2026-…Z" | null, "fallbackRate": 0.0, "paused": false }
```

- `lastTickAt` — the liveness signal (most recent poll tick). The external monitor alerts if it goes stale (> ~2 min), catching a hung loop or a silently-dead host before demo day.
- `lastSignalAt` — most recent recorded signal (null until the first).
- `fallbackRate` — fraction of narrations that fell back to the deterministic thesis (a quality signal).
- `paused` — the agent's own pause flag (D-11). Any non-`/healthz` path returns 404.

---

## The Phase 1 acceptance gate (D-40)

```bash
cd agent && node --import tsx scripts/reconcile.ts --assert
```

**Expected output (proven live):**

```
{ matched: 2, invalidated: 0, orphan: 0, orderingViolations: 0 }
# exit code 0
```

Exit `0` **iff** every non-invalidated `SignalRecorded` maps to a settled operator swap (**orphan == 0**). A reverted swap is counted `invalidated` (D-30 — "we don't hide misses"; an honest invalidate does **not** fail the gate), never `orphan`. Any `orphan > 0` exits non-zero and **fails the gate** — investigate the orphan (missing swap, wrong match key, or an un-invalidated revert) and re-run until `orphan == 0`.

---

## < 3-minute local-run failover (D-39)

If the always-on host dies, any machine with the operator key continues the **same track record seamlessly** — same operator EOA, same `SourceRegistry 0x9D23…F090`, same `agentId 147`. There is no per-host state: all state is on-chain. Steps:

```bash
# 1. Pull the repo (addresses.json, with sourceRegistry + agentId 147, is committed)
git clone <repo-url> sequa && cd sequa

# 2. Create agent/.env from the template and fill the secrets (names only — never commit it)
cp agent/.env.example agent/.env
#   OPERATOR_PRIVATE_KEY=<operator key>
#   ANTHROPIC_API_KEY=<anthropic key>
#   GITHUB_PAT=<fine-scoped contents-write PAT>
#   AGENT_URI=https://raw.githubusercontent.com/Chimdalu-Ofoegbu/sequa-agent/main/agentURI.json
#   THESIS_GIT_REMOTE=https://<pat>@github.com/Chimdalu-Ofoegbu/sequa-agent.git
#   AGENT_ID=147     # also present in addresses.json (the source of truth)

# 3. Install + run — the loop resumes against the same registry/agentId/operator
cd agent && npm install && node --import tsx src/index.ts
```

Because the operator EOA, registry, and `agentId 147` are unchanged, the next `recordSignal(147)` simply appends to the existing on-chain history and the reconciler keeps matching — the track record never resets. Run the noise bot alongside it (`node --import tsx scripts/noiseBot.ts`) if you also need the MAs crossing locally.

---

## Hosting

The durable home is an always-on host (see `agent/Dockerfile`) with an external uptime monitor pinging `/healthz` (D-35 / D-38). The container runs the poll loop; the noise bot runs as a separate command/container. Secrets are injected at runtime via `agent/.env` (or the host's secret store) — **never** baked into the image.
