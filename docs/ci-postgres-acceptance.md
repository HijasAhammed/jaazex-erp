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
