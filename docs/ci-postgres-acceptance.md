# CI-only PostgreSQL tenant isolation and transaction rollback

The workflow at `.github/workflows/isolated-postgres-acceptance.yml` creates
**only** a disposable PostgreSQL 16 service container on a GitHub-hosted
runner, bound to `127.0.0.1:55432`. It uses the database
`jaazex_erp_test_ci_acceptance` and test user `jaazex_test`.

**No existing databases are dropped or reset, and no Render, production,
preview, or other hosted database URL or credentials are used.** The scripts
refuse to run outside GitHub Actions or without an exact local CI connection
string. The checked-in Prisma migrations are deployed only after that
guard verifies the target. The service is ephemeral and disposed of by
GitHub Actions at the end of the job. All test records are fictional.

Tests in `backend/tests/postgres-tenant-rollback.test.cjs` check:
- Tenant A can list and view its customer and invoice but not Tenant B's.
- A cross-tenant update/cancel attempt fails without changing the B record.
- A real PostgreSQL audit-FK write failure rolls back stock changes and
  related movement writes in the same transaction.
- An injected audit failure in `InventoryService.createStockIssue` also
  rolls back the stock and movement writes.
- An authorized stock issue commits balance, movement and audit together.
- Cross-tenant inventory issues are blocked without changing Tenant B stock.

These are *service-level tests*. They do **not** prove PostgreSQL native
Row-Level Security (RLS), HTTP authorization, global tenant isolation,
concurrency/serialization correctness or full frontend acceptance. Those
remain separate gates. Do not merge or deploy this draft PR based on these
tests alone.

## Authenticated HTTP and session acceptance (CI-only)

`backend/tests/http-auth-tenant.test.cjs` now sends real HTTP requests using
Supertest against the Express application, with two independent Argon2id
test-user accounts and access/refresh JWTs. It checks signed-out 401, invalid
password 401, login and /auth/me profiles, per-company customer and invoice
visibility, forced company query/header rejection, cross-tenant read/cancel
rejection, non-admin denial on platform routes, Expenses and Reports permission
denial, validly signed but cross-tenant JWT claims, live module disable and
permission revocation, inactive account rejection, refresh-token rotation and
replay rejection, plus the composite foreign key preventing cross-company grants.

These run only against the fixed disposable local CI database; they neither
provision hosted tenants nor activate permissions for real users.

The HTTP tests do not replace actual browser UI testing, performance testing,
or tests for every endpoint or concurrent token refresh.
