# Jaazex ERP — Local Development & Architecture Guide

## 1. System Requirements & Architecture Overview

Jaazex ERP uses a decoupled monorepo approach with full-stack TypeScript:
- **Backend:** Node.js v20+, Express.js v4, Prisma ORM v6, Zod, Helmet, CORS.
- **Frontend:** React v18, Vite v6, TypeScript v5, Tailwind CSS v3, TanStack Query v5, Axios.
- **Database:** PostgreSQL v14+ (row-level logical partitioning for multi-tenancy).

---

## 2. Setting Up the Database

Jaazex ERP is architected for PostgreSQL. In your `.env` file (or `backend/.env`):

```env
DATABASE_URL="postgresql://<user>:<password>@<host>:<port>/<database>?schema=public"
```

### PostgreSQL Options:
1. **Local PostgreSQL:** Run standard PostgreSQL service on port 5432.
2. **Docker Container:**
   ```bash
   docker run --name jaazex-postgres -e POSTGRES_PASSWORD=<choose_a_unique_local_password> -e POSTGRES_DB=jaazex_erp -p 5432:5432 -d postgres:16-alpine
   ```
3. **Cloud PostgreSQL:** Compatible with managed cloud instances including Supabase, Neon.tech, AWS RDS, or Azure Database for PostgreSQL.

### Prisma Migrations & Schema Updates
To push database changes or generate new migrations:
```bash
cd backend
npx prisma migrate dev --name <migration_name>
```

To regenerate the type-safe client after schema modifications:
```bash
npx prisma generate
```

To explore data interactively in Prisma Studio:
```bash
npx prisma studio
```

---

## 3. Running Development Environment

### Method A: Monorepo Orchestration (Root)
From the project root:
```bash
# Start backend and frontend simultaneously
npm run dev
```

### Method B: Independent Service Execution

#### Backend API Service
```bash
cd backend
npm run dev
```
- Listens on `http://localhost:5000`
- Auto-reloads using `tsx watch`
- Health check available at `http://localhost:5000/api/v1/health`

#### Frontend Web Application
```bash
cd frontend
npm run dev
```
- Listens on `http://localhost:3000`
- Lightning-fast HMR powered by Vite
- Connects to backend via configurable Axios client and Vite reverse proxy (`/api`)

---

## 4. Quality Assurance & Verification

### Running Automated Tests
```bash
cd backend
npm run test:isolated
```
Vitest executes integration tests testing endpoint contracts, error handling, and health probes.

### Running Type Checks
```bash
npm run type-check
```
Ensures complete full-stack TypeScript safety across backend and frontend codebases.

### Building for Production
```bash
npm run build
```
- Backend compiles via `tsc` to `backend/dist/`.
- Frontend compiles and minifies via Vite to `frontend/dist/`.

---

## 5. Security & Multi-Tenancy Principles for Developers

1. **Never trust `companyId` from client payloads:** Always use the authenticated session context (`req.company.id`).
2. **Always validate incoming payloads with Zod:** Every API controller must parse bodies, queries, and params before passing to services.
3. **Centralized Error Handling:** Never catch and swallow errors silently. Throw `AppError` subclasses with meaningful HTTP status codes and machine-readable error codes.
4. **Auditability:** Every authentication and security mutation is recorded in `audit_logs` table with credential redaction.
5. **Phase 2 Architecture Documentation:** See [docs/phase-2-authentication-security.md](./phase-2-authentication-security.md) for full details on authentication, token rotation, activation codes, and multi-tenant isolation.

