# STATUS 60 | Invoice Aging & Bottleneck Tracker

A locally runnable corporate finance web application paired with a **Classic Desktop Outlook Email Triggering Bot**. Built to handle **100MB+ weekly Excel workbooks** smoothly on Windows with zero preloaded mock/sample data.

## Key Features

- **Zero Sample/Dummy Data:** Starts completely empty with an onboarding prompt to upload your real weekly Excel workbook (`Book2.xlsx` format) and optional email mapping (`Book3.xlsx` format).
- **100MB+ Workbook Performance:** Streams uploads in chunks to disk, auto-detects the right worksheet and true header row within the first 10 rows using `python-calamine` (Rust-powered reader) with `openpyxl` fallback, and caches normalized datasets as compressed **Parquet** files via `pyarrow` for instant multi-tab filtering.
- **Non-Destructive Currency Conversion:** Never modifies your source Excel file. Any row with `Currency == INR` is converted to USD in-memory using the user-editable **INR → USD** rate in the header (default: `94.46`).
- **Auto-Preserved Aging Columns:** Uses `Ageing Days-2` and `Ageing Bucket2` directly from your workbook without recalculating.
- **Future Team-Ready Structure:** Local single-user mode by default with an isolated authentication seam (`backend/auth.py`) ready for future SSO/JWT/role-based access control.

## Dashboard Structure

1. **Summary View:** 3 KPI cards (`Total Invoices`, `Total Value (USD)`, `>90 Days Value (USD)` with `%`) + 4 interactive charts (Issue Category Exposure, Resolution Ownership Donut, Color-Graded Aging Buckets, Material vs. Services Stacked Bar).
2. **Pivot / Aging Heatmaps:** Two conditionally shaded matrices (`Issue Category × Aging Bucket` and `Cost Center × Aging Bucket`) with 120+ day bottlenecks highlighted in warm amber/red and a USD/Count toggle.
3. **Top 25 Vendors:** Stacked horizontal bar chart grouped by Cost Center & colored by Issue Category, plus a searchable, expandable drill-down table showing `Subcategory`, `Invoice Amount ($)`, and `Invoice Count`.
4. **Vendor & Requester Summary:** Split-screen ranked tables & top-10 mini charts for both Vendors and Requesters (`EID/HID`) with live search and sorting.
5. **File Queue (Max 6) & Comparison:** Persistent local queue storing up to 6 weekly files with explicit **Mark as Recent (Latest Data)** flag, no auto-delete (prompts user to pick a file to replace on 7th upload), 2-file side-by-side KPI delta comparison, multi-file trend chart, and **PDF / Excel (`.xlsx`) / HTML Snapshot (`.html`)** export modal.
6. **Classic Outlook Email Triggering Bot:** Reads strictly from the **Recent** file, groups by `EID/HID`, joins `Email ID` (To) and `MANAGER EMAIL ID` (CC) from `Book3.xlsx`, raises red alerts for any missing emails, renders a strict 10-column USD table, supports editable Subject/Body templates with `{EID}`, `{REQUESTOR}`, `{COUNT}`, `{TABLE}` placeholders, and sends emails **directly** via `win32com.client` (`mail.Send()`) after a confirmation modal.

## Strict 10-Column Email Table Schema

1. `PO Number`
2. `Invoice No`
3. `Invoice Date`
4. `Invoice Value` *(USD converted using active INR→USD rate)*
5. `Ageing` (`Ageing Days-2`)
6. `Vendor` (`Supplier Name` / `Vendor name`)
7. `Cost Center Group 2`
8. `Category`
9. `Sub Category`
10. `Account Assignment`

## Folder Structure

```text
Status 60 - AG/
├── backend/
│   ├── __init__.py
│   ├── analytics.py     # In-memory pandas analytics & FX conversion
│   ├── auth.py          # Future team-ready auth/RBAC seam
│   ├── config.py        # Paths & defaults
│   ├── database.py      # SQLite persistence (queue, mappings, templates, logs)
│   ├── exporters.py     # .xlsx, .pdf, and .html snapshot generators
│   ├── main.py          # FastAPI API & SPA static server
│   ├── outlook_bot.py   # Classic Outlook COM draft builder (mail.Display)
│   └── parser.py        # Calamine/openpyxl header auto-detector & Parquet cache
├── frontend/
│   ├── src/
│   │   ├── components/  # Filters, Upload/Replace modal, Export modal, Onboarding
│   │   ├── tabs/        # All 6 dashboard tabs
│   │   ├── utils/       # API client & formatters
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   ├── tailwind.config.js
│   └── vite.config.js
├── uploads/             # Stored raw Excel workbooks
├── data/                # Auto-created SQLite DB & Parquet cache
├── requirements.txt
├── run_app.bat          # One-click Windows launcher
└── README.md
```

## Quick Start (Windows)

Simply double-click **`run_app.bat`**. It verifies Python dependencies, builds the React frontend if needed, starts the local FastAPI server on `http://127.0.0.1:8000`, and opens your default browser automatically.

### Manual Development Run

**Backend:**
```powershell
py -3.13 -m pip install -r requirements.txt
py -3.13 -m uvicorn backend.main:app --host 127.0.0.1 --port 8000 --reload
```

**Frontend (dev server with API proxy):**
```powershell
cd frontend
npm install
npm run dev
```

## Classic Desktop Outlook Requirements

- Tab 6's **"Send Email"** and **"Send X Email(s) via Outlook"** buttons require **Classic Desktop Outlook** (`OUTLOOK.EXE` / COM server `Outlook.Application`) installed on Windows and `pywin32`.
- The **New Outlook for Windows** (`Microsoft.OutlookForWindows`) app does **not** expose COM automation; on machines without Classic Outlook, you can still preview, check missing email alerts, and copy formatted text/HTML.
- Emails are sent **directly** (`mail.Send()`) to each receiver's `To` address with their manager in `CC` after clicking **Confirm & Send** in the confirmation dialog (single or batch). Batch sends reuse a single Outlook COM instance for speed and reliability.
