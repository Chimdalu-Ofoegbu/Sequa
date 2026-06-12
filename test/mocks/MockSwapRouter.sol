// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @title MockSwapRouter
/// @notice Minimal deterministic UniV3 SwapRouter mock for SequaExecutor unit tests.
/// @dev Declares the SAME 8-field `ExactInputSingleParams` struct (WITH `deadline`) as the live
///      original SwapRouter (selector 0x414bf389) — NOT SwapRouter02 (D-43 anti-pattern). The
///      executor MUST build the deadline-bearing struct; this mock proves it by requiring a live
///      deadline. It pulls `amountIn` from `msg.sender` (the executor, which pre-approved us via
///      `forceApprove(router, amountIn)`) and pushes a deterministic `amountOut` to `recipient`.
///      That routing lets tests assert `recipient == follower` (output lands in the follower wallet)
///      AND that the executor's residual token balances are ~0 (the non-custodial invariant, D-50/D-52).
contract MockSwapRouter {
    /// @dev Byte-identical field order/types to lib/v3-periphery/.../ISwapRouter.sol
    ///      `ExactInputSingleParams` (8 fields, WITH `deadline`). Keep in lockstep with the vendored
    ///      interface so the executor's struct build is exercised exactly as on the live router.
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

    // Test-settable fixed exchange rate: amountOut = amountIn * rateNum / rateDen.
    // Default 1:1 so a vanilla mirror passes; setRate(1, 2) halves output to drive the minOut revert.
    uint256 public rateNum = 1;
    uint256 public rateDen = 1;

    /// @notice Test hook to drive a deterministic non-1:1 rate (e.g. setRate(1, 2) halves output).
    function setRate(uint256 num, uint256 den) external {
        rateNum = num;
        rateDen = den;
    }

    /// @notice Deterministic stand-in for the live `exactInputSingle`.
    /// @dev Mirrors the live router's behaviour the executor depends on:
    ///      1. requires a live `deadline` (proves the executor passes one — D-43),
    ///      2. pulls `amountIn` from `msg.sender` via the executor's transient approval,
    ///      3. computes a deterministic `amountOut` and enforces the `amountOutMinimum` floor (drives D-54),
    ///      4. delivers `amountOut` of `tokenOut` to `recipient` (enables the follower-receives + non-custodial asserts).
    function exactInputSingle(ExactInputSingleParams calldata p) external returns (uint256 amountOut) {
        require(p.deadline >= block.timestamp, "deadline"); // proves the executor passes a live deadline
        // pull the input from the caller (the executor pre-approved us forceApprove(router, amountIn))
        IERC20(p.tokenIn).transferFrom(msg.sender, address(this), p.amountIn);
        amountOut = (p.amountIn * rateNum) / rateDen;
        require(amountOut >= p.amountOutMinimum, "slippage"); // lets a test drive the minOut revert
        // deterministic output → recipient (the follower). The mock must hold a pre-minted tokenOut balance.
        IERC20(p.tokenOut).transfer(p.recipient, amountOut);
    }
}
