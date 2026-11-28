# Voucher Management System

Digital journal vouchers for a trading company. Runs fully on your Mac — no cloud account required.

PostgreSQL is used instead of MongoDB because accounting needs unique journal numbers, balanced debit/credit totals, and transactions. MongoDB is simpler to start, but it is a poor fit for double-entry books.

## Prerequisites

- Node.js 20+
- PostgreSQL 16 (already common via Homebrew)

Create the database once:

```bash
createdb vms
```

## Setup

```bash
cp .env.example .env
```

Edit `.env` and set `DATABASE_URL` to your local user, for example:

```
DATABASE_URL="postgresql://YOUR_MAC_USERNAME@localhost:5432/vms?schema=public"
AUTH_SECRET="paste-output-of-openssl-rand-base64-32"
AUTH_URL="http://localhost:3000"
```

Then:

```bash
npm install
npx prisma migrate dev --name init
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

| Email | Role | Password |
| --- | --- | --- |
| admin@vms.local | Admin | password123 |
| manager@vms.local | Manager | password123 |
| accountant@vms.local | Accountant | password123 |
| viewer@vms.local | Viewer | password123 |

## What is included

- Digital journal / payment / receipt / contra vouchers
- Auto journal numbers (`JV-000001`) with admin-editable prefix
- Instant account autocomplete; new names are saved automatically
- Debit must equal credit before save
- Draft autosave, attachments, PDF with QR code
- Approval workflow, activity log, role-based access
- Dashboard, search, date filters, Excel/CSV export
- Reports: daily, expenses, ledger, cash book, bank book, trial balance
- QuickBooks-ready payload stored on each voucher (export status, date, txn id, retry)
- Local AI helpers: OCR, account suggestions, smart narration, duplicate warnings, natural-language search, large-amount flags

Optional: set `OPENAI_API_KEY` in `.env` to improve invoice OCR. Without it, Tesseract runs locally.

Attachments are stored in `./uploads` (swap later for Azure Blob / OneDrive).

## Windows copy for the accountant

His PC gets its **own** data. It does not sync with this Mac.

Download `VoucherSystem.zip` from the latest GitHub Release:

https://github.com/daany786/tri-brothers-vms/releases/latest

Unzip it, replace the old **VoucherSystem** program folder if one already exists, and double-click `Start-Voucher-System.bat`. Do **not** delete `%APPDATA%\TriBrothersVMS` if you want to keep existing vouchers.

You must sign in every time the software is started. Trial balance can be downloaded as PDF or Excel from **Reports → Trial balance**.

To rebuild the package from this Mac:

```bash
npm run package:windows
```

That creates `dist/VoucherSystem`. Instructions are also in `README.txt` inside that folder.

His vouchers are saved in `%APPDATA%\TriBrothersVMS` and stay there after he closes the app.

## Keyboard shortcuts

- `Ctrl+S` save
- `Ctrl+P` print PDF (on a voucher)
- `Ctrl+N` new voucher
- `Ctrl+F` search
