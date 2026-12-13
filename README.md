# StockLedger – Inventory & Order Management ERP

A production-quality full-stack Inventory and Order Management ERP built with FastAPI, PostgreSQL, SQLAlchemy 2.x, Alembic, and a React + TypeScript + Tailwind CSS dashboard.

## Tech Stack

### Backend
- **Python 3.11+** (tested on Python 3.13) & **FastAPI** — REST API framework with OpenAPI docs
- **PostgreSQL 16+** — Relational database
- **SQLAlchemy 2.x** & **Alembic** — ORM, row-level locking, and schema migrations
- **Pydantic v2** — Validation and settings management
- **JWT (`python-jose`) & `bcrypt`** — Authentication and role-based access control (`admin`, `staff`, `customer`)
- **pytest** — Automated backend test suite

### Frontend
- **React 18** + **TypeScript** + **Vite**
- **Tailwind CSS** — Modern ERP/SaaS dashboard styling
- **React Router** — Protected & role-based routes
- **Axios** — Typed API client with JWT & expired-session handling
- **Recharts** & **Lucide React** — Interactive charts and icons

## Features

- **Authentication & RBAC**: Register, login, JWT authentication, and administrator user management (role updates and account activation/deactivation).
- **Product Catalog & Categories**: Full CRUD with SKU normalization/uniqueness, search, filtering, pagination, and low-stock flags (`is_low_stock`).
- **Immutable Inventory Ledger**: Every stock change (`restock`, `sale`, `cancellation`, `adjustment`, `return`) is recorded in `stock_movements`.
- **Transactional Order Processing**: Atomic stock locking (`SELECT ... FOR UPDATE` in deterministic product order), price snapshotting, status lifecycle transitions (`pending` → `confirmed` → `shipped` → `delivered`, or `cancelled` with automatic stock restoration).
- **Executive Dashboard**: Live KPIs and charts backed directly by PostgreSQL API data.

## Project Structure

```
fastapi-inventory-erp/
├── backend/
│   ├── alembic/
│   │   ├── versions/          # Database migration scripts
│   │   ├── env.py
│   │   └── script.py.mako
│   ├── alembic.ini
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py        # Auth & role dependencies
│   │   │   └── routes/        # auth, categories, products, inventory, orders, health
│   │   ├── core/              # Settings, bcrypt/JWT security, domain exceptions
│   │   ├── db/                # SQLAlchemy Base, engine, session dependency
│   │   ├── models/            # ORM models
│   │   ├── schemas/           # Pydantic v2 schemas
│   │   ├── services/          # Transactional business logic
│   │   ├── create_admin.py    # CLI script to bootstrap the first admin user
│   │   └── main.py            # FastAPI app factory
│   ├── pytest.ini
│   └── tests/                 # Automated pytest suite
├── frontend/
│   ├── src/
│   │   ├── api/               # Axios client and typed endpoint services
│   │   ├── components/        # Layout, Modal, ConfirmDialog, Pagination, ProtectedRoute
│   │   ├── context/           # AuthContext and ToastContext
│   │   ├── pages/             # Login, Dashboard, Products, Categories, Inventory, Orders, Users
│   │   ├── types/             # TypeScript API interfaces
│   │   └── utils/             # Currency, date, and status badge formatters
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── .env.example
├── .gitignore
├── requirements.txt
└── README.md
```

## Getting Started (Fresh Clone)

### 1. Clone and set up the Python environment

From the repository root:

```bash
git clone https://github.com/Aman-182005/fastapi-inventory-erp.git
cd fastapi-inventory-erp
python -m venv .venv
```

Activate the virtual environment and install dependencies:

- **Windows (PowerShell):**
  ```powershell
  .\.venv\Scripts\Activate.ps1
  pip install -r requirements.txt
  ```
- **macOS / Linux:**
  ```bash
  source .venv/bin/activate
  pip install -r requirements.txt
  ```

### 2. Create the PostgreSQL database

Create a database named `stockflow` in PostgreSQL:

```bash
psql -U postgres -c "CREATE DATABASE stockflow;"
```

### 3. Configure environment variables

Copy `.env.example` into `backend/.env` and update `DATABASE_URL` and `SECRET_KEY`:

- **Windows (PowerShell):**
  ```powershell
  Copy-Item .env.example backend\.env
  ```
- **macOS / Linux:**
  ```bash
  cp .env.example backend/.env
  ```

> **Security note:** In production (`ENVIRONMENT=production`), the backend refuses to start unless `SECRET_KEY` is changed from the example placeholder to a strong secret of at least 32 characters.

### 4. Run database migrations & create your first admin

From `backend/` (with the virtual environment activated):

```bash
cd backend
alembic upgrade head
python -m app.create_admin --email admin@example.com --full-name "StockLedger Admin"
```

*(You can also pass `--promote` to promote an already-registered customer account to `admin`.)*

### 5. Start the Backend (`http://127.0.0.1:8000`)

From `backend/`:

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive Swagger docs will be available at `http://127.0.0.1:8000/docs`.

### 6. Start the Frontend (`http://127.0.0.1:5173`)

In a second terminal, from the repository root:

```bash
cd frontend
cp .env.example .env   # Windows PowerShell: Copy-Item .env.example .env
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

Open `http://127.0.0.1:5173` in your browser and sign in with the admin account you created.

### 7. Run Verification Checks

```bash
# Backend tests (from backend/)
pytest -v

# Frontend TypeScript check & production build (from frontend/)
npm run build
```
