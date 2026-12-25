# Money Tracker

A lightweight, ad-free, zero-API personal expense tracker PWA modeled after `daily-paper-swipe`. Built with vanilla HTML/CSS/JS on **GitHub Pages** and a serverless **Google Apps Script + Google Sheets** backend.

## Architecture Highlights

- **Zero Cost, Zero External APIs, Zero Ads:** Runs entirely on your own Google Sheet + Apps Script Web App (`APP_PIN`-protected).
- **Local-First Queue (inspired by Actual Budget):** Reads and writes instantaneously to `localStorage`; syncs mutations (`upsert` / soft `delete`) to Google Sheets in the background with a clear pending indicator.
- **Clean Transfer & Credit Card Model (inspired by Firefly III):**
  - `Expense` / `Income` affect both account balances and Stats/Budgets.
  - `Transfer` (e.g. `Cash → Suica`, `Yucho → Paypay Credit`) moves money between accounts without inflating Income or Expense.
  - Credit card purchases count as `Expense` on the purchase date and increase card outstanding balance (`Liabilities`).
- **Fast Mobile Entry (inspired by Cashew):** Floating `+` button, built-in safe calculator keypad (`+ − × ÷`), 1-tap **Quick Templates**, smart defaults, and manual multi-currency (`JPY` base + optional `VND` / `USD` with editable manual exchange rate).
- **Custom Pay Cycle:** Defaults to day `25` (`25.10 ~ 24.11` = `Nov 2026`), configurable from `1` to `28` in Settings.

## Views

1. **Trans.** — `Daily` (grouped ledger with search/filter), `Calendar` (cycle-aligned monthly grid), `Monthly` (annual rollup with expandable weekly rows).
2. **Stats** — Interactive SVG donut chart, category breakdown list, 6-cycle Income vs Expenses bar chart, and previous-cycle comparison %.
3. **Budget** — Total and per-category budget progress bars (`DEFAULT` fallback + per-cycle overrides) plus one-click CSV (UTF-8 BOM for Excel) & JSON export.
4. **Accounts** — `Assets`, `Liabilities`, and `Net Worth` grouped across Cash, Bank, Credit Card, Prepaid/Top-Up, and Loan, with per-account history and quick transfer.

## Quick Start

1. Create a new Google Sheet → **Extensions → Apps Script**.
2. Paste [`apps-script/Code.gs`](apps-script/Code.gs) and save.
3. Run `setupSheets` once from the Apps Script editor (creates `Transactions`, `Accounts`, `Categories`, `Budgets`, `Templates`, `Settings`).
4. In **Project Settings → Script Properties**, set:
   - `APP_PIN` *(required)*: your personal PIN code.
   - `TIMEZONE` *(optional, default `Asia/Tokyo`)*
   - `SPREADSHEET_ID` *(only if using a standalone Apps Script project)*
5. **Deploy → New deployment → Web app** (`Execute as: Me`, `Who has access: Anyone`) and copy the `/exec` URL.
6. Open your GitHub Pages PWA URL, go to **Settings**, paste the `/exec` URL + `APP_PIN`, and tap **Save & Test Connection**.

See [`SETUP_GUIDE_VI.md`](SETUP_GUIDE_VI.md) for the full Vietnamese setup guide.

## Repository Structure

```text
money-tracker/
├── apps-script/
│   └── Code.gs              # Google Apps Script JSON-RPC backend & sheet setup
├── pwa/
│   ├── index.html           # Single-file local-first mobile PWA (0 external deps)
│   ├── manifest.json        # PWA manifest
│   └── icon.svg             # App icon
├── .github/workflows/
│   └── pages.yml            # Auto-deploy pwa/ to GitHub Pages
├── SETUP_GUIDE_VI.md        # Detailed Vietnamese setup guide
├── LICENSE                  # MIT License
└── README.md
```
