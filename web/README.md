# Sequa — web

Non-custodial copy-trading dapp on Mantle Sepolia (chainId 5003). Vite + React 18.

## Live chain layer (`src/chain/`)

- `addresses.ts` — canonical Mantle Sepolia addresses (copied from repo-root `addresses.json`) + Mantlescan deep-link helpers.
- `abis.ts` — live-verified ABIs copied verbatim from `agent/src/chain/abis.ts`.
- `agentId.ts` — the one real agent: `SEQUA_AGENT_ID = 147n`.
- `wagmi.ts` — wagmi v2 config: chain `mantleSepoliaTestnet`, `injected()` connector (no WalletConnect projectId needed), `http()` transport.
- `useSequaAgent.ts` — live reads (`followersOf` → `getSummary` with the empty-followers revert guard, `performance`, `ownerOf`, `getAgentWallet`). Returns an `AGENTS[]`-shaped object for agent 147.
- `SequaLive.tsx` — merges the live agent into the app's agent map (featured on the leaderboard, working profile).
- `ConnectButton.tsx` — wallet pill (connect / switch-chain / disconnect).

Reads run off the **public RPC** — the live agent hydrates with **no wallet connected**.

### Environment variables (all optional)

- `VITE_MANTLE_SEPOLIA_RPC` — override the default Mantle Sepolia RPC (e.g. a private endpoint on Vercel).
- `VITE_WALLETCONNECT_PROJECT_ID` — reserved seam for a future WalletConnect connector (not required today).

---

# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...

      // Remove tseslint.configs.recommended and replace with this
      tseslint.configs.recommendedTypeChecked,
      // Alternatively, use this for stricter rules
      tseslint.configs.strictTypeChecked,
      // Optionally, add this for stylistic rules
      tseslint.configs.stylisticTypeChecked,

      // Other configs...
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      // Other configs...
      // Enable lint rules for React
      reactX.configs['recommended-typescript'],
      // Enable lint rules for React DOM
      reactDom.configs.recommended,
    ],
    languageOptions: {
      parserOptions: {
        project: ['./tsconfig.node.json', './tsconfig.app.json'],
        tsconfigRootDir: import.meta.dirname,
      },
      // other options...
    },
  },
])
```
