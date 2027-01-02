# Money Tracker v4.0 (TRMNL Ledger · JPY-Only)

A lean, ad-free, single-currency (**JPY**) local-first personal finance PWA built to the **Monospace × TRMNL** visual standard (`VISUAL_IDENTITY.md` v3.0) and backed by **Google Apps Script + Google Sheets** (`Money Tracker DB`).

## Core Design

- **Smart 3-Tab Interface (No Clone Bloat):**
  - **`01 LEDGER`:** Cycle Pulse KPIs (`IN`, `LIVING`, `LEFT` + daily safe-to-spend), Living Budget pace bar, terminal quick-input bar (`> hallows 1240 pp`), collapsible due recurring strip, compact bucket/tag filters, and clean 2-column ledger feed.
  - **`02 PULSE`:** Living Budget bullet gauges with today's pace tick, PhD 2028 & Savings milestone ruler, ranked monochrome category breakdown (click any row to filter Ledger), and clickable 6-cycle trend SVG.
  - **`03 WALLETS`:** Assets / Liabilities / Net Worth summary, grouped Japan accounts, 1-tap transfer and balance reconcile (`[ADJ]`).
- **Streamlined Entry & Settings:** Fast inline-math amount input (`480+310`, `1.5k`), 1-tap templates, collapsible advanced options, and accordion Settings (Google Sheets Sync, `PAPER` / `E-INK` / `INK` surface modes, Backup/Export CSV & JSON, full CRUD for Accounts, Categories, Recurring, and Templates).
- **Keyboard Shortcuts (Desktop):** `/` search, `q` quick input, `n` new entry, `[` / `]` cycle navigation, `Esc` close modal.
- **100% Backend Compatible:** Works seamlessly with existing `apps-script/Code.gs` v2.1 and `Money Tracker DB` sheets without schema changes.

## Structure

```text
money-tracker/
├── apps-script/Code.gs       # v2.1 JPY-only Apps Script backend
├── pwa/
│   ├── index.html            # v4.0 TRMNL Ledger PWA (zero dependencies)
│   ├── sw.js                 # Offline app-shell Service Worker
│   ├── manifest.json         # PWA manifest
│   └── icon.svg              # App icon
├── scripts/migrate_mmbak.py  # Clean migrator from MoneyManager .mmbak / .sqlite
├── .github/workflows/        # GitHub Pages deploy (pwa/ only)
├── SETUP_GUIDE_VI.md         # Vietnamese setup & monthly workflow guide
└── README.md
```

*Personal financial exports (`data/`, `*.mmbak`, `*.sqlite`, `*.csv`, backup `*.json`) are gitignored and never deployed.*
