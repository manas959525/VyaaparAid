# VyaaparAid

**Your Dukaan. Your Voice. Your Growth.**  
An AI-powered, voice-first retail operating system designed for India's neighborhood grocery shops and local merchants, built with **pure Hindi & English** voice commands and **free 1 GiB Firebase Firestore cloud sync**.

---

## Core Capabilities

- **VyaaparAid AI (Voice-First Assistant)**: Record sales, split Cash/UPI payments, add/remove inventory, log expenses, manage customer khata, schedule reminders, and ask business analytics questions strictly in **Hindi or English** (`gemini-4-hydrogen`, `gemini-3.5-transcribe`, `gemini-3.8-flash-lite-tts` + local deterministic fallback).
- **Cloud Database & Offline Sync**: Sign in with Google to synchronize store data across devices using **Firebase Firestore (1 GiB Spark free tier)** with partitioned subcollections, live quota metering, and offline-first **IndexedDB (`vyaaparaid_offline_v1`)** queueing.
- **Business Command Center**: Real-time revenue, gross profit, net operating profit, galla cash in hand, UPI sales, customer receivables, inventory valuation, live activity feed, and deterministic insights.
- **Sales & Digital Billing**: Itemized counter POS with **loose-weight presets** (`250g`, `500g`, `1kg`, `2kg`, `5kg`), **loyalty points redemption** (`100 pts = ₹25 off`), quick sales, split Cash/UPI/Card/Bank/Credit payments, and Hindi/English WhatsApp receipt copy.
- **Inventory & AI Reorder Engine**: 50+ grocery SKUs with SKU/barcode lookup, CSV stock export, stock health (`Healthy`, `Low Stock`, `Out of Stock`, `Expiring Soon`), animated stock adjustment confirmation panel, and velocity-based purchase order recommendations requiring explicit shopkeeper approval.
- **Tax Records & ITC Reconciliation**: Output GST vs Input Tax Credit (purchases) -> Net GST Payable, GST slab summary, and CA CSV export.
- **Customer Growth & Slow-Moving Clearance**: Loyalty leaderboard, high-margin promoters, slow-moving stock clearance detector, and shopkeeper-approved Hindi/English promotional composer.

---

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, Motion (`motion/react`), Lucide React
- **Cloud Database & Auth**: Firebase Authentication (Google Sign-In) + Cloud Firestore (`stores/{uid}/...` subcollections + deployed `firestore.rules`)
- **Backend**: Node.js + Express (`server.ts`) with atomic file-backed persistence (`data/vyaaparaid-db.json`)
- **AI & Speech**: `@google/genai` server-side service (`gemini-4-hydrogen`, `gemini-3.5-transcribe`, `gemini-3.8-flash-lite-tts`) + deterministic Hindi/English parser + browser Web Speech fallback
- **Offline PWA**: `vite-plugin-pwa` (Workbox service worker + Web App Manifest) + IndexedDB (`vyaaparaid_offline_v1`)

---

## Installation & Running Locally

```bash
npm install
npm run dev
```

The app runs on `http://localhost:3000`.

### Unit Tests (Financial, Voice & Firestore Rules)

```bash
npx --yes tsx --test src/shared/finance.test.ts src/shared/voiceParser.test.ts firestore.rules.test.ts
```

---

## Environment Variables

Configure via `.env` or AI Studio **Settings > Secrets**:

- `GEMINI_API_KEY` — Server-side key used exclusively in `src/server/aiService.ts` (never exposed to browser code)
- `APP_URL` — Public application URL

---

## Starter Sample Store ("Annapurna General Store")

1. Click **Launch Guided Tour** on the landing page (or open `/?autostart=1`).
2. Tap **Run Demo Voice Command** or speak/type:  
   `"आज 1200 रुपये की बिक्री हुई, 800 रुपये नकद मिले और 400 रुपये यूपीआई से आए।"`
3. Confirm the extracted split payment and watch Sales, Cashbook, and Activity Log update immediately.
4. Try `"10 किलो चीनी स्टॉक में जोड़ दो।"` for animated stock adjustment, `"रमेश को 500 रुपये उधार दिए।"` for Khata, `"आज कितना मुनाफा हुआ?"` for deterministic P&L, and **Approve PO** inside Inventory.
5. Switch anytime via **Settings → Start Blank Real Store** or **Reset Starter Sample Data**.
