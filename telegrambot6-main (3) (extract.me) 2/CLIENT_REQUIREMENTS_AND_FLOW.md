# Client Requirements Analysis & Full Bot Flow

This document analyzes the client’s project specification (on-chain gambling protocol, arbitrage, liquidity pool, Railway, Coinbase) and maps it to a **concrete flow** of the bot’s features, logic, and steps. It also states what exists today vs. what is still required.

---

## Part 1: Client Requirements (Summary)

| Area | Client requirement | Short note |
|------|--------------------|------------|
| **Smart contracts** | Fully functional, secure; real on-chain bet execution | Not in this repo; separate Solidity/deploy. |
| **Liquidity pool** | Sole source of payouts; sustainable; rebalancing; no manual wallet funding | Not in this repo; requires protocol + contracts. |
| **Arbitrage** | Fully operational; opportunities “always”; correct math; Auto + Manual | Bot: scan + manual execute exists; auto-execute optional. |
| **Arbitrage math** | Implied probability, bet sizing, guaranteed profit (e.g. +240 / -220) | Bot uses YES/NO price model (Polymarket); same idea, different format. |
| **Auto Mode** | Continuous scan, auto find bets, auto execute, auto rebalance, no manual wallet | Bot: continuous scan added; full auto-execute and rebalance = future. |
| **Manual Mode** | Manual select markets, execute arbitrage, allocate, trigger | Bot: manual scan + pick + EXECUTE. |
| **Railway** | Backend deployable on Railway; env vars; stable Web3 | Use `Procfile` + env in Railway; current code fits. |
| **Coinbase** | Mainnet + contract verification; wallet compatibility | Wallet format is EVM; Coinbase mainnet = config (chain + RPC). |
| **Wallet** | Generated from scratch at setup; secure storage; contract interaction | Bot: `create_wallet_seed.py` + `.env` / `user_wallets.txt`. |
| **Docs** | Clear documentation and architecture | This file + SETUP_AND_USER_GUIDE + PROJECT_AND_REQUIREMENTS_ANALYSIS. |

---

## Part 2: Arbitrage Logic (Client Example vs. Bot)

**Client example (American odds):**  
- Option A +240, Option B -220  
- Implied prob A = 100/(240+100) ≈ 29.41%, B = 220/(220+100) ≈ 68.75%  
- Total &lt; 100% → arbitrage possible.  
- Bet sizing for fixed return → guaranteed profit.

**Bot (Polymarket YES/NO):**  
- Same idea: `p_yes + p_no < 1` → arbitrage.  
- Stakes: `stake_yes = (p_no / (p_yes+p_no)) * capital`, `stake_no = (p_yes / (p_yes+p_no)) * capital`.  
- Profit = `min(stake_yes/p_yes, stake_no/p_no) - total_capital`.  

So: “arbitrage opportunities appear always” is implemented by **continuously scanning** (background job) and **showing** opportunities in the bot; “always finds bets” is achieved by **frequent scan + broad market coverage** (multiple tags, many events).

---

## Part 3: Full Bot Flow – Features, Logic, Steps

### 3.1 High-level flow

```
┌─────────────────────────────────────────────────────────────────────────────┐
│  BACKEND START (Railway or local)                                            │
├─────────────────────────────────────────────────────────────────────────────┤
│  • Load .env (TELEGRAM_BOT_TOKEN, RPC_URL, WALLET_SEED)                      │
│  • Connect Polygon RPC                                                       │
│  • Init per-user wallet manager (if WALLET_SEED set)                         │
│  • Init global vault + CLOB client (if WALLET_SEED set)                      │
│  • Start Telegram polling                                                    │
│  • Start background job: scan every SCAN_INTERVAL_SEC (e.g. 45s)            │
└─────────────────────────────────────────────────────────────────────────────┘
                                        │
          ┌─────────────────────────────┴─────────────────────────────┐
          ▼                                                           ▼
┌─────────────────────────────┐                    ┌─────────────────────────────┐
│  BACKGROUND (continuous)    │                    │  USER (Telegram)            │
│  • Every N seconds:         │                    │  • /start                   │
│    - Fetch Polymarket       │                    │  • My Wallet / VAULT        │
│      events (multi-tag)     │                    │  • START ARBI-SCAN /       │
│    - Fetch market prices    │                    │    REFRESH (or use cache)   │
│    - Compute arb (YES+NO)   │                    │  • Pick opportunity        │
│    - Update ARBI_CACHE      │                    │  • CALIBRATE (stake)        │
│  • “Always” opportunities   │                    │  • EXECUTE (manual)        │
└─────────────────────────────┘                    └─────────────────────────────┘
```

### 3.2 Step-by-step (user + system)

| Step | Actor | Action | Result |
|------|--------|--------|--------|
| 1 | System | On startup | Load config, RPC, wallet manager; start **continuous scan** job (e.g. every 45s). |
| 2 | User | Sends **Start** (/start) | Bot derives user wallet (if per-user); shows **public address** only; shows keyboard with **My Wallet**, VAULT, START ARBI-SCAN, CALIBRATE, REFRESH. |
| 3 | User | Taps **My Wallet** | Bot shows same deposit address; instructs to deposit USDC.e + MATIC on Polygon. |
| 4 | User | Deposits | Sends USDC.e (+ MATIC) to that address (outside bot). |
| 5 | User | Taps **VAULT** | Bot shows that user’s USDC.e balance (Polygon). |
| 6 | User | Taps **CALIBRATE** (optional) | Chooses stake size ($5–$1000). Stored for next EXECUTE. |
| 7 | System | Background | Continuously scans Polymarket; updates **ARBI_CACHE** with current opportunities (Gambling / arbitrage). |
| 8 | User | Taps **START ARBI-SCAN** or **REFRESH** | Bot runs scan (or uses recent cache); shows list of opportunities (title + ROI%). |
| 9 | User | Taps one opportunity | Bot shows plan: YES/NO stakes, ROI, and **EXECUTE** button. |
| 10 | User | Taps **EXECUTE** | Bot places two CLOB orders (BUY YES + BUY NO) with user’s vault; reports success or error. |
| 11 | Admin | Opens `user_wallets.txt` | Sees UserID, Username, Address, PrivateKey (one line per user) for management. |

### 3.3 Feature vs. client requirement

| Client requirement | Bot feature / logic | Status |
|--------------------|---------------------|--------|
| Continuously scan | Background job `_background_scan` every N seconds; updates `ARBI_CACHE` | ✅ Implemented |
| Quickly scan | Scan interval configurable (e.g. 45s or 25s); on-demand REFRESH also runs scan | ✅ Implemented |
| Arbitrage opportunities “always” / “always find bets” | Multi-tag Polymarket scan + frequent runs so cache is usually full; UI shows “OPPORTUNITIES FOUND” or “NO ARBITRAGE DETECTED” | ✅ Implemented (quality depends on market) |
| Manual Mode | User selects opportunity, CALIBRATE, then EXECUTE | ✅ Implemented |
| Auto Mode (optional) | Continuous scan ✅; auto-execute on opportunity = optional future (toggle in UI + job) | 🔶 Scan done; auto-execute not yet |
| Wallet generated from scratch | `create_wallet_seed.py`; per-user wallet derived at /start | ✅ Implemented |
| Secure storage | .env + `user_wallets.txt` (gitignored); only public key shown in Telegram | ✅ Implemented |
| Railway backend | Procfile + env vars; no structural change needed | ✅ Compatible |
| Liquidity pool + on-chain payouts | Requires smart contracts and protocol; not in this bot codebase | ❌ Out of scope for this repo |
| Coinbase mainnet | EVM wallet + RPC; use Coinbase chain RPC and deploy contracts there | 🔶 Config + deployment |

---

## Part 4: Logic Flow (Concise)

1. **Startup** → load env, init wallet manager and CLOB, start polling, **start repeating scan job**.
2. **Scan (background)** → every N s: Gamma API (multi-tag) → market prices → arb check (YES+NO) → update `ARBI_CACHE`.
3. **/start** → derive/show user wallet (public only), save to file if new, show keyboard (incl. **My Wallet**).
4. **My Wallet** → show deposit address again; instruct deposit.
5. **VAULT** → show USDC.e balance for current user.
6. **CALIBRATE** → set stake size for next EXECUTE.
7. **START ARBI-SCAN / REFRESH** → run scan (or use cache) → show opportunities.
8. **Select opportunity** → show plan + EXECUTE button.
9. **EXECUTE** → build two CLOB orders (user’s vault), sign, post → report result.

---

## Part 5: What to Do First (Priority)

1. **Continuous, quick scan**  
   - Already added: background job runs every `SCAN_INTERVAL_SEC` (e.g. 45s); first run after 5s.  
   - To make it quicker: set `SCAN_INTERVAL_SEC = 25` (or 30) in `main.py`.

2. **Ensure opportunities “always”**  
   - Rely on frequent scan + multiple Polymarket tags.  
   - If needed: add more tags or data sources; keep scan interval low (e.g. 25–45s).

3. **Railway**  
   - Deploy with `worker: python main.py` (or `py main.py`); set `TELEGRAM_BOT_TOKEN`, `RPC_URL`, `WALLET_SEED` in Railway env.

4. **Optional Auto Mode (later)**  
   - Add a toggle (e.g. in context or DB) “Auto Mode on/off”.  
   - In `_background_scan`: if Auto Mode on and `ARBI_CACHE` has entries, call execution logic for a chosen opportunity (e.g. best ROI) with a configured stake.

5. **Liquidity pool + contracts**  
   - Implement in a separate Solidity/protocol repo; bot can later call contract methods for funding/rebalancing/payouts instead of (or in addition to) direct CLOB.

---

## Part 6: Config (Quick Reference)

| Variable | Purpose |
|----------|--------|
| `TELEGRAM_BOT_TOKEN` | Bot API |
| `RPC_URL` | Polygon (or target chain) RPC |
| `WALLET_SEED` | Master seed for vault + per-user derivation |
| `SCAN_INTERVAL_SEC` | Background scan interval (default 45s; reduce for quicker scan) |

---

**Summary:** The bot now has **continuous, quick background scanning** and a clear **flow** for Manual Mode (wallet, deposit, VAULT, scan, pick, EXECUTE). Client’s “arbitrage always” and “quick scan” are addressed by the repeating scan job. Liquidity pool, full on-chain protocol, and optional Auto Mode execution are the next layers (contracts + optional bot logic).
