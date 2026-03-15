/**
 * Deploy Hydra contracts on Polygon (or testnet). Use real USDC or deploy mock.
 *
 * Polygon with real USDC:
 *   Set COLLATERAL_ADDRESS to USDC.e on Polygon (0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174)
 *   npx hardhat run scripts/deployHydra.js --network polygon
 *
 * Polygon Amoy testnet (mock): omit COLLATERAL_ADDRESS to deploy MockERC20
 *   npx hardhat run scripts/deployHydra.js --network polygon_amoy
 *
 * Set PRIVATE_KEY in .env (and RPC_URL for polygon if needed).
 */

require("dotenv").config();

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying from:", deployer.address);

  let collateral;
  const existingCollateral = process.env.COLLATERAL_ADDRESS || process.env.USDC_ADDRESS;
  if (existingCollateral) {
    console.log("Using existing collateral at:", existingCollateral);
    const ERC20 = await ethers.getContractFactory("MockERC20"); // ABI compatible for address
    collateral = { target: existingCollateral, getAddress: () => existingCollateral };
  } else {
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    collateral = await MockERC20.deploy("Mock USDC", "mUSDC", 6);
    await collateral.waitForDeployment();
  }
  const collateralAddress = typeof collateral.target === "string" ? collateral.target : (await collateral.getAddress?.()) || collateral.target;

  const OutcomeToken = await ethers.getContractFactory("OutcomeToken");
  const outcomeToken = await OutcomeToken.deploy("ipfs://hydra/");
  await outcomeToken.waitForDeployment();

  const LiquidityPool = await ethers.getContractFactory("LiquidityPool");
  const pool = await LiquidityPool.deploy(collateralAddress);
  await pool.waitForDeployment();

  const BinaryMarketManager = await ethers.getContractFactory("BinaryMarketManager");
  const manager = await BinaryMarketManager.deploy(pool.target, outcomeToken.target);
  await manager.waitForDeployment();

  await outcomeToken.setManager(manager.target);
  await pool.setMarketManager(manager.target);

  console.log("\n--- Deployed addresses (these are contract addresses, NOT private keys) ---");
  console.log("  COLLATERAL (token):  ", collateralAddress);
  console.log("  POOL (LiquidityPool):", pool.target);
  console.log("  OUTCOME_TOKEN:       ", outcomeToken.target);
  console.log("  MANAGER:             ", manager.target);

  console.log("\n--- For your Telegram bot .env ---");
  console.log("HYDRA_MANAGER_ADDRESS=" + manager.target);
  console.log("RPC_URL=<Polygon RPC, e.g. https://polygon-rpc.com>");
  console.log("\nNext: Copy HYDRA_MANAGER_ADDRESS and RPC_URL into .env. Then run seed script if using new deployment (skip mint for real USDC).");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
