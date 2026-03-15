// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./LiquidityPool.sol";
import "./OutcomeToken.sol";
import "./LMSRMath.sol";

/**
 * @title BinaryMarketManager
 * @notice Manages binary (YES/NO) markets on top of a shared LiquidityPool.
 *         This is the core betting engine that:
 *          - Creates markets with a risk-bounded liquidity parameter `b`
 *          - Sells YES/NO exposure against the pool's collateral
 *          - Resolves markets via an oracle/admin
 *          - Pays out winners strictly from the LiquidityPool
 *
 * NOTE: LMSR pricing/cost math is intentionally encapsulated behind
 *       internal functions so it can be upgraded to a full fixed-point
 *       implementation (e.g. using ABDK) without changing the public API.
 */
contract BinaryMarketManager {
    struct Market {
        uint256 b;          // liquidity / risk parameter
        uint256 qYes;       // cumulative YES exposure
        uint256 qNo;        // cumulative NO exposure
        bool resolved;
        bool outcomeYes;    // true if YES is the winning outcome
    }

    LiquidityPool public immutable pool;
    IERC20 public immutable collateral;
    OutcomeToken public immutable outcomeToken;

    uint256 public nextMarketId;
    mapping(uint256 => Market) public markets;

    address public owner;

    event MarketCreated(uint256 indexed marketId, uint256 b);
    event MarketUpdated(uint256 indexed marketId, uint256 qYes, uint256 qNo);
    event BetPlaced(
        uint256 indexed marketId,
        address indexed trader,
        bool sideYes,
        uint256 collateralIn,
        uint256 tokensOut
    );
    event MarketResolved(uint256 indexed marketId, bool outcomeYes);
    event Redeemed(uint256 indexed marketId, address indexed user, uint256 amount);

    modifier onlyOwner() {
        require(msg.sender == owner, "BMM: not owner");
        _;
    }

    modifier onlyUnresolved(uint256 marketId) {
        require(!markets[marketId].resolved, "BMM: resolved");
        _;
    }

    constructor(
        LiquidityPool _pool,
        OutcomeToken _outcomeToken
    ) {
        require(address(_pool) != address(0), "BMM: pool zero");
        require(address(_outcomeToken) != address(0), "BMM: outcome token zero");

        pool = _pool;
        outcomeToken = _outcomeToken;
        collateral = _pool.collateral();
        owner = msg.sender;
    }

    /**
     * @notice Create a new binary market with a given liquidity parameter `b`.
     * @dev `b` should be chosen based on pool NAV and desired risk per market.
     */
    function createMarket(uint256 b) external onlyOwner returns (uint256 marketId) {
        require(b > 0, "BMM: b zero");
        marketId = nextMarketId++;

        markets[marketId] = Market({
            b: b,
            qYes: 0,
            qNo: 0,
            resolved: false,
            outcomeYes: false
        });

        emit MarketCreated(marketId, b);
    }

    /**
     * @notice Buy YES exposure for a given collateral amount.
     * @param marketId ID of the market.
     * @param collateralIn Amount of collateral user is willing to spend.
     * @param minTokensOut Slippage protection for outcome tokens.
     */
    function buyYes(
        uint256 marketId,
        uint256 collateralIn,
        uint256 minTokensOut
    )
        external
        onlyUnresolved(marketId)
        returns (uint256 tokensOut)
    {
        require(collateralIn > 0, "BMM: zero collateral");
        Market storage m = markets[marketId];

        // Use LMSRMath to determine how much YES exposure to mint for this collateral.
        tokensOut = LMSRMath.computeDeltaQForCollateral(
            m.qYes,
            m.qNo,
            m.b,
            collateralIn,
            true
        );
        require(tokensOut >= minTokensOut, "BMM: slippage");

        m.qYes += tokensOut;

        // Move collateral into the shared pool
        require(collateral.transferFrom(msg.sender, address(pool), collateralIn), "BMM: transferFrom failed");

        // Mint YES outcome tokens to user
        uint256 yesTokenId = _yesTokenId(marketId);
        outcomeToken.mint(msg.sender, yesTokenId, tokensOut);

        emit BetPlaced(marketId, msg.sender, true, collateralIn, tokensOut);
        emit MarketUpdated(marketId, m.qYes, m.qNo);
    }

    /**
     * @notice Buy NO exposure for a given collateral amount.
     */
    function buyNo(
        uint256 marketId,
        uint256 collateralIn,
        uint256 minTokensOut
    )
        external
        onlyUnresolved(marketId)
        returns (uint256 tokensOut)
    {
        require(collateralIn > 0, "BMM: zero collateral");
        Market storage m = markets[marketId];

        // Use LMSRMath to determine how much NO exposure to mint for this collateral.
        tokensOut = LMSRMath.computeDeltaQForCollateral(
            m.qYes,
            m.qNo,
            m.b,
            collateralIn,
            false
        );
        require(tokensOut >= minTokensOut, "BMM: slippage");

        m.qNo += tokensOut;

        require(collateral.transferFrom(msg.sender, address(pool), collateralIn), "BMM: transferFrom failed");

        uint256 noTokenId = _noTokenId(marketId);
        outcomeToken.mint(msg.sender, noTokenId, tokensOut);

        emit BetPlaced(marketId, msg.sender, false, collateralIn, tokensOut);
        emit MarketUpdated(marketId, m.qYes, m.qNo);
    }

    /**
     * @notice Resolve a market with the winning outcome.
     * @dev In v1 this is owner-only; later can be wired to an oracle.
     */
    function resolveMarket(uint256 marketId, bool outcomeYes_) external onlyOwner onlyUnresolved(marketId) {
        Market storage m = markets[marketId];
        m.resolved = true;
        m.outcomeYes = outcomeYes_;
        emit MarketResolved(marketId, outcomeYes_);
    }

    /**
     * @notice Redeem winning outcome tokens for collateral from the pool.
     * @dev 1:1 redemption for now; fees and LMSR surplus can be added later.
     */
    function redeem(uint256 marketId, uint256 amount) external {
        Market storage m = markets[marketId];
        require(m.resolved, "BMM: not resolved");
        require(amount > 0, "BMM: zero amount");

        uint256 winTokenId = m.outcomeYes ? _yesTokenId(marketId) : _noTokenId(marketId);

        // Burn winning tokens from user
        outcomeToken.burn(msg.sender, winTokenId, amount);

        // Pay out from the pool (sole payout source)
        pool.payOut(msg.sender, amount);

        emit Redeemed(marketId, msg.sender, amount);
    }

    function _yesTokenId(uint256 marketId) internal pure returns (uint256) {
        return marketId * 2;
    }

    function _noTokenId(uint256 marketId) internal pure returns (uint256) {
        return marketId * 2 + 1;
    }

    /**
     * @notice Get current implied YES price for a market, scaled by 1e18.
     * @dev Uses LMSRMath.priceYes; currently returns a neutral placeholder.
     */
    function getImpliedPriceYes(uint256 marketId) external view returns (uint256) {
        Market storage m = markets[marketId];
        return LMSRMath.priceYes(m.qYes, m.qNo, m.b);
    }
}
