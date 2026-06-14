// chain/agentId.ts
// The ONE real Sequa agent on Mantle Sepolia (chainId 5003). agentId 147 is the live, on-chain
// ERC-8004 identity the whole live data path reads (followersOf / getSummary / performance / ownerOf /
// getAgentWallet). Pinned as a BigInt literal so every read passes the uint256 verbatim — never a JS
// number (precision-safe, no 2^53 surprises).
export const SEQUA_AGENT_ID = 147n;

// The string id the merged "real" agent uses inside the app's AGENTS[]/AGENT_BY_ID map. Distinct from
// the numeric on-chain agentId — this is the routing key the UI navigates with (openAgent("sequa")).
export const SEQUA_AGENT_KEY = 'sequa';
