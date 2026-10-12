# Pre-GitHub security cleanup

Security migration prerequisites are now implemented locally and remain undeployed.
See [implementation, complete file manifest and controlled cutover](security-migration-prerequisites.md).
That report supersedes the activation-concurrency and startup-seeding limitations below;
credential activation, live migrations, owner changes and GitHub upload remain pending approval.

Date: 12 October 2026 (Asia/Calcutta).

## Backup and protected state

Verified backup: `D:/JAAZEX TECHNOLOGIES/Jaazex ERP/Jaazex-ERP-security-backup-20261012-162439`.
440 files were compared by SHA-256. Includes `.git`, ignored local environments,
untracked source and all migrations. Reinstallable dependency/build/cache directories
were excluded. This backup contains old credentials: keep it private and never upload it.
No existing application database records, account credentials, sessions or activation
codes were changed. Git history, index and remotes are untouched. No push was performed.

## Implemented changes

- Environment templates contain database placeholders and independent-secret instructions.
- Runtime requires all three secrets, at least 32 characters, sufficient character
  diversity, no recognized development/placeholder markers and no shared secrets.
  Validation reports field names rather than values. Applies to every environment,
  including production. Existing local insecure secrets are deliberately not rotated.
- Reference seeding creates no privileged users and no fixed activation code.
  Seeding failures propagate instead of being reported as success.
- Owner bootstrap requires both `OWNER_BOOTSTRAP_AUTHORIZED=true` and
  `--bootstrap-owner`. Only `--email` and `--name` are accepted as additional arguments.
  Passwords must be entered twice in an interactive terminal with output muted;
  CLI/environment passwords and redirected input are rejected.
- Bootstrap serializes attempts with a PostgreSQL transaction advisory lock, refuses
  any existing Super Admin, a prior owner-bootstrap audit record, or any existing user with the requested email, never
  updates customer/owner accounts and requires a successful audit write.
- Tests use generated passwords and dedicated platform fixtures instead of a seeded
  production-style privileged login. Bootstrap rejection tests mock database access.
- Git ignores environment variants, private keys/certificates, common credential
  files, database backups and generated test reports. Safe environment templates remain tracked.

## Safe test workflow

From the repository root: `npm run test:isolated`.
The runner reads the local connection configuration, allows local PostgreSQL only,
creates a uniquely named `jaazex_erp_test_*` database, applies `prisma migrate deploy`
to that database and runs Vitest with fresh ephemeral secrets. No database reset,
seed CLI, owner provisioning CLI or database drop is performed. The database is
retained for review. PostgreSQL database-creation permission is required.

Direct `npm test` requires an explicitly configured `TEST_DATABASE_URL` pointing to
a separate local `jaazex_erp_test_*` database with migrations already applied. The
configuration rejects a missing URL, a normal application database, remote hosts,
non-public schemas and the same database as the application. Test files run sequentially
to avoid shared reference-seeding races. Use a dedicated restricted test PostgreSQL
role for ongoing development; the initial local verification uses the existing local
connection role solely to create and access the new test database.

## Credential rotation proposal ? separate approval required

1. Schedule a maintenance window and take a database backup using an authorized process.
   Inventory deployment environments and existing privileged accounts without exposing secrets.
2. Replace the local/default database role password with a strong independent value.
   Update `backend/.env` and deployment secret stores together. Reconnect the application;
   already-open connections may remain valid until closed. Prefer a least-privilege app role.
3. Generate independent random JWT access and refresh secrets. Install them atomically.
   Existing access and refresh JWTs become invalid; all users must sign in again. Existing
   refresh-token rows can remain for audit or be revoked in a separately approved operation.
4. Plan activation salt rotation BEFORE replacing it. Existing activation hashes cannot
   be verified with the new salt. Because plaintext codes are not stored, existing hashes
   cannot simply be rehashed. Reissue affected unused codes and securely distribute them,
   or separately implement a temporary dual-salt verification migration. Already registered
   tenants remain registered. Do not automatically revoke codes during cleanup.
5. Identify any default-password Super Admin and reset its password through a separately
   authorized recovery process; preserve the account and customer records. Explicitly
   revoke its sessions if approved. Bootstrap intentionally refuses to serve as a reset tool.
6. Review any previously seeded reusable activation code in the existing database and
   approve its replacement/revocation separately. Removing its seed source does not revoke it.
7. Remove temporary bootstrap authorization from operator environments after use.

The protected local `backend/.env` still contains the old database password, JWT
secrets and activation salt. Startup now fails for those insecure secret values;
this is intentional until rotation is approved. No values are reproduced in this document.

## Sanitized Git history proposal ? explicit approval required

The sole Phase 1 commit still contains insecure template credentials. A cleanup commit
alone does not remove them from history. Do not push the existing branch yet.

Recommended: after approval, create a NEW sibling upload directory containing only
reviewed tracked/untracked project files selected using the updated ignore rules.
Exclude `.git`, all local environments, dependencies, builds and the backup. Scan that
copy, initialize a new `main` repository, create one sanitized initial commit, and
configure `https://github.com/HijasAhammed/jaazex-erp.git` as its remote. First verify
that remote has no existing history; if it does, stop and review integration instead
of overwriting it. Inspect the
staged file list and new commit tree before requesting separate push approval.

This leaves the original repository and full old history recoverable locally, with
no force push or rewrite of the existing repository. The new upload history will
start at the sanitized project snapshot. If preserving Phase 1 as a distinct public
commit is preferred, approve rewriting its template blobs in a separate copy instead;
that changes commit hashes and needs its own verification. Neither operation has run.

## Remaining risks outside this cleanup

- Existing accounts/codes may still use old defaults until approved rotation.
- Prior code-review findings concerning concurrent activation consumption, refresh
  rotation and financial/stock read-modify-write operations require focused follow-up.
- Frontend refresh tokens remain in localStorage and are exposed to successful XSS.
- Several ERP screens still show demonstration data; this is not a production-readiness review.
- Private repository access does not make committed credentials safe.

Phase 4D-2 has not been started.

## Verification results

- Full-stack TypeScript checks passed.
- Backend and frontend production builds passed. Vite reported a bundle-size warning;
  it is not a failed build and is unrelated to credential exposure.
- Eight migrations applied successfully to the new isolated database
  `jaazex_erp_test_1791802857447_cd6dcdb9`.
- Full integration suite: 178 tests passed across nine files, including 13 initial
  security regression tests. The final targeted security run passed all 14 tests after adding a persistent
  bootstrap-audit check; all 179 current test cases have passing coverage across these runs.
- No existing application accounts were provisioned or modified. Super Admin fixture
  accounts exist only in the isolated test database. Owner-bootstrap tests mock the database.
- Backup contains original history and local environment files. Protect it as sensitive.

The final scan also removed the previously seeded activation code from the public
activation screen and documentation. Its existing database record was not revoked.

Final upload-candidate scan: 190 tracked/untracked files; no matches for the old local
connection URL, JWT secrets, activation salt, seeded owner password, seeded activation
code or recognized provider-token/private-key signatures. Database URL matches are
placeholders only. Pattern scanning is not a guarantee against every secret format.
The ignored backend/frontend environments and Git HEAD/index are byte-for-byte
unchanged from the backup. History still needs the approved sanitized-copy operation.
Production configuration was separately exercised in child processes: missing secrets
and existing insecure secrets were rejected, independent random secrets were accepted,
and no configured secret values appeared in the captured diagnostics.
