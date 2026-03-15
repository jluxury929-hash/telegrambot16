const { expect } = require("chai");

describe("LMSR pricing behavior", function () {
  let collateral, pool, outcomeToken, manager, owner, lp, trader;
  const one = 1_000_000n;

  beforeEach(async function () {
    [owner, lp, trader] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    collateral = await MockERC20.deploy("Mock USDC", "mUSDC", 6);
    const OutcomeToken = await ethers.getContractFactory("OutcomeToken");
    outcomeToken = await OutcomeToken.deploy("ipfs://base/");
    const LiquidityPool = await ethers.getContractFactory("LiquidityPool");
    pool = await LiquidityPool.deploy(collateral.target);
    const BinaryMarketManager = await ethers.getContractFactory("BinaryMarketManager");
    manager = await BinaryMarketManager.deploy(pool.target, outcomeToken.target);
    await outcomeToken.setManager(manager.target);
    await pool.setMarketManager(manager.target);
    await collateral.mint(lp.address, 100_000n * one);
    await collateral.mint(trader.address, 10_000n * one);
    await collateral.connect(lp).approve(pool.target, 50_000n * one);
    await pool.connect(lp).addLiquidity(50_000n * one);
  });

  it("empty market: implied YES price is near 50% (0.5e18)", async function () {
    await manager.connect(owner).createMarket(10_000n * one);
    const p = await manager.getImpliedPriceYes(0);
    const half = 5n * BigInt(1e17);
    expect(p).to.be.gte(half - half / 10n);
    expect(p).to.be.lte(half + half / 10n);
  });

  it("buying YES increases implied YES price", async function () {
    await manager.connect(owner).createMarket(10_000n * one);
    const p0 = await manager.getImpliedPriceYes(0);
    await collateral.connect(trader).approve(manager.target, 500n * one);
    await manager.connect(trader).buyYes(0, 500n * one, 0);
    const p1 = await manager.getImpliedPriceYes(0);
    expect(p1).to.be.gt(p0);
  });

  it("buying NO decreases implied YES price", async function () {
    await manager.connect(owner).createMarket(10_000n * one);
    await collateral.connect(trader).approve(manager.target, 300n * one);
    await manager.connect(trader).buyYes(0, 300n * one, 0);
    const pAfterYes = await manager.getImpliedPriceYes(0);
    await collateral.connect(trader).approve(manager.target, 200n * one);
    await manager.connect(trader).buyNo(0, 200n * one, 0);
    const pAfterNo = await manager.getImpliedPriceYes(0);
    expect(pAfterNo).to.be.lt(pAfterYes);
  });

  it("tokens out is at most collateral in (LMSR cost)", async function () {
    await manager.connect(owner).createMarket(5_000n * one);
    await collateral.connect(trader).approve(manager.target, 100n * one);
    await manager.connect(trader).buyYes(0, 100n * one, 0);
    const yesBal = await outcomeToken.balanceOf(trader.address, 0);
    expect(yesBal).to.be.gt(0);
    expect(yesBal).to.be.lte(100n * one);
  });

  it("multiple sequential buys: qYes and qNo track correctly", async function () {
    await manager.connect(owner).createMarket(1_000n * one);
    await collateral.connect(trader).approve(manager.target, 1_000n * one);

    await manager.connect(trader).buyYes(0, 100n * one, 0);
    let m = await manager.markets(0);
    const qYes1 = m.qYes;
    expect(m.qNo).to.equal(0);

    await manager.connect(trader).buyNo(0, 50n * one, 0);
    m = await manager.markets(0);
    expect(m.qYes).to.equal(qYes1);
    expect(m.qNo).to.be.gt(0);
  });

  it("price stays in (0, 1] after many trades", async function () {
    await manager.connect(owner).createMarket(2_000n * one);
    await collateral.connect(trader).approve(manager.target, 2_000n * one);

    for (let i = 0; i < 5; i++) {
      await manager.connect(trader).buyYes(0, 100n * one, 0);
      const py = await manager.getImpliedPriceYes(0);
      expect(py).to.be.gt(0);
      expect(py).to.be.lte(1_000000000000000000n);
    }
    for (let i = 0; i < 5; i++) {
      await manager.connect(trader).buyNo(0, 80n * one, 0);
      const py = await manager.getImpliedPriceYes(0);
      expect(py).to.be.gt(0);
      expect(py).to.be.lte(1_000000000000000000n);
    }
  });
});
