/**
 * Resolve market 0 (owner only). Use after deploy + seed when closing the market.
 * Set HYDRA_MANAGER_ADDRESS in .env.
 *
 * Resolve with YES winning:  npx hardhat run scripts/resolveMarket.js --network polygon
 * Resolve with NO winning:   RESOLVE_YES=0 npx hardhat run scripts/resolveMarket.js --network polygon
 */

require("dotenv").config();

function getManagerAddress() {
  const addr = process.env.HYDRA_MANAGER_ADDRESS;
  if (!addr) throw new Error("Set HYDRA_MANAGER_ADDRESS in .env");
  return addr;
}

async function main() {
  const outcomeYes = process.env.RESOLVE_YES !== "0" && process.env.RESOLVE_YES !== "false";
  const managerAddress = getManagerAddress();
  const [signer] = await ethers.getSigners();

  console.log("Resolver (must be owner):", signer.address);
  console.log("Manager:", managerAddress);
  console.log("Resolving market 0 with outcome YES =", outcomeYes);

  const manager = await ethers.getContractAt("BinaryMarketManager", managerAddress);
  const tx = await manager.resolveMarket(0, outcomeYes);
  await tx.wait();
  console.log("Resolved. Tx:", tx.hash);
  console.log("Users can now redeem winning tokens in the bot (Redeem button in POOL).");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
