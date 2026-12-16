# EnterpriseX — Integrated Finance, Procurement, Inventory & Sales ERP

A runnable ERP starter implementation based on the supplied Project 08 assessment brief. It includes a responsive web workspace, Express REST API, SQLite persistence for a zero-friction local demo, JWT authentication, role checks, purchasing, approvals, stock receipt, sales, invoices, payments, finance reports, audit history and a separate FastAPI journal-validation service.

> **Scope honesty:** this is a working assessment MVP, not a claim that all 15 advanced assessment areas are production-complete. The brief mandates PostgreSQL, Next.js, Redis, Docker, CI/CD, AI/RAG, deployment and extensive test evidence. This package prioritizes a local, immediately runnable implementation and intentionally does not include Docker. SQLite is used instead of PostgreSQL so the project runs locally without installing a database server. The optional Python service is separate. See `docs/ASSESSMENT-MATRIX.md` for completed and remaining work.

## Requirements
- Node.js 20 or newer and npm
- (Optional) Python 3.10+ for the analytics microservice

## Run in terminal (Windows PowerShell)
```powershell
cd EnterpriseX
Copy-Item .env.example .env
npm install
npm start
```
Open **http://localhost:4000**.

## Demo login
- Email: `admin@enterprisex.local`
- Password: `Admin@123`

Change the demo password and set a strong `JWT_SECRET` before using outside a local demo. The database is created automatically at `data/enterprisex.db` and demo vendor/product data is seeded on first run.

## Optional Python analytics service
```powershell
cd python-service
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
uvicorn main:app --reload --port 8000
```
- Health: http://localhost:8000/health
- OpenAPI docs: http://localhost:8000/docs
- Journal validation: `POST /validate-journal`

## Features
- Register account, sign in, sign out, current-user session endpoint; bcrypt password hashing and JWT sessions.
- Roles: admin, procurement, warehouse, sales, finance, manager. API authorization is enforced server-side.
- Dashboard KPIs, vendor and product management.
- Purchase order creation, submit-for-approval, approval/rejection and goods receipt.
- Receipt posts stock in a database transaction and prevents over-receipt.
- Sales order checks available stock, decrements inventory and creates an invoice in one transaction.
- Invoice listing and payment recording; overpayment is rejected.
- Balanced journal entries, finance summary, audit trail.
- Input validation with Zod, safe API errors, health endpoint.

## Important API routes
All `/api/*` routes except health and auth register/login require `Authorization: Bearer <token>`.
| Method | Route | Purpose |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Sign in |
| POST | `/api/auth/logout` | Sign out client session |
| GET | `/api/auth/me` | Current user |
| GET | `/api/dashboard` | Dashboard metrics |
| GET/POST | `/api/vendors` | Vendors |
| GET/POST | `/api/products` | Product catalogue |
| GET/POST | `/api/purchase-orders` | Purchase orders |
| POST | `/api/purchase-orders/:id/submit` | Request approval |
| GET | `/api/approvals` | Approval queue |
| POST | `/api/approvals/:id/decision` | Approve/reject |
| POST | `/api/goods-receipts` | Receive goods/post stock |
| GET/POST | `/api/sales-orders` | Sales |
| GET | `/api/invoices` | Invoices |
| POST | `/api/payments` | Record payment |
| GET/POST | `/api/journals` | Finance journals |
| GET | `/api/reports/summary` | Consolidated report |
| GET | `/api/audit` | Audit events |

## Tests and checks
```powershell
npm test
npm run check
```
Python tests:
```powershell
cd python-service
pytest
```

## Data reset
Stop the server, then delete `data/enterprisex.db` to recreate the demo database and seed data.

## Security and production notes
- Use HTTPS, a strong secret manager-managed JWT secret, refresh-token rotation/revocation, rate limiting, CSRF strategy if cookies are introduced, email verification, password reset and account lockout before production.
- Assign only least-privilege roles. Demo administrator is intentionally seeded for evaluation.
- Use PostgreSQL migrations, tenant/branch/warehouse scoping and row-level authorization before real multi-organization use.
- Back up and restore the database; configure monitoring and structured production logs.

## Verified test status (local build check)
The project was checked with Node.js 22.16.0. `node --check` passed for the Express server, domain module, and browser JavaScript. `node --test tests/*.test.js` passed **9/9 deterministic domain unit tests**. The HTTP integration and browser E2E acceptance matrix is documented separately and is not claimed as executed. Dependency installation could not be completed in the build environment, so the server runtime and FastAPI service still need to be launched and verified on your machine after `npm install` / `pip install`.

## Account creation and permissions
New self-registered accounts are assigned the least-privilege `sales` role. Elevated roles should be provisioned by an administrator through a controlled admin workflow; do not allow public self-registration to select manager/finance/admin roles.
