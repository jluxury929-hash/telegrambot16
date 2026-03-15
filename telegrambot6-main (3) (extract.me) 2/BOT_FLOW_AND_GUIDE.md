# Bot Flow, User Guide & WALLET_SEED Explained

This document explains how the **main bot** (Hydra Arbitrage, started with `py main.py`) works, how users interact with it, and what WALLET_SEED is.

---

## 1. What This Bot Does (High Level)

The bot you run with `py main.py` is the **Hydra Arbitrage** bot. It:

1. **Scans Polymarket** for prediction markets where YES + NO prices add up to less than 100% (arbitrage opportunity).
2. **Shows you** those opportunities in Telegram with estimated ROI.
3. **Lets you choose** how much to stake (Calibrate) and **execute** two orders at once: buy YES on one side and NO on the other to lock in profit when the market resolves.

So: **find mispriced YES/NO pairs → choose stake → execute both legs** from Telegram.

---

## 2. Flow of Work (Step by Step)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  STARTUP (when you run py main.py)                                          │
├─────────────────────────────────────────────────────────────────────────────┤
│  1. Load .env (TELEGRAM_BOT_TOKEN, RPC_URL, WALLET_SEED)                     │
│  2. Connect to Polygon RPC (for balance checks & chain)                      │
│  3. If WALLET_SEED set → derive vault (wallet) + init Polymarket CLOB client│
│     If not set → trading disabled, scanning only                             │
│  4. Start Telegram bot (polling for messages)                                │
│  5. Print "Hydra Online."                                                    │
└─────────────────────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  USER OPENS BOT IN TELEGRAM → sends /start                                  │
├─────────────────────────────────────────────────────────────────────────────┤
│  Bot sends welcome + keyboard:                                              │
│    [ 🚀 START ARBI-SCAN ] [ 📊 CALIBRATE ]                                   │
│    [ 💳 VAULT ]           [ 🔄 REFRESH ]                                     │
└─────────────────────────────────────────────────────────────────────────────┘
                                        │
         ┌──────────────────────────────┼──────────────────────────────┐
         ▼                              ▼                              ▼
┌─────────────────┐          ┌─────────────────────┐          ┌─────────────────┐
│ START ARBI-SCAN │          │ CALIBRATE           │          │ VAULT           │
│ or REFRESH      │          │                     │          │                 │
├─────────────────┤          ├─────────────────────┤          ├─────────────────┤
│ 1. Call Gamma   │          │ Show buttons:       │          │ If no WALLET_   │
│    API for      │          │ $5 $50 $100 $250    │          │ SEED → "Set     │
│    active events │          │ $500 $1000          │          │ WALLET_SEED"    │
│ 2. For each     │          │ User taps one →    │          │ Else: read      │
│    event, fetch │          │ stake saved in     │          │ USDC.e balance  │
│    market prices│          │ context ($50 default)│         │ of vault on     │
│ 3. Compute      │          │                    │          │ Polygon, show   │
│    arbitrage    │          │                    │          │ in Telegram     │
│    (YES+NO < 1) │          │                    │          │                 │
│ 4. Show list of │          │                    │          │                 │
│    opportunities│          │                    │          │                 │
│    (tap = ARB_X)│          │                    │          │                 │
└────────┬────────┘          └─────────────────────┘          └─────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  USER TAPS AN OPPORTUNITY (e.g. "🟢 Some Market (2.5%)")                     │
├─────────────────────────────────────────────────────────────────────────────┤
│  Bot shows PLAN:                                                             │
│    PLAN: Some Market Title                                                   │
│    ✅ YES: $XX.XX   ❌ NO: $YY.YY   💰 ROI: Z%                                │
│    [ 🔥 EXECUTE ]                                                             │
└─────────────────────────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│  USER TAPS "🔥 EXECUTE"                                                       │
├─────────────────────────────────────────────────────────────────────────────┤
│  If WALLET_SEED not set → "Set WALLET_SEED in .env to enable trading."       │
│  If set:                                                                     │
│    1. Build two CLOB orders (Polymarket): BUY YES, BUY NO (amounts from plan)│
│    2. Sign orders with vault key (from WALLET_SEED)                          │
│    3. Post both orders to Polymarket (FOK = fill or kill)                     │
│    4. Reply "✅ ARBITRAGE SECURED" or "⚠️ EXECUTION ERROR"                    │
└─────────────────────────────────────────────────────────────────────────────┘
```

So the **work flow** is: **Start → Scan (or Refresh) → Pick opportunity → (optional) Calibrate stake → Execute**. **Vault** is for checking your USDC.e balance.

---

## 3. How Users Use This Bot

| Step | What the user does | What the bot does |
|------|--------------------|-------------------|
| 1 | Open Telegram, find the bot, send **/start** | Sends welcome + 4 buttons (START ARBI-SCAN, CALIBRATE, VAULT, REFRESH). |
| 2 | Tap **📊 CALIBRATE** (optional) | Shows $5, $50, $100, $250, $500, $1000. User taps one → that amount is used as total capital for the next arbitrage. Default is $50. |
| 3 | Tap **🚀 START ARBI-SCAN** or **🔄 REFRESH** | Scans Polymarket, lists up to 8 arbitrage opportunities with title and ROI%. |
| 4 | Tap one of the opportunities (e.g. "🟢 Title (2.5%)") | Shows the plan: how much to put on YES, how much on NO, and ROI. Shows **🔥 EXECUTE** button. |
| 5 | Tap **🔥 EXECUTE** | If wallet is set: places both orders on Polymarket. Replies success or error. If wallet not set: asks to set WALLET_SEED. |
| 6 | Tap **💳 VAULT** anytime | If wallet set: shows USDC.e balance on Polygon. If not: asks to set WALLET_SEED. |

So: **/start → (optional) Calibrate → Scan/Refresh → pick opportunity → Execute**. **Vault** = check balance.

---

## 4. What Is WALLET_SEED and Why Do You Need It?

### What it is

- **WALLET_SEED** is the **secret that controls the wallet (vault)** the bot uses for Polymarket.
- It can be either:
  - A **recovery phrase (mnemonic)**: 12 or 24 words, e.g. `word1 word2 word3 ...`
  - Or a **private key**: hex string, with or without `0x` prefix.

You put it in the `.env` file on the machine where the bot runs. The bot never sends this to Telegram; only your server (or your PC) sees it.

### Why the bot needs it

1. **Identity on Polygon**  
   Polymarket (and the CTF exchange) use **Polygon**. The bot must have an Ethereum-style address and key on that chain. The vault is that address; WALLET_SEED is what derives (or is) the key.

2. **Signing orders**  
   When you tap EXECUTE, the bot places **signed orders** on Polymarket’s CLOB. Only the key derived from WALLET_SEED can create valid signatures for your vault address. No WALLET_SEED → no valid orders → “trading disabled.”

3. **Paying for trades**  
   Orders buy YES/NO tokens; payment is in **USDC.e** (or the market’s collateral) from your vault. So the vault must hold funds and must be the same one that signs. That again comes from WALLET_SEED.

4. **Vault balance (💳 VAULT)**  
   The bot shows **USDC.e balance** for the vault address. That address is derived from WALLET_SEED, so without it the bot doesn’t know which account to check.

### Summary

- **WALLET_SEED** = the secret (mnemonic or private key) for the **single wallet (vault)** used by the bot on Polygon for Polymarket.
- You need it to: **sign CLOB orders**, **pay for trades** (USDC.e), and **see vault balance** in the bot.
- Without it: scanning and calibrating still work; **VAULT** and **EXECUTE** are disabled until you set it in `.env`.

### Security note

- Anyone with WALLET_SEED can move all funds in that wallet. Keep `.env` only on the server (or your machine), never commit it to git, and never share it.

---

## 5. Other Scripts in This Repo (Not the main flow)

| File | Purpose | Entry |
|------|---------|--------|
| **main.py** | Hydra arbitrage (Polymarket scan + dual YES/NO execute) | `py main.py` ← **this is the one you run** |
| **shadow_bot.py** | Buffer Finance binary options (CALL/PUT) on Arbitrum | Needs `buffer_abi.json` + WALLET_PRIVATE_KEY |
| **shadow_engine.py** | Dual-TX “atomic” style execution (stake + profit) on Polygon | Used by bot_main / launcher, not standalone |
| **striker.py** | Headless: scans for “winning window” on Polymarket, auto BUY | `py striker.py` |
| **manager.py** | Checks USDC allowance, then runs main.py | `py manager.py` |

The **flow and user guide** above describe **main.py** (Hydra) only. The others are alternative bots or helpers.
