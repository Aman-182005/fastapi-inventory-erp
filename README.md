# StockFlow — Inventory & Order Management System

A production-quality full-stack Inventory and Order Management System built with FastAPI, PostgreSQL, SQLAlchemy 2.x, Alembic, and a React + TypeScript + Tailwind CSS dashboard.

## Tech Stack

### Backend
- **Python 3.13** & **FastAPI** — REST API framework with OpenAPI docs
- **PostgreSQL 18** — Relational database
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
StockFlow/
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
│   ├── index.html
│   ├── package.json
│   └── vite.config.ts
├── .env.example
├── .gitignore
├── requirements.txt
└── README.md
```

## Running Locally

### 1. Start the Backend (`http://127.0.0.1:8000`)

```powershell
cd C:\Users\Dell\StockFlow\backend
..\.venv\Scripts\alembic.exe upgrade head
..\.venv\Scripts\uvicorn.exe app.main:app --host 127.0.0.1 --port 8000 --reload
```

### 2. Start the Frontend (`http://127.0.0.1:5173`)

```powershell
cd C:\Users\Dell\StockFlow\frontend
npm install
npm run dev -- --host 127.0.0.1 --port 5173
```

### 3. Run Verification Checks

```powershell
# Backend tests
cd C:\Users\Dell\StockFlow\backend
..\.venv\Scripts\pytest.exe -v

# Frontend TypeScript & production build
cd C:\Users\Dell\StockFlow\frontend
npm run build
```
