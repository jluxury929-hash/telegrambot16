# Deploy Hydra contracts on Polygon (real USDC)

Deploy the contracts **once** on Polygon (or Amoy testnet). Set `HYDRA_MANAGER_ADDRESS` in `.env` and run the Telegram bot against that deployment.

---

## 1. Install and compile

```bash
npm install
npm run compile
```

---

## 2. Polygon mainnet with real USDC

1. **Set in `.env`:**
   ```env
   PRIVATE_KEY=0xYourDeployerWalletPrivateKey
   RPC_URL=https://polygon-rpc.com
   COLLATERAL_ADDRESS=0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174
   ```
   `COLLATERAL_ADDRESS` is USDC.e on Polygon. The deploy script will use it instead of deploying MockERC20.

   **If you get `API key disabled` or `403` from your RPC (e.g. QuickNode):** use a working URL. Either set `RPC_URL` to a public RPC, or add `POLYGON_RPC_URL` so Hardhat uses it only for deploy: `POLYGON_RPC_URL=https://polygon-rpc.com` (keeps your existing `RPC_URL` for the bot).

2. **Deploy:**
   ```bash
   npx hardhat run scripts/deployHydra.js --network polygon
   ```

3. Copy the printed **HYDRA_MANAGER_ADDRESS=0x...** into your `.env`.

4. **Seed the pool** (add liquidity and create market 0). Deployer must already hold USDC to add:
   ```env
   HYDRA_MANAGER_ADDRESS=0x...   # from step 3
   SKIP_MINT=1
   ```
   Then:
   ```bash
   npx hardhat run scripts/seedPoolForBot.js --network polygon
   ```
   With `SKIP_MINT=1`, the script does **not** mint; it only approves, adds liquidity, and creates market 0. Ensure the deployer wallet has enough USDC (e.g. 20k+ USDC if you add 20k liquidity).

5. **Bot .env** for Polygon:
   ```env
   RPC_URL=https://polygon-rpc.com
   HYDRA_MANAGER_ADDRESS=0x...
   WALLET_SEED=0x...   # private key of vault that holds USDC.e and MATIC for gas
   TELEGRAM_BOT_TOKEN=...
   ```
   Run the bot: `py main.py`. Use **POOL** to bet, **VAULT** to see USDC balance.

6. **Resolve market 0** (owner only):
   ```bash
   npx hardhat run scripts/resolveMarket.js --network polygon
   ```
   Resolves with **YES** as winner. For **NO** winner: `RESOLVE_YES=0 npx hardhat run scripts/resolveMarket.js --network polygon`. Set `HYDRA_MANAGER_ADDRESS` in `.env` so the script finds the manager. After resolution, users can tap **Redeem winning** in the bot.

---

## 3. Polygon Amoy testnet (mock collateral)

For testing without real USDC:

1. **Do not set** `COLLATERAL_ADDRESS`. The script will deploy MockERC20.

2. Set in `.env`:
   ```env
   PRIVATE_KEY=0xYourWalletPrivateKey
   ```
   Optional: `POLYGON_AMOY_RPC=https://rpc-amoy.polygon.technology`

3. **Deploy:**
   ```bash
   npx hardhat run scripts/deployHydra.js --network polygon_amoy
   ```

4. Copy **HYDRA_MANAGER_ADDRESS** into `.env`. **Seed** (this will mint mock and add liquidity):
   ```bash
   npx hardhat run scripts/seedPoolForBot.js --network polygon_amoy
   ```
   Do **not** set `SKIP_MINT` so the script mints mock collateral to the deployer.

5. Bot `.env` for Amoy:
   ```env
   RPC_URL=https://rpc-amoy.polygon.technology
   HYDRA_MANAGER_ADDRESS=0x...
   WALLET_SEED=...
   ```

---

## 4. After deployment

- **POOL** in the bot reads pool/market state from the manager.
- **VAULT** shows USDC.e (or mock) balance of the vault wallet.
- Add liquidity / Bet YES / Bet NO use the vault wallet; ensure it has USDC and MATIC for gas.

---

## Quick reference

| Goal              | Command / env |
|-------------------|----------------|
| Deploy Polygon (real USDC) | Set `PRIVATE_KEY`, `RPC_URL`, `COLLATERAL_ADDRESS` (USDC.e). `npx hardhat run scripts/deployHydra.js --network polygon` |
| Seed Polygon      | Set `HYDRA_MANAGER_ADDRESS`, `SKIP_MINT=1`. `npx hardhat run scripts/seedPoolForBot.js --network polygon` |
| Deploy Amoy (mock)| Set `PRIVATE_KEY`. `npx hardhat run scripts/deployHydra.js --network polygon_amoy` |
| Seed Amoy         | Set `HYDRA_MANAGER_ADDRESS`. `npx hardhat run scripts/seedPoolForBot.js --network polygon_amoy` |
| Resolve market 0  | Set `HYDRA_MANAGER_ADDRESS`. `npx hardhat run scripts/resolveMarket.js --network polygon` (or polygon_amoy) |
