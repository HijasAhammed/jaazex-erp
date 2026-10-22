# Tenant-bound user permission grants — Phase 4D-3B1A

This is an additive authorization mechanism, not a replacement for global roles. No public
permission-management route exists. No populated database migration or provisioning is
part of implementation/testing approval.

## Schema and ownership

Migration `20261013180000_tenant_user_permission_grants` adds a unique `(id,companyId)` user
index and `user_permission_grants`. Each grant has companyId, userId, permissionId,
grantedByUserId, reason and creation timestamp. `(companyId,userId,permissionId)` is unique.

A composite FK `(userId,companyId) -> users(id,companyId)` prevents cross-company target
ownership even through direct SQL, and restricts moving granted users into another tenant.
Additional FKs validate company, permission and author. The platform author can belong to
the platform company; authorization of that author is checked by the internal service.
There are no historical data updates/backfills or role changes in the migration.

Deleting a grant target/company cascades its grants; deleting the author or permission is
restricted while referenced. No deletion/revocation workflow is introduced by this increment.
The new user index requires a maintenance window; it is not created concurrently.

## Shared effective permissions

`effective-permissions.service.ts` exports one hydration graph and one pure resolver.
Registration, login, refresh validation, current-user responses and authentication middleware
use it. The returned `user.permissions` array is a stable sorted, deduplicated union of
existing role permissions and tenant/user-bound grants. No role identity is changed.

The resolver rejects mismatched authenticated company identity, company relationships,
grant user/company/permission ownership, missing grant data or malformed permission names.
Request middleware checks the JWT company against the current database user. Refresh also
checks refresh-record ownership before rotation. Permissions are not embedded in JWT claims;
backend requests resolve them live. Existing role-based COMPANY_ADMIN checks, active-user
checks and Super Admin permission bypass remain unchanged. Module/subscription gates still
apply independently, even when a user has valid grants.

The existing frontend permission contract remains `user.permissions: string[]`. After a
future approved grant, refresh `/auth/me`/the existing profile loader to update UI visibility.
No frontend redesign or automatic session revocation is required.

## Internal provisioning

`UserPermissionGrantService.provision(input, authority)` requires explicit operator
authorization and a database-verified ACTIVE SUPER_ADMIN in an active company. Ordinary
tenant administrators cannot provision grants, even to themselves. Targets must be active
customer users belonging to the explicitly selected active company; platform targets are
rejected. The allowlist currently contains only:

- supplier_invoices.read
- supplier_invoices.create
- supplier_invoices.finalize
- supplier_payments.read
- supplier_payments.create

Expanding this allowlist requires review. The provisioning authority is a trusted internal
argument, never request-body data. Do not add a route that accepts a caller-supplied actor ID
or authorization boolean. The local operator must have protected migration-role credentials
and explicit approval; the script is not an end-user interface.

Provisioning serializes per tenant/user and locks actor/target user rows. Missing reviewed
permission definitions, grant rows and the mandatory `TENANT_USER_PERMISSIONS_GRANTED`
audit entry are written in one transaction. Audit failure rolls back the entire operation.
Existing definitions, role mappings, grants, author/reason/timestamps and permissions are not
overwritten. Repeated/concurrent requests return existing grants without duplicate rows or
duplicate creation audits. No-op requests do not create an audit event because no grant changes.

The seed definition no longer automatically adds the two supplier invoice permissions to
global COMPANY_ADMIN. It still defines the permissions and preserves all existing role
mapping rows; it does not revoke historical global grants. Any environment that previously
seeded these permissions globally needs a separately approved audit/correction. Never run a
blanket seed on the populated development database for provisioning.

## Guarded isolated-development launcher (future approval only)

`npm.cmd run dev:isolated:grant-permissions -- ...` calls the internal CJS launcher. Before
configuration loading, it requires `USER_PERMISSION_GRANTS_AUTHORIZED=true` in the current
session plus `--authorize-user-grants`. It requires explicit company code, target user UUID,
platform actor UUID, permission names and a 10–500 character reason. Unknown/duplicate
arguments, unsupported permissions and password arguments are rejected.

It loads only the protected isolated migration configuration (no backend/.env fallback),
verifies database/role identity and ownership using the existing guarded verifier, and
requires the completed tenant-grant migration before provisioning. It refuses production
mode. No launcher or provisioning service was executed against populated development data.

Conceptual invocation; replace IDs only after separate provisioning approval:

```powershell
$env:USER_PERMISSION_GRANTS_AUTHORIZED = 'true'
try {
    npm.cmd run dev:isolated:grant-permissions -- --authorize-user-grants --company-code 'JZX-IND-000003' --user-id 'TARGET_USER_UUID' --actor-id 'PLATFORM_ADMIN_UUID' --permission 'supplier_invoices.read' --permission 'supplier_invoices.create' --reason 'Separately approved supplier draft access'
} finally {
    Remove-Item Env:USER_PERMISSION_GRANTS_AUTHORIZED -ErrorAction SilentlyContinue
}
```

This uses the protected local credential; no password CLI argument is accepted. Knowing a
platform actor UUID alone is insufficient: the operator must control the protected database
credential and explicitly authorize the local operation. Backend/API users have no access
to this mechanism.

## Rollout prerequisites

1. Keep the isolated backend stopped. Authentication now queries the new grant table and
   fails closed if the migration is missing; do not deploy this code before its schema.
2. Approve a fresh 11-migration backup/recovery rehearsal, read-only migration preflight,
   checksums/ownership checks, writer coordination and the additive migration separately.
3. Apply only the approved grant migration, then verify 12 completed migration checksums,
   composite FK, uniqueness, indexes and unchanged business/account/permission baselines.
4. Review runtime database privileges: the new grant table should be SELECT-only for the
   application runtime role. Provisioning writes must use the protected migration/operator
   role. Existing default privileges may otherwise give runtime DML on new tables. This
   privilege adjustment requires separate approval; no populated role privileges changed.
5. Under separate provisioning approval, identify the exact target user and active platform
   administrator; capture all companies' effective permission baselines; run the guarded
   allowlisted operation once and reconcile its audit/grants and other users' access.
6. Restart/check the isolated backend only when explicitly approved. Refresh frontend profile
   state and verify authenticated tenant-scoped GETs plus module denials. Supplier tax
   readiness and invoice creation remain separate approvals.

Rollback after grants exist is not automatic. Restoring old code alone would ignore grants;
the old code would still honor any global role permissions. Removing the schema/indexes or
grants requires separate approval and protected recovery planning.

All automated verification uses newly created guarded `jaazex_erp_test_*` databases; fixture
users, reference seeding, grants and audit fault injection exist only there. Original and
recovery databases are never accessed. Separately authorized deployment-readiness checks
may query only the guarded populated isolated development database in READ ONLY transactions.


## Phase 4D-3B2A ? finalization provisioning readiness

The reviewed allowlist now contains supplier invoice read/create/finalize and supplier payment read/create
permissions only. CLI and service accept one to five distinct entries; unrelated permissions
remain rejected. A finalize-only operation preserves existing read/create grants. It does
not imply read access: finalization requires both supplier_invoices.read and
supplier_invoices.finalize, plus the independent Purchasing module/subscription gate.
All operator, active actor/target, tenant ownership, transaction, idempotency and mandatory
audit checks remain unchanged. No public endpoint or global role mapping is introduced.

Under separate populated provisioning approval, reverify the isolated database, all 12
migrations, exact target user/company and active platform actor. Capture current permissions
and business baselines. Run the reviewed CLI with only --permission supplier_invoices.finalize
and an approved audit reason. The existing transaction resolves or creates its definition,
adds only a missing user grant and writes its mandatory audit. Do not seed global roles.
No schema migration or additional runtime database grant is required.

Provisioning alone does not reload the running server. The previously running backend
predates the finalization route and needs a separately approved guarded restart. After that,
refresh /auth/me normally; permissions are resolved from the database, without token forging
or a password reset. Supplier invoice creation/finalization and tenant tax corrections remain
separate authorizations. Automated acceptance uses disposable databases and synthetic fixtures.
