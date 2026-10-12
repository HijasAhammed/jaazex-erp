# Jaazex ERP — Phase 2: Authentication, Security & Multi-Tenancy Architecture

## 1. Executive Summary & Objective

Phase 2 establishes a high-security, production-oriented authentication, authorization, and multi-tenant isolation foundation for **Jaazex ERP SaaS**. The architecture is engineered to support regional organizations across India and the United Arab Emirates with strict logical data isolation, enterprise-grade cryptography, and seamless onboarding.

---

## 2. Security & Cryptography Standards

### 2.1 Password Hashing (Argon2id)
- **Algorithm:** Argon2id (OWASP recommended standard for password hashing).
- **Configuration:**
  - Memory cost: 64 MB (`65536` KiB)
  - Time cost: 3 iterations
  - Parallelism: 4 threads
- **Security Guarantees:** Plaintext passwords are never persisted in the database, logged in audit logs, or echoed in API responses. Verification is constant-time via the Argon2 native implementation.
- **Password Strength Rules:** Minimum 8 characters, at least 1 uppercase letter, 1 lowercase letter, 1 number, and 1 special symbol.

### 2.2 JWT Access & Refresh Token Architecture
- **Bearer Token Security Model:**
  - Clients authenticate requests using HTTP `Authorization: Bearer <accessToken>`.
  - Access tokens are short-lived (`15m` by default) containing minimal claims (`sub`, `userId`, `companyId`, `role`, `jti`, `tokenType: 'access'`).
  - Refresh tokens are long-lived (`7d` by default) and mapped to database session records in `refresh_tokens`.
- **Database Refresh Token Security:**
  - Raw refresh tokens are **never** stored in plaintext. They are hashed using SHA-256 (`tokenHash`) before persistence.
  - Refresh tokens support **token rotation** (each refresh invalidates the previous token and issues a new pair).
  - **Token Reuse Detection:** Uses `familyId` tracking. If a revoked token is replayed, all tokens within that family are instantly revoked, and an `ACCESS_DENIED` security audit event is triggered.

### 2.3 Company Activation Code System
- **Format:** `JZX-ERP-XXXX-XXXX`.
- **Cryptographic Storage:** Plaintext activation codes are never stored in the database. Only an HMAC-SHA256 hash salted with `ACTIVATION_CODE_SALT` is stored (`codeHash`).
- **Single-Use & Atomicity:** Codes are marked `CONSUMED` inside the registration database transaction (`maxUses` enforced).
- **Rate-Limiting & Obfuscation:** The `/api/v1/auth/verify-activation-code` endpoint is rate-limited, and errors prevent brute-force code enumeration.

### 2.4 Sequential Company Identifier Generation
- **India:** `JZX-IND-000001`, `JZX-IND-000002`...
- **UAE:** `JZX-UAE-000001`, `JZX-UAE-000002`...
- **Concurrency Safety:** The generation sequence uses PostgreSQL atomic row-locking on `company_sequences` (`INSERT ... ON CONFLICT DO UPDATE RETURNING`). Two concurrent company registrations are guaranteed to never produce colliding IDs.

---

## 3. Multi-Tenant Logical Isolation Model

Every company record in Jaazex ERP is isolated by tenant.
1. **Never Trust Client Company ID:** Request headers, URL query parameters, and JSON payloads (e.g., `req.body.companyId`, `req.query.companyId`, `req.params.companyId`) are **never** trusted for tenant identity.
2. **Context Resolution:** The user's active tenant (`req.company.id`) is resolved exclusively from the verified JWT access token and database profile lookup.
3. **Tenant Access Guard (`requireTenantAccess`):** Rejects any request attempting to provide an explicit `companyId` differing from `req.company.id` with `HTTP 403 (TENANT_ISOLATION_VIOLATION)`.
4. **Data Isolation:** All database mutations and queries filter strictly by `req.company.id`.

---

## 4. Roles & Permissions (RBAC)

### 4.1 Initial System Roles
- `SUPER_ADMIN`: Global system administrator with universal access.
- `COMPANY_ADMIN`: Tenant organization administrator with full administrative authority within their company.
- `MANAGER`: Department manager with operational read/write access.
- `EMPLOYEE`: Operational personnel with read permissions.

### 4.2 Seeded Permissions Matrix
- **Users:** `users.read`, `users.create`, `users.update`, `users.delete`
- **Customers:** `customers.read`, `customers.create`, `customers.update`, `customers.delete`
- **Products:** `products.read`, `products.create`, `products.update`, `products.delete`
- **Inventory:** `inventory.read`, `inventory.create`, `inventory.update`, `inventory.delete`
- **Invoices:** `invoices.read`, `invoices.create`, `invoices.update`, `invoices.delete`
- **Reports:** `reports.read`
- **Settings:** `settings.manage`

---

## 5. Security Audit Logging

Security-sensitive lifecycle events are recorded in `audit_logs`:
- `LOGIN_SUCCESS`
- `LOGIN_FAILED`
- `LOGOUT`
- `PASSWORD_CHANGED`
- `ACCOUNT_CREATED`
- `COMPANY_CREATED`
- `ACTIVATION_USED`
- `TOKEN_REFRESH`
- `ACCESS_DENIED`

**Credential Redaction:** The audit service automatically strips and redacts passwords, password hashes, raw tokens, and activation code secrets before persistence.

---

## 6. API Endpoints Reference

| Method | Endpoint | Protection | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/register` | Rate Limited (15/hr) | Onboard company & admin using activation code |
| `POST` | `/api/v1/auth/login` | Rate Limited (20/15m) | Authenticate user and issue tokens |
| `POST` | `/api/v1/auth/logout` | Optional Bearer | Revoke active refresh token |
| `POST` | `/api/v1/auth/refresh` | Rate Limited (60/15m) | Rotate refresh token and issue new token pair |
| `GET`  | `/api/v1/auth/me` | `requireAuth` | Fetch current user & company profile |
| `POST` | `/api/v1/auth/verify-activation-code` | Rate Limited (30/15m) | Check activation code status |
| `GET`  | `/api/v1/tenant/profile` | `requireAuth`, `requireTenantAccess` | Tenant profile with cross-tenant check |
| `GET`  | `/api/v1/tenant/company-data` | `requireAuth`, `requireTenantAccess` | Isolated company dataset |
| `GET`  | `/api/v1/tenant/admin-only` | `requireAuth`, `requireRole` | Admin role verification |
| `GET`  | `/api/v1/tenant/reports-check` | `requireAuth`, `requirePermission` | Granular permission check |
| `GET`  | `/api/v1/health` | Public | Live system & PostgreSQL database health probe |

---

## 7. Frontend User Interface

- **Login Page (`/login`):** Professional sign-in with show/hide password, rate limit and validation errors handling, and password recovery placeholder.
- **Company Onboarding (`/register`):** Multi-tenant registration supporting India & UAE, password validation, activation code check, and celebratory Company ID badge display (`JZX-IND-000001` / `JZX-UAE-000001`).
- **Activation Page (`/activate`):** Interface to verify subscription activation codes (`JZX-ERP-XXXX-XXXX`) with distinct states (Valid, Invalid, Expired, Consumed).
- **Protected Workspace Shell (`/workspace`):** Authenticated application layout with company badge, role badge, navigation tabs (Overview, Security, Health), and sign-out action.
- **Route Guard (`ProtectedRoute`):** Guarantees unauthenticated users cannot access protected views.

---

## 8. Verification & Test Suite

The test suite covers 22 integration tests:
```bash
npm run test:isolated
```
All tests pass successfully:
- 19 Phase 2 Authentication, Security, and Multi-Tenancy tests
- 3 Phase 1 Base Health & Diagnostic tests
- Concurrency test verifying non-colliding Company IDs across parallel calls
- Cross-tenant isolation verification and tampering rejection tests

