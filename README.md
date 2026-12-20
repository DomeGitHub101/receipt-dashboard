# Koban (โคบัง) — Local Thai Bank Slip Reader & Personal Ledger

Upload one or up to 15 Thai bank-transfer or e-wallet slips at once, and **Koban** reads the transfer date, outgoing amount, recipient/merchant name, sending bank, and transaction reference locally on your machine — then auto-categorizes and logs each expense into a quiet, minimalist personal ledger.

Everything runs **100% locally**: OCR and QR decoding happen on your own device, and no bank slip is ever sent to a cloud OCR API. *(Formerly named หมูตังค์ / Moo Tang and SlipSnap.)*

![Overview on desktop: the month's spending, categories, and cashflow chart](docs/screenshots/desktop-overview.png)

<table>
  <tr>
    <td><img src="docs/screenshots/mobile-overview.png" alt="Overview on a phone" width="220"></td>
    <td><img src="docs/screenshots/mobile-transactions.png" alt="Transactions on a phone" width="220"></td>
    <td><img src="docs/screenshots/mobile-categories.png" alt="Categories on a phone" width="220"></td>
    <td><img src="docs/screenshots/mobile-sign-in.png" alt="Sign-in on a phone" width="220"></td>
  </tr>
</table>

<details>
<summary>More screens (desktop)</summary>

| Dark mode overview | Scan a slip (batch upload) |
|---|---|
| ![Overview in dark mode](docs/screenshots/desktop-overview-dark.png) | ![Scan a slip](docs/screenshots/desktop-upload.png) |
| **Recurring bills** | **Savings goals** |
| ![Recurring bills](docs/screenshots/desktop-bills.png) | ![Savings goals](docs/screenshots/desktop-goals.png) |
| **Transactions** | **Budgets** |
| ![Transactions](docs/screenshots/desktop-transactions.png) | ![Budgets](docs/screenshots/desktop-budgets.png) |
| **Categories** | **Sign-in** |
| ![Categories](docs/screenshots/desktop-categories.png) | ![Sign-in](docs/screenshots/desktop-sign-in.png) |

</details>

*Screenshots use a demo account with illustrative transactions.*

## Key Features

- **Multi-bank slip reading (OCR + QR)** — Reads slips from 17 Thai banks (SCB, K PLUS, Krungthai, Bangkok Bank, Krungsri, ttb, GSB, KKP, UOB, CIMB Thai, and more) plus TrueMoney, ShopeePay, MAKE by KBank, and Dime!.
- **Resilient multi-pass OCR** — Uses a `min(R,G,B)` channel primary pass (`PSM 6`) with grayscale `PSM 11` and header-crop fallbacks so colored amounts (such as Dime! bright-green figures) and textured slip backgrounds read accurately.
- **Recipient extraction & 2-tier auto-categorize** — Extracts the payee/merchant name from the slip and suggests a category automatically by checking your own past transaction history first, then Thai/English merchant keyword rules.
- **Batch slip upload (up to 15 slips)** — Drop or select multiple slips at once into a sequential local queue with per-slip status pills, editable merchant & category review, one-click **Save all**, and **Retry / Retry failed** buttons for slips that fail to scan.
- **Editorial minimal UI + Dark Mode** — Warm monochrome light theme and warm charcoal dark theme (zero-flash preference persistence), sticky frosted top navigation, keyboard shortcuts (`S` to scan, `N` to add an entry), and a mobile-first PWA layout with a thumb-reachable bottom scan dock.
- **Full Thai / English bilingual UI (TH / EN)** — Switch instantaneously between Thai and English across every page, form, chart, date format, and default category name.
- **Overview, 6-Month Comparison & Local Smart Insights** — Daily and 6-month cashflow charts, Month-over-Month percentage deltas, category ranking, and on-device monthly insights (savings rate, no-spend days, weekend spend share, and biggest category change).
- **Recurring Bills & Subscriptions Tracker** — Track monthly rent, internet, and subscriptions with due-day badges (`Overdue` / `Due soon`), an upcoming bills reminder strip on the Overview, and 1-click logging into the current month.
- **Savings Goals (กระปุกออมเงิน)** — Create personal savings pots with targets, target dates, quick `+฿500` / `+฿1,000` deposit chips, custom deposit/withdraw actions, and a live progress strip directly on the Overview.
- **Budgets, Search & Export** — Monthly total and per-category spending limits, multi-criteria filtering, and CSV / Excel export with spreadsheet formula-injection protection.
- **Privacy & Security** — Hidden-by-default slip previews, per-user duplicate reference protection, JWT access tokens with rotating HttpOnly refresh cookies, Google sign-in support, email verification, password reset, and rate limiting.

> Koban reads what is printed on a slip. It does **not** verify a payment with the bank.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Recharts, Lucide Icons |
| Backend | FastAPI (Python), Pydantic |
| Database | SQLAlchemy 2 (async) + Alembic; SQLite by default, PostgreSQL 16 supported |
| OCR & QR | Tesseract (`eng+tha`) via `pytesseract` (with WebAssembly fallback), Pillow, `zxing-cpp` |
| Auth | PyJWT, bcrypt, `pyotp` (2FA), Google ID tokens |
| Testing | pytest (backend), Playwright (end-to-end, desktop and mobile) |
| Containers | Docker Compose (PostgreSQL, API, frontend) |

## How a Slip Is Read

```
image / PDF ──► multi-pass preprocessing (min RGB + grayscale fallbacks)
      │                │
      │                ▼
      │         Tesseract OCR (eng+tha) ──► date, amount, recipient/merchant
      │
      └───────► QR decode (zxing-cpp) ──► Bank of Thailand slip QR
                                            ├─ sending bank code (e.g. 014 = SCB)
                                            └─ transaction reference
                         │
                         ▼
         detect bank + 2-tier auto-categorize (history → keywords) ──► review / save
```

When a slip has no readable QR code, the bank is detected from printed text cues and the reference code remains optional.

## Project Structure

```
my-app/
├── public/                 # App icons, PWA manifest, editorial login artwork
├── src/
│   ├── App.tsx             # Shell, top nav, month stepper, keyboard shortcuts
│   ├── Dashboard.tsx       # Overview hero, MoM insights, charts, bills & goals strips
│   ├── Upload.tsx          # Batch slip upload queue (up to 15 slips) + retry flow
│   ├── Transactions.tsx    # Search, filters, pagination, CSV/Excel export
│   ├── Budgets.tsx         # Monthly & per-category budgets
│   ├── Recurring.tsx       # Recurring bills & subscriptions tracker
│   ├── Goals.tsx           # Savings goals / pots manager
│   ├── Categories.tsx      # Custom categories & color markers
│   ├── Settings.tsx        # Profile, email verification, password, Google link
│   ├── i18n.tsx            # Full TH / EN dictionary & default Thai category display names
│   └── theme.ts            # Light / Dark mode state & persistence
├── backend/
│   ├── app/
│   │   ├── main.py         # API routes: auth, dashboard, transactions, receipts, budgets, goals, recurring
│   │   ├── parser.py       # Bank detection, QR parsing, Thai dates, amounts, recipient, auto-categorize
│   │   ├── ocr.py          # Multi-pass image preprocessing & Tesseract integration
│   │   ├── models.py       # SQLAlchemy async ORM models
│   │   └── account*.py     # Security, Google sign-in, email actions, backups
│   ├── alembic/versions/   # Migrations (0001–0008, including savings goals & recurring bills)
│   └── tests/              # pytest test suite
├── tests/                  # Playwright end-to-end tests and sample slips
├── scripts/                # OCR fallback, test-slip generator, start scripts
└── docker-compose.yml
```

## Getting Started

Prerequisites: **Node.js 22.12+** and **Python 3.11+**. Run from `my-app`
*(on Windows, use `backend/.venv/Scripts/python.exe` and `npm.cmd`)*:

```bash
npm ci
python -m venv backend/.venv
backend/.venv/bin/python -m pip install -r backend/requirements.txt
backend/.venv/bin/python -m alembic -c backend/alembic.ini upgrade head
```

Start the API and the frontend in two terminals:

```bash
backend/.venv/bin/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
npm run dev
```

To open the web app from your phone on the same Wi-Fi (or via Tailscale), start Vite in LAN mode and add your LAN IP to `ADDITIONAL_ORIGINS` in `backend/.env`:

```bash
npm run dev:lan
```

- App: http://localhost:5173
- API docs (Swagger): http://localhost:8000/docs

Create an account to start; there are no default credentials. To try OCR quickly, upload `tests/fixtures/receipt.png`.

### With Docker Compose (PostgreSQL)

```bash
cp .env.example .env      # then set SECRET_KEY to a random value
docker compose up --build
```

Compose runs the Alembic migrations, then starts PostgreSQL, the API, and the frontend.

### Free Cloud Deployment (Neon + Hugging Face Spaces / Render)

Deploy the all-in-one production Docker container (`Dockerfile` + `render.yaml`) for free with a persistent Neon PostgreSQL database so you can use Koban from your phone anywhere without keeping a computer running. See the step-by-step guide in [`docs/DEPLOY_FREE.md`](docs/DEPLOY_FREE.md).

## Tests & Checks

```bash
# Frontend type-check, build, and lint
cd my-app
npm run build
npm run lint

# Backend pytest suite
cd backend
python -m pytest tests -q

# End-to-end tests (with the app running)
cd .. && npm run test:e2e
```

## More Detail

Configuration, Google sign-in setup, SMTP, backups, and deployment notes are in [`my-app/README.md`](my-app/README.md).

## Notes

OCR accuracy depends on image quality and bank slip layout, so always review extracted fields before saving. This project is built for personal use and learning.
