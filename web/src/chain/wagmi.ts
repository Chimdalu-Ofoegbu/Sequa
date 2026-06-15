// chain/wagmi.ts
// The wagmi v2 config for Sequa. Single chain: Mantle Sepolia (chainId 5003). Connector: the injected()
// EIP-1191 wallet (MetaMask / Rabby / any injected EIP-1193) — NO WalletConnect projectId dependency,
// the most reliable path for the demo. Transport: viem http() (default Mantle Sepolia RPC, overridable
// via VITE_MANTLE_SEPOLIA_RPC). Public RPC reads work with NO wallet connected — the whole live data
// path (followersOf / getSummary / performance / ownerOf) runs off this transport, not the injected one.
//
// FUTURE (Build C+): a WalletConnect connector can be appended when VITE_WALLETCONNECT_PROJECT_ID is
// present — the structure below leaves a clean seam for it WITHOUT requiring a projectId today.

import { createConfig, http } from 'wagmi';
import { fallback } from 'viem';
import { mantleSepoliaTestnet } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';
import type { CreateConnectorFn } from 'wagmi';

// RPC transport. The canonical Mantle SEPOLIA (chainId 5003) RPC is ALWAYS the primary so reads can
// never hit the wrong chain. A wrong RPC — e.g. a Mantle MAINNET endpoint (chainId 5000) — responds
// 200 but returns 0x for our Sepolia contracts ("contract returned no data"), which silently breaks
// every read AND the follow flow's followState/allowance checks. An optional VITE_MANTLE_SEPOLIA_RPC
// is added only as an ADDITIONAL fallback (reached solely if the canonical endpoint is unreachable),
// NEVER as the primary — so a misconfigured override can no longer take the app down.
const CANONICAL_SEPOLIA_RPC = 'https://rpc.sepolia.mantle.xyz';
const RPC_OVERRIDE = (import.meta.env.VITE_MANTLE_SEPOLIA_RPC as string | undefined)?.trim();
const RPC_URLS = [
  CANONICAL_SEPOLIA_RPC,
  ...(RPC_OVERRIDE && RPC_OVERRIDE.startsWith('http') && RPC_OVERRIDE !== CANONICAL_SEPOLIA_RPC ? [RPC_OVERRIDE] : []),
];

// Connector list. injected() is always present (no config needed). The WalletConnect seam is left as a
// comment so a later build can add it behind VITE_WALLETCONNECT_PROJECT_ID without touching read paths:
//
//   const wcProjectId = import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined;
//   if (wcProjectId) connectors.push(walletConnect({ projectId: wcProjectId }));
//
const connectors: CreateConnectorFn[] = [
  injected({ shimDisconnect: true }),
];

export const wagmiConfig = createConfig({
  chains: [mantleSepoliaTestnet],
  connectors,
  transports: {
    [mantleSepoliaTestnet.id]: fallback(RPC_URLS.map((url) => http(url))),
  },
  // Avoid auto-reconnect surprises in the demo; the user explicitly clicks Connect.
  ssr: false,
});

export { mantleSepoliaTestnet };

declare module 'wagmi' {
  interface Register {
    config: typeof wagmiConfig;
  }
}
