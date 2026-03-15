/**
 * Seed the Hydra deployment: add liquidity and create market 0.
 * Use after deployHydra.js on Polygon (or testnet).
 *
 * Manager: set HYDRA_MANAGER_ADDRESS in .env.
 * Real USDC (Polygon): set SKIP_MINT=1 — deployer must already hold USDC to add.
 * Mock (testnet): omit SKIP_MINT to mint mock collateral then add liquidity.
 *
 * Run: npx hardhat run scripts/seedPoolForBot.js --network polygon
 *      (or --network polygon_amoy for testnet)
 */

require("dotenv").config();

const one = 1_000_000n; // 1 USDC (6 decimals)
const SKIP_MINT = process.env.SKIP_MINT === "1" || process.env.SKIP_MINT === "true";

function getManagerAddress() {
  const addr = process.env.HYDRA_MANAGER_ADDRESS;
  if (!addr) throw new Error("Set HYDRA_MANAGER_ADDRESS in .env");
  return addr;
}

// Minimal ERC20 ABI for approve/balanceOf (real USDC)
const ERC20_ABI = [
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address account) view returns (uint256)",
];

async function main() {
  const [deployer] = await ethers.getSigners();
  const managerAddress = getManagerAddress();

  console.log("Seeder (deployer):", deployer.address);
  console.log("Manager:", managerAddress);
  if (SKIP_MINT) console.log("SKIP_MINT=1: using real USDC (no mint). Ensure deployer has USDC.");

  const manager = await ethers.getContractAt("BinaryMarketManager", managerAddress);
  const poolAddress = await manager.pool();
  const collateralAddress = await manager.collateral();

  const pool = await ethers.getContractAt("LiquidityPool", poolAddress);
  const collateral = await ethers.getContractAt(ERC20_ABI, collateralAddress);

  if (!SKIP_MINT) {
    try {
      const mockCollateral = await ethers.getContractAt("MockERC20", collateralAddress);
      const mintAmount = 100_000n * one;
      await (await mockCollateral.mint(deployer.address, mintAmount)).wait();
      console.log("Minted", mintAmount.toString(), "to", deployer.address);
    } catch (e) {
      console.error("Mint failed (collateral may be real USDC). Set SKIP_MINT=1 and fund deployer with USDC.");
      throw e;
    }
  } else {
    const bal = await collateral.balanceOf(deployer.address);
    console.log("Deployer collateral balance:", bal.toString());
    if (bal === 0n) throw new Error("Deployer has 0 USDC. Fund the deployer wallet with USDC first.");
  }

  const addAmount = 20_000n * one;
  await (await collateral.approve(poolAddress, addAmount)).wait();
  await (await pool.addLiquidity(addAmount)).wait();
  console.log("Added liquidity:", addAmount.toString());

  const b = 5_000n * one;
  await (await manager.createMarket(b)).wait();
  console.log("Created market 0 with b =", b.toString());

  const poolBal = await collateral.balanceOf(poolAddress);
  const priceYes = await manager.getImpliedPriceYes(0);
  console.log("\nPool collateral:", poolBal.toString());
  console.log("Implied YES (1e18):", priceYes.toString());
  console.log("\nSet in .env: HYDRA_MANAGER_ADDRESS=" + managerAddress);
  console.log("Run the Telegram bot (main.py) with RPC_URL pointing to Polygon. Use POOL to bet and VAULT to see USDC.");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
