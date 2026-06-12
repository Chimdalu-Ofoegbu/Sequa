// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ITradeExecutor} from "./interfaces/ITradeExecutor.sol";

/// @title ISwapRouter
/// @notice Minimal surface of the live original Uniswap V3 SwapRouter (selector 0x414bf389).
/// @dev The 8-field `ExactInputSingleParams` struct WITH `deadline`, copied VERBATIM (field
///      order + types) from lib/v3-periphery/contracts/interfaces/ISwapRouter.sol. This is NOT
///      SwapRouter02 (whose struct drops `deadline` and carries a different selector — the D-43
///      anti-pattern / Pitfall 1). The
///      executor MUST build the deadline-bearing struct or the ABI selector would mismatch the
///      live router. An inline minimal interface avoids a heavy v3-periphery import (solc 0.7.6).
interface ISwapRouter {
    struct ExactInputSingleParams {
        address tokenIn;
        address tokenOut;
        uint24 fee;
        address recipient;
        uint256 deadline;
        uint256 amountIn;
        uint256 amountOutMinimum;
        uint160 sqrtPriceLimitX96;
    }

    function exactInputSingle(ExactInputSingleParams calldata params)
        external
        payable
        returns (uint256 amountOut);
}

/// @title SequaExecutor
/// @notice Non-custodial scoped-allowance mirror executor (REQ-03 / DEC-003).
/// @dev Pulls exactly `amountIn` of the input token from the follower (who pre-approved per D-63),
///      routes a single-hop swap through the constructor-pinned UniV3-fork router, and sends the
///      output DIRECTLY to the follower (`recipient = follower`) — so the executor never holds value
///      across transactions (the non-custodial invariant). Mirrors the project's Solidity style
///      (src/SourceRegistry.sol): OZ v5 imports, `Ownable(msg.sender)` ctor, event-then-error
///      declaration order, owner-gated mutators.
///      Enforced controls:
///        D-52 onlyRelayer rotatable allowlist  — the contract IS the trust boundary
///        D-58 whenNotPaused kill switch         — owner trips + clears; follower self-revoke unaffected
///        D-59 per-token amountIn ceiling        — bounds a compromised relayer's per-trade draw
///        D-43 immutable constructor-pinned router — never the dead FusionX router (codesize 0)
///      Threat map (02-RESEARCH § STRIDE): T-02-01..T-02-08.
contract SequaExecutor is ITradeExecutor, Ownable, ReentrancyGuard, Pausable {
    using SafeERC20 for IERC20;

    /// @notice The constructor-pinned UniV3-fork router (D-43/DEC-001) — never the dead FusionX router.
    address public immutable router;
    /// @notice D-52 rotatable relayer allowlist; only allowlisted callers may move follower funds.
    mapping(address => bool) public isRelayer;
    /// @notice D-59 layer-2 owner ceiling on per-trade amountIn (raw token units; 0 = unset → no ceiling).
    mapping(address => uint256) public perTokenCeiling;
    /// @notice D-54 defense-in-depth slippage ceiling (informational; the engine supplies minAmountOut).
    uint16 public maxSlippageBps;

    error NotRelayer(address caller);
    error AmountExceedsCeiling(address token, uint256 amountIn, uint256 ceiling);

    event TradeMirrored(
        address indexed follower,
        address indexed tokenIn,
        address indexed tokenOut,
        uint256 amountIn,
        uint256 amountOut
    );
    event RelayerSet(address indexed relayer, bool allowed);

    /// @dev Pins the router immutably at deploy (D-43); sets owner == deployer via OZ Ownable.
    constructor(address router_) Ownable(msg.sender) {
        router = router_;
    }

    /// @dev D-52 relayer gate — reverts NotRelayer(caller) for any non-allowlisted caller.
    modifier onlyRelayer() {
        if (!isRelayer[msg.sender]) revert NotRelayer(msg.sender);
        _;
    }

    /// @notice Owner adds/removes a relayer from the allowlist (D-52); logged on every change.
    function setRelayer(address relayer, bool allowed) external onlyOwner {
        isRelayer[relayer] = allowed;
        emit RelayerSet(relayer, allowed);
    }

    /// @notice Owner sets the per-token per-trade amountIn ceiling (D-59); 0 disables the ceiling.
    function setPerTokenCeiling(address token, uint256 ceiling) external onlyOwner {
        perTokenCeiling[token] = ceiling;
    }

    /// @notice Owner sets the informational max-slippage ceiling (D-54 defense-in-depth).
    function setMaxSlippageBps(uint16 bps) external onlyOwner {
        maxSlippageBps = bps;
    }

    /// @notice Emergency stop — OZ _pause() (D-58 trip). Satisfies ITradeExecutor.kill().
    function kill() external override onlyOwner {
        _pause();
    }

    /// @notice Owner-only clear of the kill switch — OZ _unpause() (D-58).
    function unkill() external onlyOwner {
        _unpause();
    }

    /// @inheritdoc ITradeExecutor
    /// @dev signal = abi.encode(tokenIn, tokenOut, amountIn, minAmountOut, fee) — the D-07 5-field
    ///      tuple (the SAME shape reconcile-shared.ts SIGNAL_TUPLE_PARAMS encodes), NEVER the 8-field
    ///      router struct. Strict CEI: ceiling check → transferFrom/approve/swap interactions;
    ///      nonReentrant is belt-and-suspenders.
    function executeTrade(address follower, bytes calldata signal)
        external
        override
        nonReentrant
        whenNotPaused
        onlyRelayer
    {
        (address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut, uint24 fee) =
            abi.decode(signal, (address, address, uint256, uint256, uint24));

        // ---- CHECKS (CEI) ----
        uint256 ceiling = perTokenCeiling[tokenIn];
        if (ceiling != 0 && amountIn > ceiling) {
            revert AmountExceedsCeiling(tokenIn, amountIn, ceiling); // D-59 layer-2
        }

        // ---- INTERACTIONS ----
        // Pull exactly amountIn from the follower (requires follower's approve(executor, cap) — D-63).
        IERC20(tokenIn).safeTransferFrom(follower, address(this), amountIn);
        // Transient, exact-amount approval to the pinned router only (approve-race-safe; NOT the
        // OZ-v5-removed safeApprove). Exact amount means the router pulls all of it → no residual.
        IERC20(tokenIn).forceApprove(router, amountIn);

        ISwapRouter.ExactInputSingleParams memory p = ISwapRouter.ExactInputSingleParams({
            tokenIn: tokenIn,
            tokenOut: tokenOut,
            fee: fee,
            recipient: follower, // <<< the load-bearing non-custodial line (REQ-03)
            deadline: block.timestamp, // <<< REQUIRED — original SwapRouter (selector 0x414bf389), Pitfall 1
            amountIn: amountIn,
            amountOutMinimum: minAmountOut, // slippage floor enforced by the router (D-54)
            sqrtPriceLimitX96: 0
        });
        uint256 amountOut = ISwapRouter(router).exactInputSingle(p);

        emit TradeMirrored(follower, tokenIn, tokenOut, amountIn, amountOut);
    }
}
