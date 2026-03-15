# How to get HYDRA_MANAGER_ADDRESS and what the addresses are

## How do I get `HYDRA_MANAGER_ADDRESS`?

You get it **by deploying** the Hydra smart contracts. The manager address is the **deployed contract address** of `BinaryMarketManager`.

### Option A: Deploy with the script (recommended)

1. Run the deploy script on the network you use for the bot (e.g. local node or testnet):

   ```bash
   npx hardhat run scripts/deployHydra.js
   ```

   For a live testnet (e.g. Polygon Amoy), configure the network in `hardhat.config.js` and run:

   ```bash
   npx hardhat run scripts/deployHydra.js --network polygon_amoy
   ```

2. The script prints a line like:
   ```text
   HYDRA_MANAGER_ADDRESS=0x1234...abcd
   ```
3. Copy that **whole line** into your `.env` file.

### Option B: You already deployed (e.g. via Remix or another tool)

Use the address where you deployed **BinaryMarketManager** as `HYDRA_MANAGER_ADDRESS` in `.env`.

---

## Are pool and collateral addresses “generated when the pool is created”?

- **Collateral** and **Pool** are separate contracts you deploy (or, for collateral, you can use an existing token like USDC).
- When you deploy them, the chain assigns each contract an **address** (like `0xABC...`). So yes: those addresses exist once the contracts are deployed (“created”).
- The **manager** contract is deployed with the pool and outcome-token addresses in its constructor. So the manager “knows” the pool and collateral addresses; it does **not** “generate” them at creation time—you pass them in when you deploy the manager.

---

## Are those addresses private keys?

**No.** They are **contract addresses** (and for collateral, a token contract address). They are **not** private keys.

| Thing            | What it is                         | Secret? |
|------------------|------------------------------------|--------|
| Contract address | Public address of a contract (e.g. pool, manager, USDC) | No – safe to put in .env and share with the bot |
| Private key      | Secret key for a **wallet** (EOA) that signs transactions | Yes – never put in code or share; only in .env and only on your machine |

- **Addresses** = like account numbers. Anyone can read from contracts at those addresses.
- **Private keys** = only for **wallets** (your vault / deployer). The bot uses `WALLET_SEED` (or a key from it) to **sign** transactions; the **contracts** (pool, manager, collateral) do not have private keys.

The bot only needs **one** address in `.env` for the Hydra contracts: **`HYDRA_MANAGER_ADDRESS`**. It gets the pool and collateral addresses by calling the manager contract (`manager.pool()`, `manager.collateral()`), so you do **not** put pool or collateral addresses (or any private keys) in `.env` for the pool.

---

## Why does Add liquidity / Bet work for me but not for other users?

The bot uses **per-user wallets**: each Telegram user gets a deterministic address derived from `WALLET_SEED` and their user ID. Only the **owner** (you) gets the master wallet that was funded when you deployed and seeded the pool. **Other users’** derived addresses have **0 balance** (no gas, no collateral), so their transactions fail with “Sender doesn't have enough funds… balance is: 0”.

**Options:**

1. **Shared wallet for testing (all users use master):** In `.env` set `POOL_USE_MASTER_VAULT=1`. Then every user’s POOL actions (Bet YES/NO, Add liquidity) use the same funded master wallet. Good for demos; liquidity is not per-user.
2. **Per-user in production:** Each user must fund their own derived address (send gas + collateral to the address the bot shows as “Your deposit wallet”). Then their Add liquidity / Bet will work from their own balance.
