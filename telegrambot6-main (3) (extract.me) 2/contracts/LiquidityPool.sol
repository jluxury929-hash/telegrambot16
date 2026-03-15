// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice The Hydra Liquidity Pool accepts USDC as its collateral.
/// Users deposit USDC and receive pool shares (HLP) in return.
/// The pool is NOT a USDC token contract itself; it only holds USDC.
/// "Hydra Liquidity Pool Token" (HLP) is an internal receipt/share token – it is NOT USDC.
/// @dev The collateral token address (e.g. USDC) is supplied in the constructor.

interface IERC20 {
    function totalSupply() external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
    function transfer(address recipient, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function approve(address spender, uint256 amount) external returns (bool);
    function transferFrom(address sender, address recipient, uint256 amount) external returns (bool);
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
}

contract LiquidityPool {
    /// @notice The ERC-20 token used as pool collateral (e.g., USDC)
    IERC20 public immutable collateral;

    /// @notice Receipt/share token info – represents claim over pool, NOT USDC itself
    string public name = "Hydra Liquidity Pool Share";
    string public symbol = "HLP";
    uint8 public constant decimals = 18;

    /// @notice Total outstanding pool shares (not USDC!)
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    /// @notice Address allowed to trigger payouts from the pool
    address public marketManager;

    event MarketManagerSet(address indexed manager);
    event LiquidityAdded(address indexed provider, uint256 amountIn, uint256 sharesMinted);
    event LiquidityRemoved(address indexed provider, uint256 sharesBurned, uint256 amountOut);
    event Payout(address indexed to, uint256 amount);
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);

    modifier onlyMarketManager() {
        require(msg.sender == marketManager, "LP: not manager");
        _;
    }

    /// @param _collateral Address of collateral ERC-20 token (should be USDC)
    constructor(IERC20 _collateral) {
        require(address(_collateral) != address(0), "LP: collateral zero");
        collateral = _collateral;
    }

    function setMarketManager(address _manager) external {
        require(marketManager == address(0), "LP: manager already set");
        require(_manager != address(0), "LP: manager zero");
        marketManager = _manager;
        emit MarketManagerSet(_manager);
    }

    function _mint(address to, uint256 amount) internal {
        totalSupply += amount;
        balanceOf[to] += amount;
        emit Transfer(address(0), to, amount);
    }

    function _burn(address from, uint256 amount) internal {
        require(balanceOf[from] >= amount, "LP: burn exceeds balance");
        balanceOf[from] -= amount;
        totalSupply -= amount;
        emit Transfer(from, address(0), amount);
    }

    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount;
        emit Approval(msg.sender, spender, amount);
        return true;
    }

    function transfer(address to, uint256 amount) external returns (bool) {
        return _transfer(msg.sender, to, amount);
    }

    function transferFrom(address from, address to, uint256 amount) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        require(allowed >= amount, "LP: allowance");
        if (allowed != type(uint256).max) {
            allowance[from][msg.sender] = allowed - amount;
        }
        return _transfer(from, to, amount);
    }

    function _transfer(address from, address to, uint256 amount) internal returns (bool) {
        require(to != address(0), "LP: transfer to zero");
        require(balanceOf[from] >= amount, "LP: balance");
        balanceOf[from] -= amount;
        balanceOf[to] += amount;
        emit Transfer(from, to, amount);
        return true;
    }

    /// @notice Adds USDC (or configured collateral) to the pool, minting HLP shares
    /// @param amountIn Amount of collateral token to deposit (e.g., USDC)
    /// @return sharesMinted Amount of pool shares minted to the provider

    /**
     * @notice Adds collateral (e.g., USDC) to the pool and mints HLP shares to the liquidity provider.
     * @dev 
     *  - User must approve this contract to spend at least `amountIn` collateral before calling.
     *  - If this is the first deposit (no shares exist or pool is empty), user receives 1:1 shares to collateral.
     *  - For subsequent deposits, user receives a proportional number of shares based on current pool ratio.
     * @param amountIn Amount of collateral token to deposit in the pool.
     * @return sharesMinted Amount of pool shares minted to the provider.
     */
    function addLiquidity(uint256 amountIn) external returns (uint256 sharesMinted) {
        require(amountIn > 0, "LP: zero amount");
        uint256 poolBalance = collateral.balanceOf(address(this));
        // Transfer the user's collateral into the pool
        require(collateral.transferFrom(msg.sender, address(this), amountIn), "LP: transferFrom failed");

        if (totalSupply == 0 || poolBalance == 0) {
            // If it's the first deposit, mint 1:1 shares to collateral
            sharesMinted = amountIn;
        } else {
            // Otherwise, mint shares that preserve the user's fractional ownership of pool
            sharesMinted = (amountIn * totalSupply) / poolBalance;
        }

        _mint(msg.sender, sharesMinted);
        emit LiquidityAdded(msg.sender, amountIn, sharesMinted);
    }

    /**
     * @notice Burns pool shares to withdraw collateral (e.g., USDC) from the pool.
     * @dev
     *  - User must have at least `shareAmount` in HLP shares.
     *  - Collateral returned is proportional to user's share of pool.
     *  - Shares are burned, decreasing total pool ownership.
     * @param shareAmount Number of HLP shares to redeem.
     * @return amountOut Amount of collateral returned to the user.
     */
    function removeLiquidity(uint256 shareAmount) external returns (uint256 amountOut) {
        require(shareAmount > 0, "LP: zero shares");
        require(balanceOf[msg.sender] >= shareAmount, "LP: insufficient shares");

        uint256 poolBalance = collateral.balanceOf(address(this));
        require(poolBalance > 0, "LP: empty pool");

        // Calculate how much collateral to return for the redeemed shares
        amountOut = (poolBalance * shareAmount) / totalSupply;
        _burn(msg.sender, shareAmount);

        require(collateral.transfer(msg.sender, amountOut), "LP: transfer failed");
        emit LiquidityRemoved(msg.sender, shareAmount, amountOut);
    }

    /// @notice Pays out collateral to a user (restricted to marketManager)
    function payOut(address to, uint256 amount) external onlyMarketManager {
        require(to != address(0), "LP: payout to zero");
        require(amount > 0, "LP: zero payout");
        require(collateral.transfer(to, amount), "LP: payout transfer failed");
        emit Payout(to, amount);
    }
}
