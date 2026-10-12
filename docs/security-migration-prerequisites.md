# Security migration prerequisites — review

Implemented locally on 2026-10-12; not deployed. No live migration, secret activation,
account change, revocation, owner provisioning, credential/role change, Git-history
operation or push was performed. Active environment files remain unchanged; the
protected staged candidate and DPAPI rollback artifact were not edited or activated.
Existing insecure active values still fail startup validation.

Do not deploy this backend against live data before the controlled cutover: legacy
codes deliberately fail closed until their policy and historical salt are configured.

**Implemented behavior**

- Issuance uses 16 random bytes (128 bits), encoded as four groups of eight hexadecimal
  characters after `JZX-ERP-`. It always uses primary `ACTIVATION_CODE_SALT`. Arbitrary
  custom codes are rejected. At cutover, primary configuration must use the staged new salt.
- Historical code formats use only optional `ACTIVATION_LEGACY_SALT` through a frozen
  allowlist. A singleton PostgreSQL policy binds record IDs, salt fingerprints and
  explicit UTC start/end. Constraints enforce a positive lifetime of at most 14 days;
  triggers reject UPDATE, DELETE and TRUNCATE. Restarts or configuration changes cannot
  extend it. Mismatched salts disable the bridge. No automatic configuration occurs.
- The known seeded record is excluded by the configurator, database constraint,
  verification and consumption. Legacy records must remain ACTIVE, unused, single-use,
  unexpired, without consumption timestamp or company linkage. IDs alone are insufficient.
- Consumption first acquires a row lock, then performs a fresh conditional UPDATE.
  This checks the database wall clock after lock waits, including the bridge deadline.
  A legacy claim upgrades that record's HMAC to the primary salt and consumes it.
  Audit inserts share the registration transaction: audit failure rolls back the
  claim and tenant/user/token creation. No bulk rehash operation exists.
- Audits contain `recordId`, not code/hash: `ACTIVATION_CODE_CREATED`, `ACTIVATION_USED`,
  `LEGACY_ACTIVATION_MIGRATED`, `ACTIVATION_BRIDGE_CONFIGURED`. Configuration audit records
  counts and UTC dates. Verification does not mutate activation records.
- Public verification gives the same generic failure for malformed, missing, expired,
  consumed, revoked and ineligible codes. Registration consumption failures are generic.
  Valid-code confirmation remains available for the existing onboarding workflow.
- Verification and registration share PostgreSQL-backed atomic attempt counters:
  30 per IP and 300 globally per 15 minutes outside tests. Counters survive restarts
  and work across instances. Identity keys hash the IP instead of storing it directly.
  Storage failure closes access with 503 before lookup; throttling returns 429.
  Tests exercise small limits directly; isolated HTTP suites use larger budgets.
  Existing login/refresh limiters remain process-local.
- Frontend inputs accept both formats; custom-code issuance was removed. Failed JWT
  refresh clears tokens and authentication state and leads protected customer/owner
  routes to a sign-in-again notice. One shared promise settles waiting requests;
  malformed responses cannot hang requests or cause infinite retries. Old refresh
  responses cannot restore credentials after logout or a later sign-in.
- Startup and registration no longer seed. Missing registration reference data returns
  503. Explicit `npm run seed:reference -w backend` installs roles/permissions/modules/
  plans only. Customer-subscription backfill was removed; no users/codes are created.
  This command was not run against live data.
- The isolated test runner supports optional `TEST_DATABASE_ADMIN_URL` independently
  of application credentials. It creates and retains a fresh local `jaazex_erp_test_*`
  database, migrates only that target, and never resets/drops a database. The root
  `test:isolated` script also runs frontend regression tests.

**Complete file manifest for this task**

This manifest distinguishes this implementation from the substantial pre-existing
uncommitted ERP work. No dependency versions were changed.

| Area | Changed files |
| --- | --- |
| Database | `backend/prisma/schema.prisma`; `backend/prisma/migrations/20261012120000_security_migration_prerequisites/migration.sql` |
| Configuration | `backend/src/config/env.ts`; `backend/.env.example` |
| Backend services | `backend/src/services/activation-code.service.ts`; `backend/src/services/activation-bridge.service.ts`; `backend/src/services/security-rate-limit.service.ts`; `backend/src/services/auth.service.ts`; `backend/src/services/seed.service.ts` |
| Backend HTTP/startup | `backend/src/controllers/auth.controller.ts`; `backend/src/controllers/super-admin.controller.ts`; `backend/src/validators/auth.validator.ts`; `backend/src/middleware/rate-limit.middleware.ts`; `backend/src/routes/v1/auth.routes.ts`; `backend/src/server.ts` |
| Operator/test tooling | `backend/src/scripts/configure-activation-bridge.ts`; `backend/scripts/test-isolated.cjs`; `backend/vitest.config.ts`; `backend/package.json`; `package.json` |
| Backend tests | `backend/tests/security-migration.test.ts`; `backend/tests/auth-security.test.ts`; `backend/tests/super-admin.test.ts` |
| Frontend sessions | `frontend/src/services/api.ts`; `frontend/src/context/AuthContext.tsx`; `frontend/src/components/ProtectedRoute.tsx`; `frontend/src/components/SuperAdminRoute.tsx`; `frontend/src/pages/Login.tsx` |
| Frontend activation | `frontend/src/pages/Activate.tsx`; `frontend/src/pages/Register.tsx`; `frontend/src/pages/super-admin/SuperAdminActivationCodes.tsx`; `frontend/src/services/super-admin.service.ts` |
| Frontend tests/tooling | `frontend/tests/session-expiry.test.ts`; `frontend/vitest.config.ts`; `frontend/package.json` |
| Ignore/docs | `.gitignore`; `docs/pre-github-security.md`; `docs/security-migration-prerequisites.md` |

Prisma Client regeneration modified ignored `node_modules`; builds regenerated ignored
outputs and TypeScript caches. All source edits remain uncommitted.

**Future controlled cutover — new approval required**

1. Approve a maintenance window, exact allowlist, explicit UTC start/end, forced sign-in
   and customer communications. Repeat read-only eligibility checks for the 116 records
   previously classified as potentially legitimate; test-like timing is not permission
   to discard them. The seeded reusable record remains stored but outside the bridge.
   Any replacement/revocation/distribution needs separate authorization.
2. Verify a fresh protected database backup and configuration snapshot. Capture read-only
   counts/digests, migration state and reference readiness. Inventory all API instances,
   workers and jobs. Stop new registration/issuance and drain old processes; old code
   must not keep consuming records during the cutover.
3. Review and apply only migration `20261012120000_security_migration_prerequisites`
   using migration-operator credentials against the intended database. It creates two
   empty tables, constraints and an immutability function/triggers; no existing rows
   are changed. Runtime needs policy SELECT, limiter SELECT/INSERT/UPDATE, activation
   SELECT/UPDATE and audit INSERT, alongside reviewed ERP grants. Reserve policy INSERT
   for the cutover operator; prohibit runtime DDL, policy mutation and audit UPDATE/DELETE.
   Role creation and PostgreSQL-password rotation remain separately approved operations.
4. Prepare protected ignored `.activation-bridge-cutover.local.json` with `recordIds`,
   `startsAt`, `expiresAt`. Use reviewed UUIDs and ISO UTC strings ending in `Z`. Start
   must still be in the future when configuration runs; allow deployment margin. End
   must be later and within 14 days. Double-check: the policy cannot be edited or extended.
5. In a protected operator process, supply the staged primary salt, historical salt as
   `ACTIVATION_LEGACY_SALT`, valid JWT settings and operator DATABASE_URL. Never display
   values, pass secrets as CLI arguments or log process environments. Set
   `ACTIVATION_BRIDGE_CUTOVER_AUTHORIZED=true`, then invoke once:
   `npm run configure:activation-bridge -w backend -- <absolute-manifest-path>`.
   This inserts policy/audit only, not account/code rows. Remove operator authorization
   and credentials afterward. Do not use the insecure active configuration to run it.
6. Activate staged access/refresh JWT secrets and primary activation salt together
   across all new backend processes, with the matching historical salt for the bridge.
   Deploy the matching frontend. Old JWT signatures fail immediately, forcing sign-in;
   refresh-token rows need not be revoked or deleted. Newly issued codes use the new salt.
   Keep traffic closed until the explicit start and deployment checks pass.
7. Verify configuration in a child process without printing values; check policy existence,
   salt matches as booleans, deadline, schema/reference readiness, DB permissions and the
   durable limiter. Rehearse claims/replay/expiry in isolation. Live sign-in, refresh,
   issuance or consumption writes data and requires approval: never spend a customer's
   invitation as a smoke test. Open traffic only after those gates pass.
8. Monitor generic failures, 429/503 rates, migration audit events and pending allowlisted
   counts without exposing codes/PII. Individually approve reissuance and secure delivery
   for unclaimed legitimate invitations before expiry. No bulk revocation/delivery is
   implemented. Counters need an approved stale-row retention job; none runs automatically.
9. At the fixed end, wall-clock checks automatically reject remaining legacy claims.
   Under approval remove `ACTIVATION_LEGACY_SALT` and restart; retain policy/audit evidence.
   Do not delete records or extend the deadline. Outstanding legitimate customers need
   approved new invitations.

**Rollback limits and remaining risks**

- Restoring old JWT keys can revive still-unexpired old JWTs and rejects new-key JWTs;
  the isolated rehearsal verifies this limitation. Browser-cleared tokens are not
  restored by server rollback. Prefer traffic closure and a forward fix.
- Restoring the old primary salt disables newly issued codes and fails policy fingerprint
  checks. Never make migrated/consumed records unused or restore the unrestricted old
  verifier. Keep the new schema for a forward repair. DPAPI protects configuration,
  not rollback of claims committed after opening traffic. Removing policy/schema needs
  a separately reviewed migration; immutability prevents a casual extension.
- Legacy codes remain low entropy for the bounded window. Global throttling reduces
  guesses but can be exhausted to deny onboarding. Add trusted edge protection and
  verify reverse-proxy/IP behavior before exposure. Hashed IPs are pseudonymous.
- An owner/superuser can disable triggers; runtime must have no DDL or privileged role
  membership. The existing superuser connection and PostgreSQL-password rotation remain
  pending. Existing owner passwords and the seeded code row remain unchanged.
- Frontend localStorage tokens retain XSS exposure. Refresh-token rotation concurrency
  remains a separate backend follow-up; this task hardens activation concurrency.
  Browser handling has interceptor/state-notification tests; interactive browser,
  proxy deployment and load checks remain part of release review.
- Vite bundle-size and Prisma package-configuration deprecation warnings are non-blocking.
  The original local Git history still contains insecure templates: follow the separately
  approved sanitized sibling-repository plan before upload. No history operation ran.

**Final verification**

- Full backend suite: **213/213 passed**, across 10 files, including 34 new migration
  regression cases. Frontend session suite: **9/9 passed**. Total: **222 passing tests**.
- Both workspace TypeScript checks and production builds passed. Vite reported the
  existing bundle-size warning; Prisma reported package-configuration deprecation.
- All nine migrations deployed successfully only to fresh isolated PostgreSQL databases.
  Final full-suite target: `jaazex_erp_test_1791806140307_02b5ad89`. Earlier exploratory
  test databases are also retained; no database was reset or dropped.
- Coverage includes tenant isolation, registration/legacy replay, concurrent single- and
  multi-use claims, audit-write rollback, expiry before start/after end/while waiting
  for a row lock, immutable-policy constraints, seeded/multi-use/linked/used/expired
  exclusions, new issuance, durable limiter persistence/concurrency/outages, reference
  seeding isolation, JWT cutover/rollback limitations and frontend session recovery.
- Read-only before/after counts and complete row digests match for all **511 activation
  records, 257 refresh-token records and 191 users**. This includes the protected live
  code/session subsets and both owner accounts. Both new security tables remain absent
  from the live schema, confirming no live prerequisite migration was applied.
- Backend/frontend active `.env`, Git HEAD and Git index hashes are unchanged. Protected
  staged/rollback files were not edited. Git ignore checks cover those files, build
  outputs, dependencies and the future local allowlist manifest.
- Scan of **198 upload candidates** found no active JWT/salt values, credential-context
  matches for the current database password/URL, recognized provider-token signatures
  or private-key headers. Initial raw password-substring matches were PostgreSQL
  protocol/provider labels and safe example strings; contextual checks found no credential
  assignments. This is a targeted scan, not a guarantee against every secret format.
- Repository-wide whitespace checking still reports pre-existing extra EOF blank lines
  in unrelated files. Those changes were left alone. No staging or commits were made.

The lock-wait expiry regression initially exposed PostgreSQL evaluating eligibility
before waiting for an unchanged locked row. The implementation now locks first and
checks in a fresh statement; the final full suite passes that real concurrency test.
