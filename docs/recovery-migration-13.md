This launcher is restricted to migration `20261013200000_supplier_payment_idempotency` on recovery database `jaazex_erp_dev_recovery_20261014_000437`. It is deliberately unsuitable for another recovery database or a development rollout.

It pins the local PostgreSQL 16 cluster identifier, server address/port, recovery database OID, existing owner, protected restore report hash, backup hash, all twelve installed migration checksums and migration 13's checksum. It requires a matching restored business/schema/privilege baseline, no other recovery sessions, and two explicit operator confirmations. It never connects to the original database or the populated development database.

The recovery restore omitted ownership and privileges. The existing protected `postgres` owner credential in `backend/.env` is loaded only after argument authorization. Its original database pathname is replaced before constructing any connection. The ordinary development migration role cannot migrate this recovery database. No ownership, role memberships or grants are changed by the launcher.

The Prisma child receives a restricted environment, a recovery-only connection URL in memory, and an isolated temporary migration directory containing exactly the reviewed thirteen migration files. It does not load the project's `.env` or inherit arbitrary Prisma/database overrides. Raw subprocess diagnostics are suppressed. The existing isolated development launcher is unchanged.

Run the database-free guard suite:

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
npm.cmd run test:recovery-migration-guards
```

The following command performs the approved recovery rehearsal, once. It is intentionally rejected after migration 13 is installed, rather than silently retrying or accepting another target:

Append `--check-only` to the npm command below to perform the complete read-only preflight without applying a migration.

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
$previousRecoveryAuthorization = $env:JAAZEX_RECOVERY_MIGRATION_AUTHORIZED
try {
    $env:JAAZEX_RECOVERY_MIGRATION_AUTHORIZED = 'jaazex_erp_dev_recovery_20261014_000437'
    npm.cmd run dev:recovery:migrate:13 -- --recovery-database jaazex_erp_dev_recovery_20261014_000437 --confirm-migration13
    if ($LASTEXITCODE -ne 0) { throw 'Recovery migration stopped. Inspect the safe error code; do not automatically retry.' }
} finally {
    $env:JAAZEX_RECOVERY_MIGRATION_AUTHORIZED = $previousRecoveryAuthorization
}
```

Verification is written to `migration13-recovery-verification.json` in the existing protected `Supplier-Payments-20261014_000428-155b45` backup directory. It compares all 43 business-table counts/hashes, schema changes, grants, role attributes, role memberships, database/schema/table ACLs, inventory valuation, GRN/PO links and runtime privileges. The only permitted schema differences are the two nullable SupplierPayment columns, the metadata-pair check and the two reviewed indexes. Missing recovery runtime grants remain missing and are reported; they are not repaired.

After DDL, verification disconnects the pre-migration connection pool and uses a fresh connection, avoiding PostgreSQL cached result-shape errors from pre-DDL `SELECT *` statements. A protected preflight checkpoint is saved before execution to preserve the role/ACL baseline if verification is interrupted. Errors include only a safe stage, guard code and optional SQLSTATE.

If migration execution succeeded but verification was interrupted, append `--verify-only` instead of rerunning the migration. This mode requires exactly thirteen completed checksummed migrations, performs read-only verification and never starts a Prisma migration child. The first rehearsal completed before the checkpoint safeguard was added: its recovery report explicitly records that no independent pre-DDL role-attribute snapshot was persisted. Table-grant and runtime-privilege baselines remain independently available from the restore report.

On any error, stop. The launcher never resets, drops, seeds, force-resolves or retries migrations and never automatically restores a backup. Its advisory lock coordinates launcher instances; it is not a substitute for denying unrelated administrative access during the maintenance window. The protected database and cluster identity pins are operational metadata, not credentials.

Development rollout still requires separate approval and another preflight. Its existing command is `npm.cmd run dev:isolated:migrate`; never use this recovery launcher to migrate development. Regular ALTER TABLE and index creation can block writers. Verify only migration 13 is pending, arrange an approved writer-free window, and retain the protected backup and verified recovery database.

Rehearsal outcome on 14 October 2026 (Asia/Calcutta): migration 13 completed on the approved recovery database, with all thirteen migration checksums matching. Initial verification encountered PostgreSQL's cached prepared-result error after the additive columns were installed. Execution was not retried; a fresh read-only verification completed successfully. All 43 business-table counts/hashes, inventory valuation INR 14,228.00, three user permission grants, completed GRN and received PO match the restore baseline. Both existing payment-number indexes remain intact. Recovery runtime privileges remain absent, as before migration. The protected verification report records the missing independent pre-DDL role-attribute baseline explicitly. No development migration or grant changes were performed.
