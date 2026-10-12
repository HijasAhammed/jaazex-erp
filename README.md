# JAAZEX ERP — Commercial Multi-Tenant SaaS Platform

[![Node.js Version](https://img.shields.io/badge/Node.js-v22.14+-blue.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-v5.7+-3178C6.svg)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-v18.3+-61DAFB.svg)](https://react.dev/)
[![Express](https://img.shields.io/badge/Express-v4.21+-000000.svg)](https://expressjs.com/)
[![Prisma](https://img.shields.io/badge/Prisma-v6.4+-2D3748.svg)](https://www.prisma.io/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind-v3.4+-38B2AC.svg)](https://tailwindcss.com/)

**Jaazex ERP** is a modern, scalable, production-ready Multi-Tenant Cloud ERP system engineered for small, medium, and enterprise businesses. 

Initially targeting businesses in **India** (with native INR, GST, and Indian compliance) and expanding to the **United Arab Emirates / Dubai** (with AED, FTA VAT, and bilingual support), followed by international markets.

---

## 🏗️ Architecture Highlights

- **Decoupled Modern Monolith / Monorepo:** Separate, clean layers for `backend/`, `frontend/`, and `database/`.
- **Strict Row-Level Multi-Tenancy:** Company identity is extracted exclusively from cryptographically signed session tokens / JWTs—never trusted from URL params or request payloads.
- **Full-Stack Type Safety:** TypeScript across both backend and frontend, paired with Zod runtime schema validation.
- **Prisma ORM with PostgreSQL:** ACID transaction guarantees for financial ledgers, invoice settlements, and immutable inventory stock movements.
- **Enterprise Security Hardening:** Helmet headers, CORS policies, centralized error sanitization, and structured audit trail.

---

## 📂 Project Structure

```
jaazex-erp/
├── backend/                    # Express.js REST API (TypeScript)
│   ├── prisma/                 # Prisma database schema and migrations
│   ├── src/
│   │   ├── config/             # Zod environment validation, logger, DB connection
│   │   ├── controllers/        # HTTP controllers (Health, Auth, Tenancy, etc.)
│   │   ├── middleware/         # Error handler, request logger, 404, auth guards
│   │   ├── routes/             # Versioned REST routes (/api/v1/...)
│   │   ├── utils/              # Standard response formatters, AppError
│   │   ├── app.ts              # Express application factory
│   │   └── server.ts           # Server bootstrap & graceful shutdown
│   └── tests/                  # Automated integration & unit test suite (Vitest)
│
├── frontend/                   # React 18 + Vite + Tailwind CSS Single Page Application
│   ├── src/
│   │   ├── components/         # Reusable UI components & Health Dashboard
│   │   ├── services/           # Axios HTTP client & API service layer
│   │   ├── types/              # Frontend TypeScript definitions
│   │   ├── App.tsx             # Root application & TanStack Query provider
│   │   └── main.tsx            # Vite DOM entry
│   └── vite.config.ts          # Vite build & development proxy configuration
│
├── docs/                       # Architectural documentation & technical guides
├── .env.example                # Unified environment variable template
├── package.json                # Workspace scripts for unified orchestration
└── README.md
```

---

## 🚀 Quick Start Guide

### Prerequisites
- **Node.js:** `v20.x` or `v22.x` (LTS recommended)
- **npm:** `v10.x` or later
- **PostgreSQL:** `v14+` running locally or via a cloud provider (Neon, Supabase, AWS RDS, Docker)

### 1. Clone & Setup Environment

```bash
# Clone the repository
git clone <repo-url>
cd "Jaazex ERP/Code"

# Copy environment variables
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

### 2. Install Dependencies

You can install all dependencies across the entire monorepo:

```bash
# Root install (links workspaces)
npm install

# Or install individually
cd backend && npm install
cd ../frontend && npm install
```

### 3. Generate Prisma Client

```bash
cd backend
npx prisma generate
```

### 4. Run Development Servers

Run backend and frontend concurrently from the root directory:

```bash
npm run dev
```

Or run them in separate terminals:

```bash
# Terminal 1: Backend API (runs on http://localhost:5000)
cd backend
npm run dev

# Terminal 2: Frontend Client (runs on http://localhost:3000)
cd frontend
npm run dev
```

---

## 📡 API Health Endpoint

Once running, verify backend connectivity:

- **Browser / cURL:** `http://localhost:5000/api/v1/health`
- **Frontend Dashboard:** Open `http://localhost:3000` to view the live health monitor.

Sample Response:
```json
{
  "success": true,
  "message": "Jaazex ERP API is operational",
  "data": {
    "service": "Jaazex ERP API",
    "version": "1.0.0",
    "status": "healthy",
    "timestamp": "2026-10-05T16:21:09.183Z",
    "uptimeSeconds": 42,
    "database": {
      "status": "connected",
      "latencyMs": 4,
      "message": "PostgreSQL database is connected and responsive"
    },
    "system": {
      "nodeVersion": "v22.14.0",
      "platform": "win32",
      "memory": {
        "heapUsedMB": 38.45,
        "heapTotalMB": 52.12,
        "rssMB": 84.18
      }
    }
  }
}
```

---

## 🧪 Testing & Verification Scripts

| Command | Action |
| :--- | :--- |
| `npm run type-check` | Runs TypeScript compilation verification across backend & frontend |
| `npm run lint` | Runs type/lint checks on both projects |
| `npm run test:isolated` | Creates a separate local database and runs the backend test suite safely |
| `npm run build` | Builds both backend (tsc) and frontend (Vite) for production distribution |

---

## 📋 Development Roadmap

- [x] **Phase 1: Project Foundation** (Workspace, TypeScript, Express, Vite, Tailwind, Prisma setup, Health API)
- [ ] **Phase 2: Authentication & Security** (Argon2id hashing, Dual JWT tokens, Session management)
- [ ] **Phase 3: Multi-Tenancy Engine** (Company ID format, Row-level isolation middleware, Tenant testing)
- [ ] **Phase 4: RBAC & User Management** (Granular permissions matrix, Role assignment)
- [ ] **Phase 5: Activation Code & Onboarding** (Cryptographic activation codes, 5-step onboarding wizard)
- [ ] **Phase 6: CRM** (Customers, Vendors, India GSTIN & UAE TRN validation)
- [ ] **Phase 7: Products & Inventory** (Categories, Units, Barcodes, Low stock alerts)
- [ ] **Phase 8: Sales Workflow** (Quotation → Sales Order → Invoice → Payment)
- [ ] **Phase 9: Inventory Engine** (Multi-warehouse, Immutable stock movement ledger)
- [ ] **Phase 10: Purchasing Workflow** (Purchase Orders, GRN, Bills, Vendor settlements)
- [ ] **Phase 11: Finance & Expenses** (Expense categorization, Aging receivables/payables)
- [ ] **Phase 12: Business Reports** (Sales, Purchases, Inventory, GST/VAT summaries)
- [ ] **Phase 13: Executive Dashboard** (Real-time analytics, KPIs, Activity stream)
- [ ] **Phase 14: Jaazex Platform Super-Admin** (Tenant management, Code generator, Subscription tiers)
- [ ] **Phase 15: Production Hardening** (Full E2E test suite, Audit log viewer, Performance tuning)

---

&copy; 2026 Jaazex Technologies. All rights reserved.

## Security setup before first upload

See [pre-GitHub security cleanup and approval plan](docs/pre-github-security.md).
Runtime secrets must be independently generated; template values are not runnable credentials.
Run `npm run test:isolated` for database-writing tests. Do not push the existing history until the sanitized-history plan is approved.
