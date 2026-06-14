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
import { mantleSepoliaTestnet } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';
import type { CreateConnectorFn } from 'wagmi';

/** Optional RPC override (e.g. a private/paid Mantle Sepolia endpoint on Vercel). Falls back to the
 *  chain's default public RPC baked into viem's mantleSepoliaTestnet. */
const RPC_URL = import.meta.env.VITE_MANTLE_SEPOLIA_RPC as string | undefined;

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
    [mantleSepoliaTestnet.id]: http(RPC_URL),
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
