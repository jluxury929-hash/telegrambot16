const { expect } = require("chai");

describe("BinaryMarketManager", function () {
  let collateral, pool, outcomeToken, manager, owner, lp, trader, other;

  const one = 1_000_000n;

  async function deployAndWire() {
    [owner, lp, trader, other] = await ethers.getSigners();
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
    await collateral.mint(lp.address, 10_000n * one);
    await collateral.mint(trader.address, 2_000n * one);
    await collateral.connect(lp).approve(pool.target, 5_000n * one);
    await pool.connect(lp).addLiquidity(5_000n * one);
  }

  describe("createMarket", function () {
    beforeEach(deployAndWire);

    it("owner can create market", async function () {
      const tx = await manager.connect(owner).createMarket(1000);
      await expect(tx).to.emit(manager, "MarketCreated").withArgs(0, 1000);
      const m = await manager.markets(0);
      expect(m.b).to.equal(1000);
      expect(m.qYes).to.equal(0);
      expect(m.qNo).to.equal(0);
      expect(m.resolved).to.equal(false);
    });

    it("non-owner cannot create market", async function () {
      await expect(manager.connect(trader).createMarket(1000)).to.be.revertedWith("BMM: not owner");
    });

    it("reverts when b is zero", async function () {
      await expect(manager.connect(owner).createMarket(0)).to.be.revertedWith("BMM: b zero");
    });

    it("increments nextMarketId", async function () {
      await manager.connect(owner).createMarket(100);
      await manager.connect(owner).createMarket(200);
      expect(await manager.nextMarketId()).to.equal(2);
      expect((await manager.markets(1)).b).to.equal(200);
    });
  });

  describe("buyYes / buyNo", function () {
    beforeEach(async function () {
      await deployAndWire();
      await manager.connect(owner).createMarket(1000);
    });

    it("buyYes moves collateral to pool and mints YES tokens", async function () {
      await collateral.connect(trader).approve(manager.target, 100n * one);
      const poolBalBefore = await collateral.balanceOf(pool.target);
      await manager.connect(trader).buyYes(0, 100n * one, 0);
      expect(await collateral.balanceOf(pool.target)).to.equal(poolBalBefore + 100n * one);
      const yesId = 0;
      expect(await outcomeToken.balanceOf(trader.address, yesId)).to.be.gt(0);
      const m = await manager.markets(0);
      expect(m.qYes).to.be.gt(0);
      expect(m.qNo).to.equal(0);
    });

    it("buyNo moves collateral to pool and mints NO tokens", async function () {
      await collateral.connect(trader).approve(manager.target, 50n * one);
      await manager.connect(trader).buyNo(0, 50n * one, 0);
      const noId = 1;
      expect(await outcomeToken.balanceOf(trader.address, noId)).to.be.gt(0);
      const m = await manager.markets(0);
      expect(m.qNo).to.be.gt(0);
    });

    it("reverts on zero collateral", async function () {
      await expect(manager.connect(trader).buyYes(0, 0, 0)).to.be.revertedWith("BMM: zero collateral");
    });

    it("reverts when slippage not met", async function () {
      await collateral.connect(trader).approve(manager.target, 100n * one);
      // request minTokensOut larger than possible
      await expect(manager.connect(trader).buyYes(0, 100n * one, 200n * one)).to.be.revertedWith("BMM: slippage");
    });

    it("reverts after market resolved", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      await collateral.connect(trader).approve(manager.target, 10n * one);
      await expect(manager.connect(trader).buyYes(0, 10n * one, 0)).to.be.revertedWith("BMM: resolved");
    });

    it("non-existent market (b=0) yields zero tokens and reverts if minTokensOut > 0", async function () {
      await collateral.connect(trader).approve(manager.target, 10n * one);
      await expect(manager.connect(trader).buyYes(99, 10n * one, 1)).to.be.revertedWith("BMM: slippage");
    });
  });

  describe("resolveMarket", function () {
    beforeEach(async function () {
      await deployAndWire();
      await manager.connect(owner).createMarket(1000);
    });

    it("owner can resolve", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      const m = await manager.markets(0);
      expect(m.resolved).to.equal(true);
      expect(m.outcomeYes).to.equal(true);
    });

    it("non-owner cannot resolve", async function () {
      await expect(manager.connect(trader).resolveMarket(0, true)).to.be.revertedWith("BMM: not owner");
    });

    it("reverts when already resolved", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      await expect(manager.connect(owner).resolveMarket(0, false)).to.be.revertedWith("BMM: resolved");
    });
  });

  describe("redeem", function () {
    beforeEach(async function () {
      await deployAndWire();
      await manager.connect(owner).createMarket(1000);
      await collateral.connect(trader).approve(manager.target, 100n * one);
      await manager.connect(trader).buyYes(0, 100n * one, 0);
    });

    it("reverts when market not resolved", async function () {
      const yesBal = await outcomeToken.balanceOf(trader.address, 0);
      await expect(manager.connect(trader).redeem(0, yesBal)).to.be.revertedWith("BMM: not resolved");
    });

    it("reverts on zero amount", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      await expect(manager.connect(trader).redeem(0, 0)).to.be.revertedWith("BMM: zero amount");
    });

    it("reverts when insufficient winning tokens (burn fails)", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      const yesBal = await outcomeToken.balanceOf(trader.address, 0);
      await expect(manager.connect(trader).redeem(0, yesBal + 1n)).to.be.revertedWith("OT: insufficient");
    });

    it("redeeming winning tokens pays from pool", async function () {
      await manager.connect(owner).resolveMarket(0, true);
      const yesBal = await outcomeToken.balanceOf(trader.address, 0);
      const poolBefore = await collateral.balanceOf(pool.target);
      const traderBefore = await collateral.balanceOf(trader.address);
      await manager.connect(trader).redeem(0, yesBal);
      expect(await collateral.balanceOf(pool.target)).to.equal(poolBefore - yesBal);
      expect(await collateral.balanceOf(trader.address)).to.equal(traderBefore + yesBal);
      expect(await outcomeToken.balanceOf(trader.address, 0)).to.equal(0);
    });
  });

  describe("getImpliedPriceYes", function () {
    beforeEach(async function () {
      await deployAndWire();
      await manager.connect(owner).createMarket(1000);
    });

    it("returns value in 0..1e18 for empty market", async function () {
      const p = await manager.getImpliedPriceYes(0);
      expect(p).to.be.gte(0);
      expect(p).to.be.lte(1_000000000000000000n);
    });

    it("returns value in 0..1e18 after trades", async function () {
      await collateral.connect(trader).approve(manager.target, 100n * one);
      await manager.connect(trader).buyYes(0, 100n * one, 0);
      const p = await manager.getImpliedPriceYes(0);
      expect(p).to.be.gte(0);
      expect(p).to.be.lte(1_000000000000000000n);
    });
  });
});
