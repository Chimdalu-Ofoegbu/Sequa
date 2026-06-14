# Sequa — Deploy + Live-Test Playbook

Step-by-step to put the frontend on Vercel and run 2–3 live on-chain tests (one is your demo capture).
Everything is on **Mantle Sepolia (chainId 5003)** — a testnet. No real funds.

---

## 0. One-time prerequisites (~5 min)

1. **MetaMask** (or Rabby) installed in the browser you'll demo from.
2. **Add Mantle Sepolia** to the wallet (Settings → Networks → Add, or it auto-prompts when you click Connect → Switch):
   - Network name: `Mantle Sepolia`
   - RPC URL: `https://rpc.sepolia.mantle.xyz`
   - Chain ID: `5003`
   - Currency symbol: `MNT`
   - Block explorer: `https://sepolia.mantlescan.xyz`
3. **Gas**: get a little test MNT from the Mantle Sepolia faucet → https://faucet.sepolia.mantle.xyz (paste your demo wallet address).
4. **Mock USDC** (needed only for the *follow* test — to actually mirror with capital). The demo USDC is a public-mint MockERC20 at
   `0xAa606f127F0b40C2ab1ba47498d23C4C769C680E`. Mint some to your demo wallet, e.g. from `agent/`:
   ```bash
   # easiest: reuse the funded throwaway follower wallets (already have MNT + USDC):
   #   import FOLLOWER_1_PRIVATE_KEY (from agent/.env) into MetaMask and demo with that.
   # OR mint USDC to your own wallet with cast (foundry):
   cast send 0xAa606f127F0b40C2ab1ba47498d23C4C769C680E "mint(address,uint256)" \
     <YOUR_WALLET> 1000000000 \
     --rpc-url https://rpc.sepolia.mantle.xyz --private-key <ANY_FUNDED_KEY>
   #   1000000000 = 1,000 USDC (6 decimals)
   ```
   > Quickest demo path: import `FOLLOWER_1_PRIVATE_KEY` from `agent/.env` into MetaMask — it's already funded with MNT + USDC and is a throwaway gas-only key.

---

## 1. Deploy to Vercel

The app is a **static SPA** in `web/`. Two paths — the CLI path needs **no git push**.

### Path A — Vercel CLI (fastest, deploys from local `web/`)
```bash
npm i -g vercel          # if not installed
cd web
vercel login            # one-time
vercel                  # preview deploy — answer prompts:
#   Set up and deploy? yes
#   Which scope? <your account>
#   Link to existing project? no
#   Project name? sequa
#   In which directory is your code located? ./   (you're already in web/)
#   Vercel auto-detects Vite. Accept the defaults (build: npm run build, output: dist).
vercel --prod           # promote to a production URL when you're happy
```

### Path B — Vercel Dashboard (git import; requires the repo pushed to GitHub)
1. Push the repo (see the push step in the session catch-up), then on vercel.com → **Add New → Project → Import** the repo.
2. **Root Directory: `web`** (important — the app is not at repo root).
3. Framework **Vite** is auto-detected. Build `npm run build`, Output `dist` (already pinned in `web/vercel.json`).
4. Deploy.

### Environment variable (recommended, both paths)
The app reads the chain off a public RPC by default, which can rate-limit under demo load. Set a dedicated one:
- Vercel → Project → **Settings → Environment Variables** → add
  `VITE_MANTLE_SEPOLIA_RPC = https://rpc.sepolia.mantle.xyz`  (or your own/Alchemy/Ankr Mantle Sepolia URL)
- Apply to Production + Preview, then **redeploy** so it takes effect.

---

## 2. Live test #1 — Connect + see the verified agent (read-only, no risk)

1. Open the deployed URL. The leaderboard renders immediately; the **featured top row is the real agent — "● LIVE / ON-CHAIN · #147"** (it hydrates from the contracts with no wallet connected).
2. Open agent #147's profile → the **Live On-Chain panel** shows:
   - ERC-8004 reputation (avg realized return + settled-feedback count — currently **"Awaiting first settled feedback"** until §5 runs),
   - SourceRegistry **signal count** (13 today) + follower count (2),
   - agent wallet/owner as **Mantlescan links** (click → verify on-chain).
3. Click **Connect Wallet** → approve in MetaMask → if prompted, **Switch to Mantle Sepolia**. The pill shows your truncated address.

✅ Proves: the leaderboard/profile read live, verifiable on-chain data — "the screenshot is replaced with proof."

---

## 3. Live test #2 — One-tap follow (THE demo capture) 🎥

With a wallet holding MNT + mock USDC (see §0):
1. On agent #147, click **Follow** → set capital (slider) + risk cap → **Continue**.
2. Read the non-custodial promise screen → check the box → **Authorize mirror ⚡**.
3. MetaMask will prompt a sequence (the app skips any already-approved):
   - `approve(SequaExecutor, cap)` on USDC (+ WMNT/mETH/WETH so SELLs can pull) — confirm each,
   - `mirror(147, capital, SequaExecutor)` on the FollowRegistry — confirm.
4. Success screen shows **"Now mirroring"** with the **mirror tx hash as a Mantlescan link**.

✅ This is the capture moment: a real, non-custodial, on-chain follow from your own wallet. The funds never leave your custody — the executor only has a scoped allowance.

> After you follow, agent #147's `followersOf` count goes up and your position appears under **Your Follows** (read live from `followState`).

---

## 4. Live test #3 — Revoke (the non-custodial proof)

1. Go to **Your Follows** → your live #147 position → **Revoke** → **Confirm kill**.
2. MetaMask prompts `approve(SequaExecutor, 0)` on the tokens (zeroes the allowance — the executor can now pull nothing). Tx + Mantlescan link shown; the row clears.

✅ Proves "you always hold the keys · revoke anytime" — live, on-chain, one tap.

---

## 5. (Optional, advanced) Make the ERC-8004 reputation headline show real numbers

The reputation avg-return is **0 / "awaiting"** until at least one *settled round-trip* has had follower feedback signed. The code for this is done + unit-tested (`npm run feedback`); it just needs a live BUY→SELL round-trip to exist. Run from `agent/` (keys already in `agent/.env`):

```bash
# a) pre-stage the throwaway followers (idempotent):
npx tsx scripts/fundDemo.ts
npx tsx scripts/setupFollowers.ts

# b) drive ONE clean open->close round-trip through the engine (the operationally finicky part):
npm run agent        # terminal 1 — source agent (needs ~10 min to fill its MA window)
npm run engine       # terminal 2 — mirror engine
npx tsx scripts/pumpWmnt.ts 12 200   # terminal 3 — drive WMNT up to force a BUY mirror (noise bot must be STOPPED)
#   ...let the follower BUY settle (check: npm run reconcile -> a 'matched'/'capped' BUY, not 'invalidated')...
#   then drive WMNT back DOWN (sustained WMNT->USDC swaps) so the source emits the closing SELL the engine mirrors.
#   confirm a realized close: npm run reconcile  ->  look for  realized > 0  on a follower.

# c) sign the follower feedback, then read the headline + verify:
npm run feedback                 # one giveFeedback per realized close, signed by each follower key
npm run feedback -- --summary    # the ERC-8004 average — now non-zero; refresh the site to see it
npm run feedback -- --verify     # D-89: recompute the feedbackHash from on-chain txs and match
```

Caveat (known): the WMNT pool is thin and the source's own swap can revert/invalidate (it did once, on signal 13) — you may need to re-pump. If a clean round-trip won't land in a few tries, the follow/revoke demo (§3–4) already tells the non-custodial story; reputation can populate later.

---

## Troubleshooting

- **Reads slow / agent card stuck "loading"** → set `VITE_MANTLE_SEPOLIA_RPC` to a dedicated RPC and redeploy (public RPC throttling).
- **"Wrong network"** → click the pill → Switch to Mantle Sepolia (chainId 5003).
- **Follow tx reverts "AlreadyFollowing"** → that wallet already mirrors #147; the app detects this and jumps to success. Use a fresh wallet or revoke first.
- **Social preview shows no image** → `public/og-image.svg` is an SVG; X/Facebook prefer PNG. Open it in a browser and export a 1200×630 PNG to `public/og-image.png`, then point the `og:image`/`twitter:image` meta in `index.html` at it. (Slack/Discord/LinkedIn render the SVG fine.)
- **`og:url`** is intentionally omitted (domain-dependent) — add `<meta property="og:url" content="https://<your-vercel-domain>">` to `index.html` once the domain is fixed for the most robust unfurls.
