// chain/ConnectButton.tsx
// Replaces the mock wallet pill in Masthead. Three states, all keyboard-accessible (real <button>s,
// aria-labels):
//   • disconnected → a lime "Connect Wallet" pill matching the design's pill (lime bg, 2px ink border,
//     99px radius, the green status dot).
//   • wrong chain  → an amber "Switch to Mantle Sepolia" pill (wagmi useSwitchChain).
//   • connected    → the truncated address + a disconnect affordance (✕), still pill-shaped.
//
// Reads NEVER depend on this — the live agent hydrates off the public RPC with no wallet. This button is
// purely the user's connection affordance (and the seam Build C reads `address` from for mirror+approve).

import { useState } from 'react';
import {
  useAccount,
  useConnect,
  useDisconnect,
  useSwitchChain,
  useChainId,
} from 'wagmi';
import { injected } from 'wagmi/connectors';
import { CHAIN_ID } from './addresses';
import { shortAddr } from './useSequaAgent';

// Shared pill chrome so all three states read as the same element family as the design's wallet pill.
const pillBase: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  border: '2px solid var(--ink)',
  borderRadius: 99,
  padding: '8px 16px',
  fontSize: 12.5,
  fontWeight: 600,
  fontFamily: 'var(--font-mono)',
  cursor: 'pointer',
  lineHeight: 1,
};

export function ConnectButton() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const [hover, setHover] = useState(false);

  const wrongChain = isConnected && chainId !== CHAIN_ID;

  // ---- disconnected: the lime "Connect Wallet" pill ----
  if (!isConnected) {
    return (
      <button
        type="button"
        onClick={() => connect({ connector: injected({ shimDisconnect: true }) })}
        disabled={connecting}
        aria-label="Connect an injected wallet on Mantle Sepolia"
        className="mono wallet-pill"
        style={{
          ...pillBase,
          background: 'var(--lime)',
          color: 'var(--on-lime)',
          opacity: connecting ? 0.7 : 1,
        }}
      >
        <span
          aria-hidden="true"
          style={{ width: 7, height: 7, borderRadius: 9, background: 'var(--up)' }}
        />
        {connecting ? 'Connecting…' : 'Connect Wallet'}
      </button>
    );
  }

  // ---- connected but wrong chain: the "Switch to Mantle Sepolia" pill ----
  if (wrongChain) {
    return (
      <button
        type="button"
        onClick={() => switchChain({ chainId: CHAIN_ID })}
        disabled={switching}
        aria-label="Switch wallet network to Mantle Sepolia"
        className="mono wallet-pill"
        style={{
          ...pillBase,
          background: 'var(--down-tint, #fde8e8)',
          color: 'var(--down)',
          borderColor: 'var(--down)',
          opacity: switching ? 0.7 : 1,
        }}
      >
        <span
          aria-hidden="true"
          style={{ width: 7, height: 7, borderRadius: 9, background: 'var(--down)' }}
        />
        {switching ? 'Switching…' : 'Switch to Mantle Sepolia'}
      </button>
    );
  }

  // ---- connected on the right chain: address + disconnect ----
  return (
    <div
      className="mono wallet-pill"
      style={{ ...pillBase, background: 'var(--lime)', color: 'var(--on-lime)', cursor: 'default' }}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      <span
        aria-hidden="true"
        style={{ width: 7, height: 7, borderRadius: 9, background: 'var(--up)' }}
        title="Connected to Mantle Sepolia"
      />
      <span title={address}>{shortAddr(address)}</span>
      <button
        type="button"
        onClick={() => disconnect()}
        aria-label="Disconnect wallet"
        title="Disconnect"
        style={{
          border: 0,
          background: 'transparent',
          color: 'var(--on-lime)',
          cursor: 'pointer',
          fontSize: 13,
          lineHeight: 1,
          padding: 0,
          marginLeft: 2,
          opacity: hover ? 1 : 0.6,
          transition: 'opacity .15s',
        }}
      >
        ✕
      </button>
    </div>
  );
}
