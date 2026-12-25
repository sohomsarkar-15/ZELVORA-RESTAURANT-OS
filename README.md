# Zelvora Restaurant OS (v3.1)

A multi-tenant, role-based **Restaurant Operating System** built with **FastAPI + SQLAlchemy + WebSockets** and **React + Vite**. Any restaurant worldwide can sign up, customize currency & taxes, set up floors/tables & secure QR codes, manage inventory, staff HR & payroll, daily goods expenses, and 1+ year P&L ledgers.

## Role Demo Credentials (The Olive Room)

- **Super Admin (App Owner)**: `admin@zelvora.io` / `Zelvora@Admin2026` *(set via `ZELVORA_SUPER_ADMIN_EMAIL` / `ZELVORA_SUPER_ADMIN_PASSWORD`)*
- **Restaurant Owner**: `owner@theoliveroom.in` / `Olive@1234`
- **Manager**: `manager@the-olive-room.zelvora` / `Staff@1234`
- **Waiter**: `waiter@the-olive-room.zelvora` / `Staff@1234`
- **Chef / KDS**: `chef@the-olive-room.zelvora` / `Staff@1234`
- **Cashier / POS**: `cashier@the-olive-room.zelvora` / `Staff@1234`
- **Inventory Manager**: `stock@the-olive-room.zelvora` / `Staff@1234`

## Run Locally on Windows

### 1. Backend (`http://127.0.0.1:8000`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
```

### 2. Frontend (`http://localhost:5173`)
```powershell
cd frontend
npm install
npm run dev
```

## Deploy Live (Free Cloud Setup: Render + Vercel)

1. Push this folder to a GitHub repository.
2. **Backend + PostgreSQL on Render:**
   - In Render Dashboard → **New +** → **Blueprint** → select your GitHub repo (`render.yaml` auto-configures `zelvora-api` + `zelvora-db` PostgreSQL + secrets).
   - Copy your live backend URL (e.g. `https://zelvora-api.onrender.com`).
3. **Frontend on Vercel:**
   - In Vercel → **Add New Project** → select your GitHub repo.
   - Set **Root Directory** to `frontend`.
   - Add Environment Variable: `VITE_API_URL` = `https://zelvora-api.onrender.com` (no trailing slash).
   - Click **Deploy**.
