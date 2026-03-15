const { expect } = require("chai");

describe("OutcomeToken", function () {
  let outcomeToken, manager, owner, user1, user2;

  beforeEach(async function () {
    [owner, manager, user1, user2] = await ethers.getSigners();
    const OutcomeToken = await ethers.getContractFactory("OutcomeToken");
    outcomeToken = await OutcomeToken.deploy("ipfs://test/");
  });

  describe("setManager", function () {
    it("sets manager once", async function () {
      await outcomeToken.setManager(manager.address);
      expect(await outcomeToken.manager()).to.equal(manager.address);
    });

    it("reverts when manager already set", async function () {
      await outcomeToken.setManager(manager.address);
      await expect(outcomeToken.setManager(user1.address)).to.be.revertedWith("OT: manager already set");
    });

    it("reverts on zero address", async function () {
      await expect(outcomeToken.setManager(ethers.ZeroAddress)).to.be.revertedWith("OT: manager zero");
    });
  });

  describe("mint and burn (manager only)", function () {
    beforeEach(async function () {
      await outcomeToken.setManager(manager.address);
    });

    it("manager can mint", async function () {
      await outcomeToken.connect(manager).mint(user1.address, 1, 100n);
      expect(await outcomeToken.balanceOf(user1.address, 1)).to.equal(100n);
    });

    it("non-manager cannot mint", async function () {
      await expect(outcomeToken.connect(user1).mint(user1.address, 1, 100n)).to.be.revertedWith("OT: not manager");
    });

    it("manager can burn", async function () {
      await outcomeToken.connect(manager).mint(user1.address, 1, 100n);
      await outcomeToken.connect(manager).burn(user1.address, 1, 40n);
      expect(await outcomeToken.balanceOf(user1.address, 1)).to.equal(60n);
    });

    it("non-manager cannot burn", async function () {
      await outcomeToken.connect(manager).mint(user1.address, 1, 100n);
      await expect(outcomeToken.connect(user2).burn(user1.address, 1, 10n)).to.be.revertedWith("OT: not manager");
    });

    it("burn reverts when insufficient balance", async function () {
      await outcomeToken.connect(manager).mint(user1.address, 1, 10n);
      await expect(outcomeToken.connect(manager).burn(user1.address, 1, 20n)).to.be.revertedWith("OT: insufficient");
    });
  });

  describe("safeTransferFrom", function () {
    beforeEach(async function () {
      await outcomeToken.setManager(manager.address);
      await outcomeToken.connect(manager).mint(user1.address, 1, 100n);
    });

    it("owner can transfer", async function () {
      await outcomeToken.connect(user1).safeTransferFrom(user1.address, user2.address, 1, 30n, "0x");
      expect(await outcomeToken.balanceOf(user1.address, 1)).to.equal(70n);
      expect(await outcomeToken.balanceOf(user2.address, 1)).to.equal(30n);
    });

    it("approved operator can transfer", async function () {
      await outcomeToken.connect(user1).setApprovalForAll(user2.address, true);
      await outcomeToken.connect(user2).safeTransferFrom(user1.address, user2.address, 1, 20n, "0x");
      expect(await outcomeToken.balanceOf(user2.address, 1)).to.equal(20n);
    });

    it("reverts when not approved", async function () {
      await expect(
        outcomeToken.connect(user2).safeTransferFrom(user1.address, user2.address, 1, 10n, "0x")
      ).to.be.revertedWith("OT: not approved");
    });
  });

  describe("uri and balanceOfBatch", function () {
    it("uri returns base URI", async function () {
      expect(await outcomeToken.uri(0)).to.equal("ipfs://test/");
    });

    it("balanceOfBatch returns correct balances", async function () {
      await outcomeToken.setManager(manager.address);
      await outcomeToken.connect(manager).mint(user1.address, 1, 50n);
      await outcomeToken.connect(manager).mint(user1.address, 2, 25n);
      const batch = await outcomeToken.balanceOfBatch(
        [user1.address, user1.address],
        [1, 2]
      );
      expect(batch[0]).to.equal(50n);
      expect(batch[1]).to.equal(25n);
    });
  });
});
