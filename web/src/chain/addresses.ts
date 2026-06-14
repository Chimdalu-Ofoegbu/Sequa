// chain/addresses.ts
// The canonical Mantle Sepolia (chainId 5003) addresses for the live Sequa agent. Values copied
// VERBATIM from the repo-root addresses.json — the single source of truth the agent + reconciler read.
// Kept as `0x${string}` literals so viem types them as Address end-to-end (no getAddress churn at call
// sites; these are already checksummed-or-lowercase as deployed).
//
// IdentityRegistry is NOT in addresses.json's registry set — it is the canonical, IMMUTABLE ERC-8004
// IdentityRegistry (DEC-004), the same constant the agent's reputation.ts / registerIdentity.ts pin.

export const CHAIN_ID = 5003 as const;

export const ADDRESSES = {
  /** ERC-8004 ReputationRegistry proxy (canonical, immutable — DEC-004). getSummary / giveFeedback. */
  reputationRegistry: '0x8004B663056A597Dffe9eCcC1965A193B7388713',
  /** FollowRegistry — followersOf / followState. Source of follower discovery + the empty-guard input. */
  followRegistry: '0x8d5593076161321af5433742f7514172f2786aec',
  /** SourceRegistry — performance(agentId) → (signalCount, lastSignalAt): the live track-record headline. */
  sourceRegistry: '0x9D23f4b25442D6FBA4529a3FD1F1b3B5B9e3F090',
  /** Canonical ERC-8004 IdentityRegistry — ownerOf / getAgentWallet / tokenURI for agentId 147. */
  identityRegistry: '0x8004A818BFB912233c491871b3d84c89A494BD9e',
  /** SequaExecutor — the non-custodial scoped-allowance mirror executor (Build C wires executeTrade). */
  sequaExecutor: '0x802ad798Ee74cD28E6a9A6060163800a4F4Ca05a',
  /** The agent owner/operator EOA — the wallet that mints + operates agent 147. */
  agentOwner: '0xd813506f6f8a646154964c625f893c5059db5304',
} as const satisfies Record<string, `0x${string}`>;

/** ERC-20 tokens (Mantle Sepolia). usdc is 6-dec; wmnt/meth/weth are 18-dec. */
export const TOKENS = {
  usdc: '0xAa606f127F0b40C2ab1ba47498d23C4C769C680E',
  wmnt: '0x55dAF03C1690a8E13cB1348d9693Cd25E89F74da',
  meth: '0xEDD7219bD5DBF25B44B891ccf25a26550277Bd3B',
  weth: '0xc4a88aca804F11BFAA35BfB6CA4aA4db473688C4',
} as const satisfies Record<string, `0x${string}`>;

export const TOKEN_DECIMALS = { usdc: 6, wmnt: 18, meth: 18, weth: 18 } as const;

/** Mantlescan (Mantle Sepolia) explorer base — addr + tx deep-links for the on-chain proof UI. */
export const EXPLORER = 'https://sepolia.mantlescan.xyz';
export const explorerAddress = (addr: string) => `${EXPLORER}/address/${addr}`;
export const explorerTx = (hash: string) => `${EXPLORER}/tx/${hash}`;
