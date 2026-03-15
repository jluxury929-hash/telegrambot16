/**
 * Fund the pool and run a full flow: add liquidity → create market → buy YES/NO → resolve → redeem → LP withdraw.
 * Logs balances at each step so you can verify LP tokens, YES/NO tokens, and all fund flows.
 *
 * Run: npx hardhat run scripts/fundAndTestFlow.js
 * (uses default Hardhat in-process network)
 */

const one = 1_000_000n; // 1 USDC (6 decimals)

function fmt(n) {
  return n.toString();
}

async function main() {
  const [deployer, lp, trader] = await ethers.getSigners();
  console.log("\n=== Deployer:", deployer.address);
  console.log("=== LP (funds pool):", lp.address);
  console.log("=== Trader (buys YES/NO):", trader.address);

  // --- Deploy ---
  console.log("\n--- 1. Deploy contracts ---");
  const MockERC20 = await ethers.getContractFactory("MockERC20");
  const collateral = await MockERC20.deploy("Mock USDC", "mUSDC", 6);
  await collateral.waitForDeployment();

  const OutcomeToken = await ethers.getContractFactory("OutcomeToken");
  const outcomeToken = await OutcomeToken.deploy("ipfs://hydra/");
  await outcomeToken.waitForDeployment();

  const LiquidityPool = await ethers.getContractFactory("LiquidityPool");
  const pool = await LiquidityPool.deploy(collateral.target);
  await pool.waitForDeployment();

  const BinaryMarketManager = await ethers.getContractFactory("BinaryMarketManager");
  const manager = await BinaryMarketManager.deploy(pool.target, outcomeToken.target);
  await manager.waitForDeployment();

  await outcomeToken.setManager(manager.target);
  await pool.setMarketManager(manager.target);
  console.log("  Collateral:", collateral.target);
  console.log("  Pool:", pool.target);
  console.log("  OutcomeToken:", outcomeToken.target);
  console.log("  Manager:", manager.target);

  // --- Fund accounts ---
  console.log("\n--- 2. Mint collateral to LP and Trader ---");
  await collateral.mint(lp.address, 100_000n * one);
  await collateral.mint(trader.address, 10_000n * one);
  console.log("  LP collateral balance:", fmt(await collateral.balanceOf(lp.address)));
  console.log("  Trader collateral balance:", fmt(await collateral.balanceOf(trader.address)));

  // --- Add liquidity (LP funds the pool) ---
  console.log("\n--- 3. LP adds liquidity (fund the pool) ---");
  const addAmount = 20_000n * one;
  await collateral.connect(lp).approve(pool.target, addAmount);
  const sharesMinted = await pool.connect(lp).addLiquidity.staticCall(addAmount);
  await pool.connect(lp).addLiquidity(addAmount);

  const poolCollateralAfterAdd = await collateral.balanceOf(pool.target);
  const lpShares = await pool.balanceOf(lp.address);
  const poolTotalSupply = await pool.totalSupply();

  console.log("  Collateral sent to pool:", fmt(addAmount));
  console.log("  Pool collateral balance:", fmt(poolCollateralAfterAdd));
  console.log("  LP shares minted (HLP):", fmt(sharesMinted));
  console.log("  LP HLP balance:", fmt(lpShares));
  console.log("  Pool totalSupply (HLP):", fmt(poolTotalSupply));
  if (poolCollateralAfterAdd !== addAmount || lpShares !== sharesMinted) {
    throw new Error("LP flow: pool should hold added collateral and LP should have shares");
  }

  // --- Create market ---
  console.log("\n--- 4. Create binary market ---");
  const b = 5_000n * one;
  const tx = await manager.connect(deployer).createMarket(b);
  const receipt = await tx.wait();
  const marketId = 0;
  const yesId = 0;
  const noId = 1;
  console.log("  Market ID:", marketId);
  console.log("  b (liquidity param):", fmt(b));
  console.log("  YES token id:", yesId, "| NO token id:", noId);

  const p0 = await manager.getImpliedPriceYes(marketId);
  console.log("  Implied YES price (1e18):", fmt(p0));

  // --- Trader buys YES ---
  console.log("\n--- 5. Trader buys YES ---");
  const buyYesCollateral = 500n * one;
  const traderCollBeforeYes = await collateral.balanceOf(trader.address);
  const poolCollBeforeYes = await collateral.balanceOf(pool.target);

  await collateral.connect(trader).approve(manager.target, buyYesCollateral);
  const tokensYesOut = await manager.connect(trader).buyYes.staticCall(marketId, buyYesCollateral, 0);
  await manager.connect(trader).buyYes(marketId, buyYesCollateral, 0);

  const traderCollAfterYes = await collateral.balanceOf(trader.address);
  const poolCollAfterYes = await collateral.balanceOf(pool.target);
  const traderYesBalance = await outcomeToken.balanceOf(trader.address, yesId);
  const mAfterYes = await manager.markets(marketId);

  console.log("  Collateral spent by trader:", fmt(buyYesCollateral));
  console.log("  Trader collateral before:", fmt(traderCollBeforeYes), "-> after:", fmt(traderCollAfterYes));
  console.log("  Pool collateral before:", fmt(poolCollBeforeYes), "-> after:", fmt(poolCollAfterYes));
  console.log("  YES tokens minted to trader:", fmt(tokensYesOut));
  console.log("  Trader YES token balance:", fmt(traderYesBalance));
  console.log("  Market qYes:", fmt(mAfterYes.qYes), "| qNo:", fmt(mAfterYes.qNo));

  if (poolCollAfterYes !== poolCollBeforeYes + buyYesCollateral) {
    throw new Error("Pool should receive buyYes collateral");
  }
  if (traderYesBalance !== tokensYesOut) {
    throw new Error("Trader should hold minted YES tokens");
  }

  const p1 = await manager.getImpliedPriceYes(marketId);
  console.log("  Implied YES price after buy YES:", fmt(p1));

  // --- Trader buys NO ---
  console.log("\n--- 6. Trader buys NO ---");
  const buyNoCollateral = 200n * one;
  const poolCollBeforeNo = await collateral.balanceOf(pool.target);

  await collateral.connect(trader).approve(manager.target, buyNoCollateral);
  const tokensNoOut = await manager.connect(trader).buyNo.staticCall(marketId, buyNoCollateral, 0);
  await manager.connect(trader).buyNo(marketId, buyNoCollateral, 0);

  const poolCollAfterNo = await collateral.balanceOf(pool.target);
  const traderNoBalance = await outcomeToken.balanceOf(trader.address, noId);
  const mAfterNo = await manager.markets(marketId);

  console.log("  Collateral spent by trader:", fmt(buyNoCollateral));
  console.log("  Pool collateral before:", fmt(poolCollBeforeNo), "-> after:", fmt(poolCollAfterNo));
  console.log("  NO tokens minted to trader:", fmt(tokensNoOut));
  console.log("  Trader NO token balance:", fmt(traderNoBalance));
  console.log("  Market qYes:", fmt(mAfterNo.qYes), "| qNo:", fmt(mAfterNo.qNo));

  if (poolCollAfterNo !== poolCollBeforeNo + buyNoCollateral) {
    throw new Error("Pool should receive buyNo collateral");
  }

  const p2 = await manager.getImpliedPriceYes(marketId);
  console.log("  Implied YES price after buy NO:", fmt(p2));

  // --- Resolve: YES wins ---
  console.log("\n--- 7. Resolve market (YES wins) ---");
  await manager.connect(deployer).resolveMarket(marketId, true);
  const mResolved = await manager.markets(marketId);
  console.log("  Resolved:", mResolved.resolved, "| outcomeYes:", mResolved.outcomeYes);

  // --- Trader redeems YES (winning) tokens ---
  console.log("\n--- 8. Trader redeems YES (winning) tokens ---");
  const redeemAmount = traderYesBalance;
  const poolCollBeforeRedeem = await collateral.balanceOf(pool.target);
  const traderCollBeforeRedeem = await collateral.balanceOf(trader.address);

  await manager.connect(trader).redeem(marketId, redeemAmount);

  const poolCollAfterRedeem = await collateral.balanceOf(pool.target);
  const traderCollAfterRedeem = await collateral.balanceOf(trader.address);
  const traderYesAfterRedeem = await outcomeToken.balanceOf(trader.address, yesId);

  console.log("  YES tokens redeemed (burned):", fmt(redeemAmount));
  console.log("  Pool collateral before:", fmt(poolCollBeforeRedeem), "-> after:", fmt(poolCollAfterRedeem));
  console.log("  Trader collateral before:", fmt(traderCollBeforeRedeem), "-> after:", fmt(traderCollAfterRedeem));
  console.log("  Trader YES balance after redeem:", fmt(traderYesAfterRedeem));

  if (poolCollAfterRedeem !== poolCollBeforeRedeem - redeemAmount) {
    throw new Error("Pool should decrease by redeem amount");
  }
  if (traderCollAfterRedeem !== traderCollBeforeRedeem + redeemAmount) {
    throw new Error("Trader should receive redeem amount from pool");
  }
  if (traderYesAfterRedeem !== 0n) {
    throw new Error("Redeemed YES tokens should be burned");
  }

  // --- LP withdraw (remove liquidity) ---
  console.log("\n--- 9. LP withdraws liquidity (burns HLP, receives collateral) ---");
  const lpHlpBeforeWithdraw = await pool.balanceOf(lp.address);
  const lpCollBeforeWithdraw = await collateral.balanceOf(lp.address);
  const poolCollBeforeWithdraw = await collateral.balanceOf(pool.target);
  const poolSupplyBeforeWithdraw = await pool.totalSupply();

  const withdrawShares = lpHlpBeforeWithdraw / 2n; // withdraw half of LP's HLP
  const amountOut = await pool.connect(lp).removeLiquidity.staticCall(withdrawShares);
  await pool.connect(lp).removeLiquidity(withdrawShares);

  const lpHlpAfterWithdraw = await pool.balanceOf(lp.address);
  const lpCollAfterWithdraw = await collateral.balanceOf(lp.address);
  const poolCollAfterWithdraw = await collateral.balanceOf(pool.target);
  const poolSupplyAfterWithdraw = await pool.totalSupply();

  console.log("  HLP shares burned:", fmt(withdrawShares));
  console.log("  Collateral returned to LP:", fmt(amountOut));
  console.log("  LP HLP before:", fmt(lpHlpBeforeWithdraw), "-> after:", fmt(lpHlpAfterWithdraw));
  console.log("  LP collateral before:", fmt(lpCollBeforeWithdraw), "-> after:", fmt(lpCollAfterWithdraw));
  console.log("  Pool collateral before:", fmt(poolCollBeforeWithdraw), "-> after:", fmt(poolCollAfterWithdraw));
  console.log("  Pool totalSupply (HLP) before:", fmt(poolSupplyBeforeWithdraw), "-> after:", fmt(poolSupplyAfterWithdraw));

  if (lpCollAfterWithdraw !== lpCollBeforeWithdraw + amountOut) {
    throw new Error("LP should receive collateral equal to amountOut");
  }
  if (poolCollAfterWithdraw !== poolCollBeforeWithdraw - amountOut) {
    throw new Error("Pool should decrease by amountOut");
  }
  if (lpHlpAfterWithdraw !== lpHlpBeforeWithdraw - withdrawShares) {
    throw new Error("LP HLP should decrease by withdrawShares");
  }
  if (poolSupplyAfterWithdraw !== poolSupplyBeforeWithdraw - withdrawShares) {
    throw new Error("Pool totalSupply should decrease by withdrawShares");
  }

  // --- Summary ---
  console.log("\n--- 10. Final state ---");
  console.log("  Pool collateral:", fmt(await collateral.balanceOf(pool.target)));
  console.log("  Pool totalSupply (HLP):", fmt(await pool.totalSupply()));
  console.log("  LP HLP balance:", fmt(await pool.balanceOf(lp.address)));
  console.log("  LP collateral:", fmt(await collateral.balanceOf(lp.address)));
  console.log("  Trader collateral:", fmt(await collateral.balanceOf(trader.address)));
  console.log("  Trader YES tokens:", fmt(await outcomeToken.balanceOf(trader.address, yesId)));
  console.log("  Trader NO tokens (loser, unredeemed):", fmt(await outcomeToken.balanceOf(trader.address, noId)));

  console.log("\n=== Fund flow test complete. LP add/withdraw, YES/NO tokens, and payouts verified.\n");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
