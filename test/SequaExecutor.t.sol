// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test} from "forge-std/Test.sol";
import {SequaExecutor} from "../src/SequaExecutor.sol";
import {MockERC20} from "../src/mocks/MockERC20.sol";
import {MockSwapRouter} from "./mocks/MockSwapRouter.sol";

/// @title SequaExecutorTest
/// @notice Phase 2 Plan 01 — Wave-0 TDD scaffold for the REQ-03 security surface (DEC-003).
/// @dev RED BY DESIGN: imports `SequaExecutor` (lands in Plan 02-03). The suite compiles and runs
///      against a contract that does not yet exist, so it is RED until 02-03 makes it GREEN — that
///      is the correct Wave-0 state, not a failure.
///      Mirrors test/FollowRegistry.t.sol cheatcode style: labeled actors, vm.prank, the
///      selector + arg-bearing vm.expectRevert forms, and test-contract-level event re-declarations
///      for vm.expectEmit topic-matching.
///      Threat map (02-RESEARCH § STRIDE):
///        T-02-01 spoofing  → test_executeTrade_revertsForNonRelayer (MANDATORY, D-52)
///        T-02-02 custody   → test_executeTrade_succeedsForRelayer   (recipient==follower; residual==0)
///        T-02-03 elevation → test_executeTrade_revertsAboveCeiling  (D-59)
///        T-02-04 DoS       → test_executeTrade_revertsWhenPaused     (D-58; self-revoke still works)
///        T-02-05 tampering → test_executeTrade_respectsMinOut        (D-54)
///        T-02-06 tampering → test_router_isPinned                    (D-43/DEC-001)
contract SequaExecutorTest is Test {
    SequaExecutor internal executor;
    MockSwapRouter internal mockRouter;

    // usdc = the tokenIn (6-dec, mirrors mainnet USDC); wmnt = the tokenOut (18-dec).
    MockERC20 internal usdc;
    MockERC20 internal wmnt;
    MockERC20 internal weth; // a third mock so the deploy mirrors the real 3-pair token set

    address internal owner = address(this);
    address internal relayer = address(0xBEEF);
    address internal follower = address(0xF0110133);

    // The dead FusionX Sepolia router (D-43) — codesize 0 on chain 5003; the executor must NEVER pin it.
    address internal constant DEAD_FUSIONX_ROUTER = 0x8fC0B6585d73C94575555B3970D7A79c5bfc6E36;

    // The 5-field signal amount (100 USDC, 6-dec) and the demo ceiling for the happy path.
    uint256 internal constant SIGNAL_AMOUNT_IN = 100e6;
    uint256 internal constant HAPPY_CEILING = 1_000e6;

    // Re-declared at the test-contract level for vm.expectEmit topic-matching (per FollowRegistry.t.sol).
    event TradeMirrored(
        address indexed follower,
        address indexed tokenIn,
        address indexed tokenOut,
        uint256 amountIn,
        uint256 amountOut
    );
    event RelayerSet(address indexed relayer, bool allowed);

    function setUp() public {
        vm.label(owner, "owner");
        vm.label(relayer, "relayer");
        vm.label(follower, "follower");

        // Deterministic in-process router (no Sepolia fork).
        mockRouter = new MockSwapRouter();

        // 6-dec USDC (tokenIn) + 18-dec WMNT/WETH (tokenOut set), per DEC-002 decimal semantics.
        usdc = new MockERC20("Mock USDC", "mUSDC", 6);
        wmnt = new MockERC20("Mock WMNT", "mWMNT", 18);
        weth = new MockERC20("Mock WETH", "mWETH", 18);
        vm.label(address(usdc), "usdc");
        vm.label(address(wmnt), "wmnt");
        vm.label(address(weth), "weth");

        // Constructor-pins the router (D-43/DEC-001) and sets owner == address(this) via Ownable(msg.sender).
        executor = new SequaExecutor(address(mockRouter));
        vm.label(address(executor), "executor");
        vm.label(address(mockRouter), "mockRouter");

        // Fund the follower with USDC (the tokenIn the executor pulls against the scoped allowance).
        usdc.mint(follower, 10_000e6);
        // Pre-mint the tokenOut into the mock so its transfer(recipient) succeeds (deterministic output).
        wmnt.mint(address(mockRouter), 1_000_000e18);

        // Follower grants the scoped, revocable allowance the executor pulls against (DEC-003 custody model).
        vm.prank(follower);
        usdc.approve(address(executor), type(uint256).max);
    }

    /// @dev The 5-field signal tuple — the SAME shape as SIGNAL_TUPLE_PARAMS in
    ///      agent/src/chain/reconcile-shared.ts: (tokenIn, tokenOut, amountIn, minAmountOut, fee).
    ///      NEVER the 8-field router struct (that is derived at swap time inside the executor).
    function _signal() internal view returns (bytes memory) {
        return abi.encode(address(usdc), address(wmnt), SIGNAL_AMOUNT_IN, uint256(0), uint24(3000));
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-01 — MANDATORY relayer-gate negative test (D-52). Caller is address(this), NOT on allowlist.
    // ------------------------------------------------------------------------------------------------
    function test_executeTrade_revertsForNonRelayer() public {
        vm.expectRevert(abi.encodeWithSelector(SequaExecutor.NotRelayer.selector, address(this)));
        executor.executeTrade(follower, _signal()); // caller (this) is NOT a relayer → reverts (D-52)
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-02 — relayer success: output lands in the FOLLOWER wallet; executor holds NO residual (D-50/D-52).
    // ------------------------------------------------------------------------------------------------
    function test_executeTrade_succeedsForRelayer() public {
        vm.prank(owner);
        executor.setRelayer(relayer, true);
        vm.prank(owner);
        executor.setPerTokenCeiling(address(usdc), HAPPY_CEILING);

        vm.prank(relayer);
        executor.executeTrade(follower, _signal()); // authorized → settles through the pinned router

        // Output (tokenOut) landed in the follower wallet — recipient == follower (custody preserved).
        assertGt(wmnt.balanceOf(follower), 0);
        // Non-custodial invariant: the executor holds NO residual of either token after the trade.
        assertEq(usdc.balanceOf(address(executor)), 0);
        assertEq(wmnt.balanceOf(address(executor)), 0);
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-03 — per-token per-trade ceiling reverts an over-cap amountIn (D-59).
    // ------------------------------------------------------------------------------------------------
    function test_executeTrade_revertsAboveCeiling() public {
        vm.prank(owner);
        executor.setRelayer(relayer, true);
        vm.prank(owner);
        executor.setPerTokenCeiling(address(usdc), 50e6); // below the 100e6 signal amount

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(
                SequaExecutor.AmountExceedsCeiling.selector, address(usdc), SIGNAL_AMOUNT_IN, uint256(50e6)
            )
        );
        executor.executeTrade(follower, _signal());
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-04 — kill switch halts execution; the follower can STILL self-revoke while paused (D-58).
    // ------------------------------------------------------------------------------------------------
    function test_executeTrade_revertsWhenPaused() public {
        vm.prank(owner);
        executor.setRelayer(relayer, true);
        vm.prank(owner);
        executor.kill(); // OZ _pause()

        vm.prank(relayer);
        vm.expectRevert(); // paused → execution halts (DoS/trapped-funds mitigation)
        executor.executeTrade(follower, _signal());

        // Custody invariant (D-58): pause does NOT trap funds — the follower revokes independent of the executor.
        vm.prank(follower);
        usdc.approve(address(executor), 0);
        assertEq(usdc.allowance(follower, address(executor)), 0);
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-05 — slippage floor honored: an impossible minAmountOut reverts (D-54).
    // ------------------------------------------------------------------------------------------------
    function test_executeTrade_respectsMinOut() public {
        // Halve the router output so a minAmountOut == amountIn is impossible.
        mockRouter.setRate(1, 2);

        vm.prank(owner);
        executor.setRelayer(relayer, true);
        vm.prank(owner);
        executor.setPerTokenCeiling(address(usdc), HAPPY_CEILING);

        // minAmountOut = 100e6 is unreachable at half rate (output would be 50e6) → router's floor reverts.
        bytes memory signalWithHighMinOut =
            abi.encode(address(usdc), address(wmnt), SIGNAL_AMOUNT_IN, SIGNAL_AMOUNT_IN, uint24(3000));

        vm.prank(relayer);
        vm.expectRevert();
        executor.executeTrade(follower, signalWithHighMinOut);
    }

    // ------------------------------------------------------------------------------------------------
    // T-02-06 — router is constructor-pinned (D-43/DEC-001) and is NOT the dead FusionX router.
    // ------------------------------------------------------------------------------------------------
    function test_router_isPinned() public view {
        assertEq(executor.router(), address(mockRouter)); // pinned to the verified UniV3-fork router
        assertTrue(executor.router() != DEAD_FUSIONX_ROUTER); // never the dead FusionX Sepolia router
    }
}
