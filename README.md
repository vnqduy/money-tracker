# Money Tracker v2.1 (JPY-Only)

A lean, ad-free, single-currency (**JPY**) local-first personal finance PWA backed by **Google Apps Script + Google Sheets** (`Money Tracker DB`).

## Core Design

- **JPY-Only (Zero FX Bloat):** One integer `amount` column, 9 real Japan wallets (`Cash`, `Yucho Checking`, `Yucho Savings`, `Yucho Payment`, `PayPay Credit`, `Suica`, `Myple`, `PayPay`, `Loan / Receivable`), no VND/USD/FX menus.
- **4 Clean Transaction Types:** `expense` / `income` (Stats & Budgets), `transfer` (moves money cleanly between wallets), and **`reconcile`** (signed balance adjustment excluded from Income/Expense/Budgets).
- **3-Bucket Living Separation:** `routine`, `fixed`, and `special` (`#em`, `#travel`, `#phd-2028`, `#needs-review`). Living Budget (`¥94,000`) tracks `routine + fixed` only.
- **1-Line Quick Parse:** `hallows 1240 pp`, `canteen 480 myple`, `uni`, `dorm`, `topup suica 1k`, `atm 220`, `chatgpt 2860 ppc`.
- **1-Tap Recurring Confirm:** Monthly fixed bills/stipend (`MEXT`, `Monthly Savings`, `Rent`, `Health Insurance`, `Mobile Data`, `ChatGPT Plus`, `Gemini`).
- **PhD 2028 Sinking Fund Monitor:** Live `Yucho Savings` balance vs `¥135k` base / `¥264.5k` ceiling / `¥304.5k` combined targets and `¥50,000/mo` savings goal.
- **Reliability & Offline:** Row-level upsert in `Code.gs`, race-safe sync queue (`table + pk + updated_at`), `replaceAll` on JSON import, Service Worker (`pwa/sw.js`), full Account/Category/Recurring/Template CRUD.

## Structure

```text
money-tracker/
├── apps-script/Code.gs       # v2.1 JPY-only Apps Script backend
├── pwa/
│   ├── index.html            # Zero-dependency JPY-only PWA
│   ├── sw.js                 # Offline app-shell Service Worker
│   ├── manifest.json         # PWA manifest
│   └── icon.svg              # App icon
├── scripts/migrate_mmbak.py  # Clean migrator from MoneyManager .mmbak / .sqlite
├── .github/workflows/        # GitHub Pages deploy (pwa/ only)
├── SETUP_GUIDE_VI.md         # Vietnamese setup & monthly workflow guide
└── README.md
```

*Personal financial exports (`data/`, `*.mmbak`, `*.sqlite`, `*.csv`, backup `*.json`) are gitignored and never deployed.*
