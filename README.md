# KavachPay — Pre-PIN Real-Time Payment Fraud Defence SDK & Bank Risk Console

**Team NEXORA | Build to Lead Challenge 2026–27**  
C. Satyanarayana Reddy · Smrithi Singh Thakur · Vedika Wagh

> Intercepting UPI coercion calls, fake collect/refund traps, mule rings, and anomalous transfers **before** the user ever enters their UPI PIN.

---

## Architecture

```text
+-----------------------------------------------------------------------------+
|                        Client Surfaces (React + Vite)                       |
|                                                                             |
|  [Sandbox Studio]        [Standalone UPI App]       [Family Guardian]       |
|  localhost:3000          /?mode=mobile              /?mode=guardian         |
|  • 3 Scenario Presets    • 4-Tab BharatFlow UPI     • Live 1.5s Alert Feed  |
|  • Live Signal Controls  • QR Codes & Scam Call Sim • Remote Kill-Switch    |
|                                                                             |
|                        [Bank & PSP Risk Console]                            |
|                        • Live KPIs, Mule & Anomaly Bars, Blocklist Ops      |
+--------------------------------------+--------------------------------------+
                                       | HTTP / JSON (CORS + LAN Wi-Fi Ready)
                                       v
+-----------------------------------------------------------------------------+
|                       FastAPI Pre-PIN Engine (backend/)                     |
|                                                                             |
|  POST /api/evaluate  --->  risk_engine.py                                   |
|                             ├─ Call Coercion / Remote Access  (0–40 pts)    |
|                             ├─ Collect Request Bait           (0–40 pts)    |
|                             ├─ Payee & Amount Risk            (0–30 pts)    |
|                             ├─ Auto Mule Velocity (3+ / 30m)  (0–30 pts)    |
|                             ├─ Behavioral Anomaly Model       (0–20 pts)    |
|                             ├─ Live Bank Blocklist Override   (98 CRITICAL) |
|                             └─ Multilingual Explainer (EN | हिंदी | मराठी)  |
|                                 (Edge Rules + optional Gemini 2.5 Flash)    |
+--------------------------------------+--------------------------------------+
                                       | SQLite WAL (BEGIN IMMEDIATE)
                                       v
+-----------------------------------------------------------------------------+
|                       Persistent SQLite (kavachpay.db)                      |
|  accounts · ledger_entries · collect_requests · transactions                |
|  blocklist · guardian_approvals · user_profiles                             |
+-----------------------------------------------------------------------------+
```

---

## End-to-End Implemented Features

- **Atomic Sandbox UPI Ledger & Settlement:** 6 seeded sandbox accounts (`satya@bharatflow`, `sharmatea@okicici`, `rahul@bharatflow`, `priya@bharatflow`, `refund.desk99@okaxis`, `kyc.verify88@ybl`) with real balances, **4-digit UPI PIN validation (`1234`)**, atomic `BEGIN IMMEDIATE` debit/credit transfers, and **12-digit UTR** receipts visible in both parties' live **Passbooks**.
- **Multi-Device Live Collect Requests:** Switch accounts (or open two phones/tabs on Wi-Fi) to send real `PENDING` Collect Requests that appear live in the recipient's inbox and automatically route through KavachPay Pre-PIN checks when tapped.
- **Scannable UPI QR Codes:** Real `upi://pay?pa=...&pn=...` QR generation (`My QR`) plus a quick-scan demo QR picker (`Sharma Tea Stall`, `Rahul Verma`, suspicious `OLX Army Buyer QR`, and `KYC Support QR`).
- **Automatic 3-Sender Mule Velocity Detection:** Queries SQLite for distinct `sender_id` attempts to the same `payee_upi_id` over the last 30 minutes. On the **3rd distinct sender**, Mule Velocity (`28/30 pts`) triggers automatically with dynamic sender counts — no manual toggle needed.
- **Behavioral Anomaly Engine (`backend/anomaly_model.py`):** Lightweight logistic deviation model (pure Python `math`, `<5ms`) comparing payment amount vs. the sender's `avg_txn_amount` and payee novelty while keeping Safe Pay (`0/100 SAFE`) and Fake Collect Trap (`74/100 WARNING`) calibrated.
- **Two-Way Live Bank Blocklist:** Analysts can block/unblock any UPI ID from the Bank Risk Console inspector. Blocklisted IDs immediately force `98/100 CRITICAL` on the next payment attempt anywhere.
- **Live Trusted Family Guardian Kill-Switch (`/?mode=guardian`):** Critical alerts can be escalated to Priya (Trusted Family). Polls every `1.5s`: tapping **Block Scam** halts the victim's phone (`₹0 Left Account`) and logs a shield entry in the Passbook; tapping **Approve Transfer** unlocks the 4-digit UPI PIN keypad live.
- **Standalone Phone Scam-Call Simulator:** Tap the phone icon in the BharatFlow UPI top bar to simulate an incoming unsaved call (`+91 98XXX-XX412`). Answering starts a live ticking call bar (`00:01`) and sets active call coercion directly on a real phone.
- **Multilingual Warnings & Voice Alerts (`EN | हिंदी | मराठी`):** Plain-language explanations with 1-click native `window.speechSynthesis` playback (`Listen` / `सुनें` / `ऐका`).

---

## Quick Start (Local & Multi-Device Wi-Fi)

**Prerequisites:** Node.js 18+ and Python 3.12+

```bash
# 1. Start both FastAPI (:8000) and Vite (:3000) together
./start.sh
```

`start.sh` prints desktop, standalone mobile, and Wi-Fi phone URLs:
- **Sandbox Studio:** `http://localhost:3000`
- **Standalone UPI App (fullscreen):** `http://localhost:3000/?mode=mobile`
- **Family Guardian (fullscreen):** `http://localhost:3000/?mode=guardian`
- **Backend Health:** `http://localhost:8000/api/health`

*(First-time manual setup if needed: `npm install --legacy-peer-deps` and `python3.12 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt`.)*

---

## 2-Minute Judge Demo Script

1. **Safe Pay (`₹180` → `sharmatea@okicici`):**
   - Click preset **1. Safe Pay** → **Proceed to Pay** → returns `0/100 SAFE` (`anomaly_points = 0`).
   - Enter demo PIN `1234` → real atomic settlement returns a 12-digit `UTR`, deducting Satya from `₹50,000` to `₹49,820` and crediting Sharma Tea Stall to `₹4,380`.
2. **Fake Collect Trap (`₹4,999` Collect → `refund.desk99@okaxis`):**
   - Click preset **2. Fake Collect Trap** → **Proceed to Pay** → Amber Warning Sheet (`74/100 WARNING`, `11.1×` avg spend).
   - Switch **`EN` → `हिंदी` → `मराठी`**, tap **`🔊 Listen`**, note the **10-second cooling timer** locking `"Continue Anyway"` while `"Cancel & Stay Safe"` is instant.
3. **Live Scam Call + Trusted Family Guardian (`₹24,500` → `kyc.verify88@ybl`):**
   - Open `/?mode=mobile` on Phone 1 and `/?mode=guardian` on Phone 2 (or side-by-side windows).
   - Tap the **Phone icon** in the UPI header → **Answer** the incoming call (`+91 98XXX-XX412`) → pay `kyc.verify88@ybl` `₹24,500`.
   - Full-screen **Red Scam Shield (`98/100 CRITICAL`, `54.4×` avg spend)** activates → tap **Request Trusted Family Approval** → Phone 2 instantly shows the live alert → tap **Block Scam (Recommended)** → Phone 1 switches live to **`Blocked by Trusted Family • ₹0 Left Account`** and logs to Passbook.
4. **Live Bank Blocklist:**
   - Open **Bank Risk Console** → click the blocked transaction row → inspect the 5 factor bars (incl. **Behavioral Anomaly**) → click **Block UPI ID** → any future attempt to that UPI ID is forced to `98/100 CRITICAL`.

---

## API Reference

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Service health check |
| `POST` | `/api/evaluate` | Score transaction pre-PIN (coercion, collect bait, mule velocity, anomaly, blocklist, EN/HI/MR explainer) |
| `GET` | `/api/transactions` | List logged evaluations + live KPI summary |
| `POST` | `/api/transactions/{id}/action` | Record outcome (`BLOCKED`, `CANCELLED_SAFELY`, `TRUSTED_CONTACT_HOLD`, `APPROVED`) |
| `GET` | `/api/blocklist` | List all bank-blocklisted UPI IDs |
| `POST` | `/api/blocklist` | Add/update a UPI ID on the live blocklist |
| `DELETE` | `/api/blocklist/{upi_id}` | Remove a UPI ID from the blocklist |
| `GET` | `/api/upi/accounts` | List sandbox accounts (PIN masked) |
| `GET` | `/api/upi/account/{upi_id}` | Live balance, pending collect inbox, sent requests, and Passbook ledger |
| `POST` | `/api/upi/collect` | Create a live `PENDING` Collect Request |
| `POST` | `/api/upi/collect/{id}/decline` | Mark a Collect Request `DECLINED` or `BLOCKED` |
| `POST` | `/api/upi/settle` | Validate PIN & balance, settle atomically with 12-digit UTR |
| `POST` | `/api/upi/reset-demo` | Restore seeded balances, clear collects/ledger/blocklist/guardian queue |
| `POST` | `/api/guardian/request` | Escalate a critical transaction to Family Guardian |
| `GET` | `/api/guardian/requests` | List all guardian alerts + `pending_count` |
| `GET` | `/api/guardian/request/{id}` | Poll live status of a single guardian approval |
| `POST` | `/api/guardian/request/{id}/decision` | Submit `BLOCKED` or `APPROVED` decision |

---

## Cloud Deployment (Render + Vercel)

### Backend on Render
1. Push this repository to GitHub (`.gitignore` excludes `.venv/`, `node_modules/`, `dist/`, `.env`, and SQLite `.db` files).
2. In Render, create a **Blueprint** or **Web Service** using [render.yaml](render.yaml):
   - **Root Directory:** `backend`
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `uvicorn main:app --host 0.0.0.0 --port $PORT`
   - **Health Check Path:** `/api/health`
   - Optional env vars: `GEMINI_API_KEY`, `ALLOWED_ORIGINS` (comma-separated), `DB_PATH` (defaults to `/tmp/kavachpay.db` on Render).

### Frontend on Vercel
1. Import the GitHub repo into Vercel (SPA rewrite configured in [vercel.json](vercel.json)).
2. Set environment variable `VITE_API_URL` to your deployed Render URL (e.g. `https://kavachpay-backend.onrender.com`).
3. Deploy — `vercel.json` ensures `/?mode=mobile` and `/?mode=guardian` resolve cleanly.

---

## Verification

```bash
# TypeScript check
npm run lint

# Risk engine unit tests
npx tsx --test src/engine/riskEngine.test.ts

# Production build
npm run build
```

*Note: All accounts, UPI PINs (`1234`), balances, UTRs, and scam calls operate strictly in a local/sandbox simulation environment.*
# KavachPay
