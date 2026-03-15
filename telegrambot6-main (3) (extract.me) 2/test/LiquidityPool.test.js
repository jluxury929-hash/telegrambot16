const { expect } = require("chai");

describe("LiquidityPool", function () {
  let collateral, pool, manager, owner, lp1, lp2;

  const one = 1_000_000n; // 1 USDC (6 decimals)

  beforeEach(async function () {
    [owner, lp1, lp2] = await ethers.getSigners();
    const MockERC20 = await ethers.getContractFactory("MockERC20");
    collateral = await MockERC20.deploy("Mock USDC", "mUSDC", 6);
    const LiquidityPool = await ethers.getContractFactory("LiquidityPool");
    pool = await LiquidityPool.deploy(collateral.target);
    await collateral.mint(lp1.address, 10_000n * one);
    await collateral.mint(lp2.address, 5_000n * one);
  });

  describe("addLiquidity", function () {
    it("first deposit mints 1:1 shares", async function () {
      await collateral.connect(lp1).approve(pool.target, 1_000n * one);
      const shares = await pool.connect(lp1).addLiquidity.staticCall(1_000n * one);
      await pool.connect(lp1).addLiquidity(1_000n * one);
      expect(shares).to.equal(1_000n * one);
      expect(await pool.balanceOf(lp1.address)).to.equal(1_000n * one);
      expect(await pool.totalSupply()).to.equal(1_000n * one);
      expect(await collateral.balanceOf(pool.target)).to.equal(1_000n * one);
    });

    it("second deposit mints proportional shares", async function () {
      await collateral.connect(lp1).approve(pool.target, 2_000n * one);
      await pool.connect(lp1).addLiquidity(2_000n * one);
      await collateral.connect(lp2).approve(pool.target, 1_000n * one);
      await pool.connect(lp2).addLiquidity(1_000n * one);
      // lp2 gets (1000 * 2000) / 2000 = 1000 shares
      expect(await pool.balanceOf(lp2.address)).to.equal(1_000n * one);
      expect(await pool.totalSupply()).to.equal(3_000n * one);
      expect(await collateral.balanceOf(pool.target)).to.equal(3_000n * one);
    });

    it("reverts on zero amount", async function () {
      await expect(pool.connect(lp1).addLiquidity(0)).to.be.revertedWith("LP: zero amount");
    });

    it("reverts without approval", async function () {
      await expect(pool.connect(lp1).addLiquidity(100n * one)).to.be.reverted;
    });
  });

  describe("removeLiquidity", function () {
    beforeEach(async function () {
      await collateral.connect(lp1).approve(pool.target, 2_000n * one);
      await pool.connect(lp1).addLiquidity(2_000n * one);
    });

    it("burns shares and returns proportional collateral", async function () {
      const balBefore = await collateral.balanceOf(lp1.address);
      const amountOut = await pool.connect(lp1).removeLiquidity.staticCall(1_000n * one);
      await pool.connect(lp1).removeLiquidity(1_000n * one);
      expect(amountOut).to.equal(1_000n * one);
      expect(await pool.balanceOf(lp1.address)).to.equal(1_000n * one);
      expect(await pool.totalSupply()).to.equal(1_000n * one);
      expect(await collateral.balanceOf(lp1.address)).to.equal(balBefore + 1_000n * one);
      expect(await collateral.balanceOf(pool.target)).to.equal(1_000n * one);
    });

    it("reverts on zero shares", async function () {
      await expect(pool.connect(lp1).removeLiquidity(0)).to.be.revertedWith("LP: zero shares");
    });

    it("reverts when insufficient shares", async function () {
      await expect(pool.connect(lp2).removeLiquidity(1)).to.be.revertedWith("LP: insufficient shares");
    });
  });

  describe("setMarketManager", function () {
    it("sets manager once", async function () {
      await pool.setMarketManager(owner.address);
      expect(await pool.marketManager()).to.equal(owner.address);
    });

    it("reverts when manager already set", async function () {
      await pool.setMarketManager(owner.address);
      await expect(pool.setMarketManager(lp1.address)).to.be.revertedWith("LP: manager already set");
    });

    it("reverts on zero address", async function () {
      await expect(pool.setMarketManager(ethers.ZeroAddress)).to.be.revertedWith("LP: manager zero");
    });
  });

  describe("payOut", function () {
    beforeEach(async function () {
      await pool.setMarketManager(owner.address);
      await collateral.connect(lp1).approve(pool.target, 1_000n * one);
      await pool.connect(lp1).addLiquidity(1_000n * one);
    });

    it("manager can pay out collateral", async function () {
      const recipientBalBefore = await collateral.balanceOf(lp2.address);
      await pool.connect(owner).payOut(lp2.address, 100n * one);
      expect(await collateral.balanceOf(lp2.address)).to.equal(recipientBalBefore + 100n * one);
      expect(await collateral.balanceOf(pool.target)).to.equal(900n * one);
    });

    it("non-manager cannot pay out", async function () {
      await expect(pool.connect(lp1).payOut(lp2.address, 1n * one)).to.be.revertedWith("LP: not manager");
    });

    it("reverts on zero amount", async function () {
      await expect(pool.connect(owner).payOut(lp2.address, 0)).to.be.revertedWith("LP: zero payout");
    });

    it("reverts on zero recipient", async function () {
      await expect(pool.connect(owner).payOut(ethers.ZeroAddress, 1n * one)).to.be.revertedWith("LP: payout to zero");
    });
  });

  describe("LP token transfer", function () {
    beforeEach(async function () {
      await collateral.connect(lp1).approve(pool.target, 1_000n * one);
      await pool.connect(lp1).addLiquidity(1_000n * one);
    });

    it("transfer moves shares", async function () {
      await pool.connect(lp1).transfer(lp2.address, 300n * one);
      expect(await pool.balanceOf(lp1.address)).to.equal(700n * one);
      expect(await pool.balanceOf(lp2.address)).to.equal(300n * one);
    });

    it("transferFrom with approval works", async function () {
      await pool.connect(lp1).approve(lp2.address, 200n * one);
      await pool.connect(lp2).transferFrom(lp1.address, lp2.address, 200n * one);
      expect(await pool.balanceOf(lp2.address)).to.equal(200n * one);
    });
  });
});
