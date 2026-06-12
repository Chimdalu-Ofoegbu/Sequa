// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script, console2} from "forge-std/Script.sol";
import {SequaExecutor} from "../src/SequaExecutor.sol";
import {SequaConstants} from "../src/config/SequaConstants.sol";

/// @title DeploySequaExecutor
/// @notice Deploys the non-custodial mirror executor (REQ-03 / DEC-003) to Mantle Sepolia and
///         configures its trust controls in the SAME broadcast: relayer allowlisted (D-52),
///         per-token amountIn ceilings set (D-59), and the informational max-slippage ceiling set
///         (D-54). The router is constructor-pinned to the self-deployed canonical Uniswap V3 fork
///         (D-43) — NEVER the dead FusionX router (codesize 0 on chain 5003, RESEARCH Pitfall 1).
/// @dev Reads DEPLOYER_PRIVATE_KEY (broadcasts + becomes owner via Ownable(msg.sender)) and
///      RELAYER_ADDRESS (the dedicated throwaway relayer EOA, D-53, allowlisted at deploy). The
///      printed `SequaExecutor:` address is the write-back source consumed by persistSequaExecutor.ts.
///      Run:
///        forge script script/DeploySequaExecutor.s.sol:DeploySequaExecutor \
///          --rpc-url mantle_sepolia --broadcast
///      Simulate first WITHOUT --broadcast to catch script bugs before spending gas — confirm it
///      pins router 0x3b8e…c1E0 and runs the 6 owner-setup calls without revert.
contract DeploySequaExecutor is Script {
    // ---- Router pin (D-43 / DEC-001) ----
    // The LIVE Phase-1 trading venue: the self-deployed canonical Uniswap V3 fork SwapRouter
    // (== addresses.json venue.swapRouter). NEVER the dead docs-pinned router (codesize 0 on chain
    // 5003, D-43) — only SequaConstants.UNIV3_SWAP_ROUTER_SEPOLIA is the live venue.
    address internal constant ROUTER = SequaConstants.UNIV3_SWAP_ROUTER_SEPOLIA; // 0x3b8e…c1E0

    // ---- The 4 traded tokens (D-18 Sepolia mocks) — ceiling targets ----
    address internal constant USDC = SequaConstants.USDC_SEPOLIA; // mUSDC, 6 dec (BUY input)
    address internal constant WMNT = SequaConstants.WMNT_SEPOLIA; // mWMNT, 18 dec (SELL input)
    address internal constant METH = SequaConstants.METH_SEPOLIA; // mMETH, 18 dec (SELL input)
    address internal constant WETH = SequaConstants.WETH_SEPOLIA; // mWETH, 18 dec (SELL input)

    // ---- Per-token amountIn ceilings (D-59 layer-2; demo-small, 02-RESEARCH Open Q2) ----
    // The ceiling bounds a compromised relayer's PER-TRADE draw on each input token. Sized
    // comfortably above the largest expected demo mirror (the source's BUY/SELL sizes are ~2.5–3.3k
    // USDC, D-07; the seeded WMNT pool is ~5k-USDC deep and the mETH/WETH pools ~25k, addresses.json)
    // yet small enough that a rogue relayer cannot drain a follower in one trade.
    //   USDC is the BUY input → 500 mUSDC cap (covers one demo BUY with headroom; 6 dec).
    //   The 18-dec tokens are SELL inputs → caps sized to ~one demo position at D-20 prices:
    //     WMNT @ $0.60  → 1000 mWMNT  ≈ $600 notional
    //     mETH @ $3200  → 1 mMETH     ≈ $3200 notional
    //     WETH @ $3200  → 1 mWETH     ≈ $3200 notional
    uint256 internal constant USDC_CEILING = 500e6; // 500 mUSDC (6 dec)
    uint256 internal constant WMNT_CEILING = 1_000e18; // 1,000 mWMNT (18 dec)
    uint256 internal constant METH_CEILING = 1e18; // 1 mMETH (18 dec)
    uint256 internal constant WETH_CEILING = 1e18; // 1 mWETH (18 dec)

    // ---- Slippage ceiling (D-54 / A6 defense-in-depth) ----
    // Informational owner cap (the engine supplies the real minAmountOut to the router). 100 bps = 1%.
    uint16 internal constant MAX_SLIPPAGE_BPS = 100; // 1.00%

    function run() external {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address relayer = vm.envAddress("RELAYER_ADDRESS");

        vm.startBroadcast(deployerKey);

        SequaExecutor executor = new SequaExecutor(ROUTER); // router pinned (D-43 — UniV3-fork only)
        executor.setRelayer(relayer, true); // D-52 allowlist the relayer at deploy
        executor.setPerTokenCeiling(USDC, USDC_CEILING); // D-59 (demo-small)
        executor.setPerTokenCeiling(WMNT, WMNT_CEILING);
        executor.setPerTokenCeiling(METH, METH_CEILING);
        executor.setPerTokenCeiling(WETH, WETH_CEILING);
        executor.setMaxSlippageBps(MAX_SLIPPAGE_BPS); // D-54

        vm.stopBroadcast();

        console2.log("SequaExecutor:", address(executor)); // <-- write-back source (persistSequaExecutor.ts)
        console2.log("Router (pinned):", executor.router());
        console2.log("Relayer (allowlisted):", relayer);
    }
}
