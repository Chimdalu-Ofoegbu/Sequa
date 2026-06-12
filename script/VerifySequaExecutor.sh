#!/usr/bin/env bash
# Verify SequaExecutor on Mantle Sepolia Explorer (D-43 / Pitfall 7).
# Usage: set -a; source .env; set +a; bash script/VerifySequaExecutor.sh
# Reads the deployed executor address from deployments/sepolia.json (.contracts.sequaExecutor.address,
# written by persistSequaExecutor.ts after the broadcast). Reads MANTLESCAN_API_KEY from env.
# Mirrors VerifyPhase1.sh: Etherscan V2 chainid=5003 endpoint, solc 0.8.28, constructor-args via
# cast abi-encode (the single `address router` arg — must byte-match the on-chain bytecode).

set -euo pipefail

if [ -z "${MANTLESCAN_API_KEY:-}" ]; then
  echo "MANTLESCAN_API_KEY not set; run \`set -a; source .env; set +a\` first." >&2
  exit 1
fi

# Etherscan V2 unified endpoint with chainid in the URL (RESEARCH Pitfall 4/7 / foundry.toml).
VERIFIER_URL="https://api.etherscan.io/v2/api?chainid=5003"

j() { jq -r "$1" deployments/sepolia.json | tr -d '\r'; }

EXECUTOR=$(j '.contracts.sequaExecutor.address')
ROUTER=$(j '.contracts.swapRouter.address') # the constructor arg — the live UniV3-fork router (D-43)

if [ -z "${EXECUTOR}" ] || [ "${EXECUTOR}" = "null" ]; then
  echo "deployments/sepolia.json has no .contracts.sequaExecutor.address — run the deploy + persistSequaExecutor.ts first." >&2
  exit 1
fi

echo "Verifying SequaExecutor at ${EXECUTOR} (router constructor arg ${ROUTER})..."

# auto_detect_solc resolves SequaExecutor's `^0.8.20` pragma to the highest installed 0.8.x
# (0.8.28 here), which is what was DEPLOYED — verify against that exact version or the bytecode
# won't match. (foundry.toml no longer hard-pins solc, so we pass it explicitly.)
forge verify-contract "${EXECUTOR}" src/SequaExecutor.sol:SequaExecutor \
  --chain 5003 --verifier etherscan --verifier-url "${VERIFIER_URL}" \
  --etherscan-api-key "${MANTLESCAN_API_KEY}" \
  --compiler-version "0.8.28" \
  --constructor-args "$(cast abi-encode 'constructor(address)' "${ROUTER}")" \
  --watch

echo "Verification submitted. Confirm https://sepolia.mantlescan.xyz/address/${EXECUTOR}#code renders"
echo "'Contract Source Code Verified', then set deployments/sepolia.json .contracts.sequaExecutor.verified=true."
