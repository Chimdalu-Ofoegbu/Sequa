// chain/abis.ts
// VERBATIM copies of the live-verified ABIs from agent/src/chain/abis.ts — NOT hand-written. Only the
// surfaces the frontend reads are copied (the Build-B read path + the Build-C write hooks): the
// ReputationRegistry getSummary read, FollowRegistry followersOf/followState, SourceRegistry
// performance, the ERC-8004 IdentityRegistry ownerOf/getAgentWallet/tokenURI, plus sequaExecutorAbi +
// erc20Abi kept whole for Build C (mirror + approve). `as const` keeps viem's exact arg/return typing.

/** ERC-8004 ReputationRegistry — giveFeedback (write, Build C) + getSummary (read) + NewFeedback. */
export const reputationRegistryAbi = [
  {
    type: 'function',
    name: 'giveFeedback',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'value', type: 'int128' },
      { name: 'valueDecimals', type: 'uint8' },
      { name: 'tag1', type: 'string' },
      { name: 'tag2', type: 'string' },
      { name: 'endpoint', type: 'string' },
      { name: 'feedbackURI', type: 'string' },
      { name: 'feedbackHash', type: 'bytes32' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'getSummary',
    stateMutability: 'view',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'clientAddresses', type: 'address[]' },
      { name: 'tag1', type: 'string' },
      { name: 'tag2', type: 'string' },
    ],
    outputs: [
      { name: 'count', type: 'uint64' },
      { name: 'summaryValue', type: 'int128' },
      { name: 'summaryValueDecimals', type: 'uint8' },
    ],
  },
  {
    type: 'event',
    name: 'NewFeedback',
    inputs: [
      { name: 'agentId', type: 'uint256', indexed: true },
      { name: 'clientAddress', type: 'address', indexed: true },
      { name: 'feedbackIndex', type: 'uint64', indexed: false },
      { name: 'value', type: 'int128', indexed: false },
      { name: 'valueDecimals', type: 'uint8', indexed: false },
      { name: 'indexedTag1', type: 'string', indexed: true },
      { name: 'tag1', type: 'string', indexed: false },
      { name: 'tag2', type: 'string', indexed: false },
      { name: 'endpoint', type: 'string', indexed: false },
      { name: 'feedbackURI', type: 'string', indexed: false },
      { name: 'feedbackHash', type: 'bytes32', indexed: false },
    ],
    anonymous: false,
  },
] as const;

/** FollowRegistry — followersOf / followState / mirror (Build C) + Mirrored/Unmirrored events. */
export const followRegistryAbi = [
  {
    type: 'function',
    name: 'followersOf',
    stateMutability: 'view',
    inputs: [{ name: 'sourceId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address[]' }],
  },
  {
    type: 'function',
    name: 'followState',
    stateMutability: 'view',
    inputs: [
      { name: 'sourceId', type: 'uint256' },
      { name: 'follower', type: 'address' },
    ],
    outputs: [
      { name: 'capital', type: 'uint256' },
      { name: 'executor', type: 'address' },
      { name: 'mirroredAt', type: 'uint64' },
      { name: 'active', type: 'bool' },
    ],
  },
  {
    // Follower-side write (Build C): authorize `executor` to mirror source `sourceId` at `capital` scale.
    type: 'function',
    name: 'mirror',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'sourceId', type: 'uint256' },
      { name: 'capital', type: 'uint256' },
      { name: 'executor', type: 'address' },
    ],
    outputs: [],
  },
  {
    type: 'event',
    name: 'Mirrored',
    inputs: [
      { name: 'sourceId', type: 'uint256', indexed: true },
      { name: 'follower', type: 'address', indexed: true },
      { name: 'capital', type: 'uint256', indexed: false },
      { name: 'executor', type: 'address', indexed: false },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'Unmirrored',
    inputs: [
      { name: 'sourceId', type: 'uint256', indexed: true },
      { name: 'follower', type: 'address', indexed: true },
    ],
    anonymous: false,
  },
] as const;

/** SourceRegistry — performance(agentId) → (signalCount, lastSignalAt): the live track-record read. */
export const sourceRegistryAbi = [
  {
    type: 'function',
    name: 'performance',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [
      { name: 'signalCount', type: 'uint256' },
      { name: 'lastSignalAt', type: 'uint64' },
    ],
  },
  {
    type: 'function',
    name: 'signalAt',
    stateMutability: 'view',
    inputs: [
      { name: 'agentId', type: 'uint256' },
      { name: 'signalId', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bytes' }],
  },
] as const;

/** ERC-8004 IdentityRegistry (DEC-004) — ownerOf / getAgentWallet / tokenURI for agentId 147. */
export const identityRegistryAbi = [
  {
    type: 'function',
    name: 'register',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'agentURI', type: 'string' }],
    outputs: [{ name: 'agentId', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'getAgentWallet',
    stateMutability: 'view',
    inputs: [{ name: 'agentId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'ownerOf',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'tokenURI',
    stateMutability: 'view',
    inputs: [{ name: 'tokenId', type: 'uint256' }],
    outputs: [{ name: '', type: 'string' }],
  },
  {
    type: 'event',
    name: 'Transfer',
    inputs: [
      { name: 'from', type: 'address', indexed: true },
      { name: 'to', type: 'address', indexed: true },
      { name: 'tokenId', type: 'uint256', indexed: true },
    ],
    anonymous: false,
  },
] as const;

/**
 * SequaExecutor — the Phase-2 non-custodial scoped-allowance mirror executor. Kept WHOLE for Build C
 * (the connected follower's approve+mirror path signs executeTrade via the relayer). Build B does not
 * call any of these — they are exposed here so Build C imports the exact, verified surface.
 */
export const sequaExecutorAbi = [
  {
    type: 'function',
    name: 'executeTrade',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'follower', type: 'address' },
      { name: 'signal', type: 'bytes' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'kill',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'unkill',
    stateMutability: 'nonpayable',
    inputs: [],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setRelayer',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'relayer', type: 'address' },
      { name: 'allowed', type: 'bool' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setPerTokenCeiling',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'ceiling', type: 'uint256' },
    ],
    outputs: [],
  },
  {
    type: 'function',
    name: 'setMaxSlippageBps',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'bps', type: 'uint16' }],
    outputs: [],
  },
  {
    type: 'function',
    name: 'isRelayer',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'router',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'address' }],
  },
  {
    type: 'function',
    name: 'perTokenCeiling',
    stateMutability: 'view',
    inputs: [{ name: '', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'event',
    name: 'TradeMirrored',
    inputs: [
      { name: 'follower', type: 'address', indexed: true },
      { name: 'tokenIn', type: 'address', indexed: true },
      { name: 'tokenOut', type: 'address', indexed: true },
      { name: 'amountIn', type: 'uint256', indexed: false },
      { name: 'amountOut', type: 'uint256', indexed: false },
    ],
    anonymous: false,
  },
  {
    type: 'event',
    name: 'RelayerSet',
    inputs: [
      { name: 'relayer', type: 'address', indexed: true },
      { name: 'allowed', type: 'bool', indexed: false },
    ],
    anonymous: false,
  },
  {
    type: 'error',
    name: 'NotRelayer',
    inputs: [{ name: 'caller', type: 'address' }],
  },
  {
    type: 'error',
    name: 'AmountExceedsCeiling',
    inputs: [
      { name: 'token', type: 'address' },
      { name: 'amountIn', type: 'uint256' },
      { name: 'ceiling', type: 'uint256' },
    ],
  },
] as const;

/** Minimal ERC-20 — approve/allowance/balanceOf/decimals for Build C's one-time max approve. */
export const erc20Abi = [
  {
    type: 'function',
    name: 'approve',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ name: '', type: 'bool' }],
  },
  {
    type: 'function',
    name: 'allowance',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'balanceOf',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ name: '', type: 'uint256' }],
  },
  {
    type: 'function',
    name: 'decimals',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ name: '', type: 'uint8' }],
  },
] as const;
