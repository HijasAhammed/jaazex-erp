# Isolated local development

The isolated environment is independent of the preserved `jaazex_erp` database.
Its configuration never replaces `backend/.env` or activates the staged rotation files.
No production data was copied. No development company, user, owner, invitation or
refresh-token fixture was created. Existing customer logins will not work in this
empty environment; development accounts require separate approval.

Provisioned locally on 2026-10-12:

| Object | Name |
| --- | --- |
| Database | `jaazex_erp_dev_20261012_5862a873` |
| Runtime role | `jaazex_dev_runtime_20261012_5862a873` |
| Migration/schema owner | `jaazex_dev_migrate_20261012_5862a873` |

Both roles have independent random passwords stored using PostgreSQL SCRAM. Neither
has superuser, CREATEDB, CREATEROLE, replication, BYPASSRLS, inheritance or role memberships.
The migration role owns only the new development database. The runtime role has schema
USAGE, required table SELECT/INSERT/UPDATE, and DELETE on the five tables used by the
existing application. It cannot create schema objects, use temporary tables, change
bridge policy, alter migration history, truncate tables or rewrite audit records.
No default grants are added for future tables: review runtime grants with each new migration.
Both new roles have no SELECT or data-changing privileges on any original application table.

**Protected local files**

- `backend/.env.development.local`: runtime DB credential, independent development JWT
  access/refresh secrets and activation salt, local ports and target identity.
- `backend/.env.development.migration.local`: separate schema-owner credential and the
  development settings needed to run the explicit reference seeder.
- `backend/.isolated-dev-manifest.local.json`: non-secret setup identity/status metadata.

All three are ignored by Git. Windows ACL inheritance is disabled and access is limited
to the provisioning Windows account and SYSTEM. Do not copy these files into the upload
repository or display their values. Stopping development leaves all preserved credentials
unchanged; no rollback of `backend/.env` is needed because it was never overwritten.

**Start in foreground PowerShell terminals**

In the first terminal:

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
npm.cmd run dev:isolated:backend
```

In the second terminal:

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
npm.cmd run dev:isolated:frontend
```

Press **Ctrl+C in each terminal** to stop its server. Both launchers run their server in
the same Node process, so stopping the launcher does not leave an application child behind.
Use `npm.cmd` because the Windows PowerShell execution policy may block `npm.ps1`.
The ordinary `npm run dev` still selects the original environment and is intentionally
not the startup command for this isolated setup.

**Start and stop using explicit PowerShell process handles**

Run these in the same PowerShell session if background processes are preferred:

```powershell
$developmentRoot = 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
$developmentNode = (Get-Command node.exe).Source
$developmentLauncher = '"' + (Join-Path $developmentRoot 'backend\scripts\isolated-dev.cjs') + '"'

$backendDev = Start-Process -FilePath $developmentNode -ArgumentList @($developmentLauncher, 'backend') -WorkingDirectory $developmentRoot -WindowStyle Hidden -PassThru
$frontendDev = Start-Process -FilePath $developmentNode -ArgumentList @($developmentLauncher, 'frontend') -WorkingDirectory $developmentRoot -WindowStyle Hidden -PassThru
```

Stop only those captured processes:

```powershell
if (-not $backendDev.HasExited) { Stop-Process -InputObject $backendDev }
if (-not $frontendDev.HasExited) { Stop-Process -InputObject $frontendDev }
```

Foreground Ctrl+C permits graceful server/database shutdown. Explicit `Stop-Process`
terminates the selected development process; it does not stop PostgreSQL or unrelated Node processes.

| Service | URL |
| --- | --- |
| Frontend | `http://127.0.0.1:3001` |
| API | `http://127.0.0.1:5100/api/v1` |
| Backend health | `http://127.0.0.1:5100/api/v1/health` |
| Frontend API proxy health | `http://127.0.0.1:3001/api/v1/health` |

Ports are fixed and the frontend refuses to select another port if 3001 is occupied.
Backend and frontend bind only to loopback. The frontend origin is separate from the
existing `localhost:3000` origin, preserving its browser storage and sessions. Vite uses
only the isolated API target and receives no database/JWT settings in its environment.
Its file-serving configuration excludes backend files, local environments and keys.

**Guarded operator commands**

```powershell
npm.cmd run dev:isolated:check
# Only when intentionally installing later changes into this development database:
npm.cmd run dev:isolated:migrate
npm.cmd run dev:isolated:seed
```

Migrations and reference seeding were already completed during setup; they are not part
of normal startup. Each command validates the fixed protected configuration, local host,
development DB prefix, selected role and actual PostgreSQL identity/privileges before
acting. Production mode, the original database, unexpected roles, missing configuration,
non-public schemas and URL routing overrides are rejected. No fallback to the original
environment or inherited database URL occurs. The application config loader also skips
the original `.env` entirely in isolated mode and retains the existing security validator.
Prisma CLI may announce `.env` loading, but its DATABASE_URL is explicitly supplied only
after target/role verification and cannot fall back to that file's application URL.

The one-time setup script refuses to overwrite existing files and only creates fresh
development objects. Do not rerun it to reset this environment. It performs no destructive
cleanup after failures. Setup does not provision an owner or seed reusable activation codes.
`ACTIVATION_LEGACY_SALT` and cutover authorization are absent, and bridge policy remains empty.

**First development owner: explicit approval required before running**

The guarded owner command uses the protected runtime development configuration only.
It rejects the original database, production mode, migration-role credentials and legacy
compatibility settings before loading the application database client. It checks actual
PostgreSQL identity and permissions before prompting. The standalone owner script also
requires validated isolated configuration and never loads `backend/.env` as a fallback.
No seeding occurs during owner provisioning; the reference roles must already exist.

After separate approval, choose your own email and display name and run this in an
interactive PowerShell terminal (replace the two placeholders):

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
npm.cmd run dev:isolated:check
if ($LASTEXITCODE -ne 0) { throw 'Development database check failed.' }
$env:OWNER_BOOTSTRAP_AUTHORIZED = 'true'
try {
    npm.cmd run dev:isolated:owner -- --bootstrap-owner --email 'YOUR_EMAIL' --name 'YOUR_NAME'
    if ($LASTEXITCODE -ne 0) { throw 'Development owner provisioning did not complete.' }
} finally {
    Remove-Item Env:OWNER_BOOTSTRAP_AUTHORIZED -ErrorAction SilentlyContinue
}
```

Enter a unique password twice at the hidden prompts; prefer a password-manager-generated
password of at least 16 characters including uppercase, lowercase, digits and a symbol.
Passwords in arguments, environment variables or redirected input are forbidden. Do not
send the password in chat. The command creates only the development platform company,
one ACTIVE SUPER_ADMIN and its atomic `OWNER_PROVISIONED` audit record. It neither issues
an activation code nor signs in. Existing owners or a prior provisioning audit close
bootstrap permanently; existing customer emails are rejected without promotion.

Then start the isolated backend and frontend with the commands above and sign in at
`http://127.0.0.1:3001/login`. Super Admin login redirects to `/super-admin`.
The Customer Activation Codes page is `/super-admin/activation-codes`; its Generate Code
action calls the role-protected POST API and displays the plaintext once. Use a single-use
code with a short expiry for the first development onboarding after separately approving
issuance. Do not click Generate Code during a read-only readiness check.

Step 1 readiness inspection (2026-10-12): the exact development database above has
zero users, owners, companies, activation codes, refresh tokens and bootstrap audits.
The SUPER_ADMIN reference role has all 57 permission mappings. Catalog checks confirm
the runtime grants needed for bootstrap, sign-in, issuance and auditing. Before/after
digests matched for all 42 runtime-readable tables (285 reference rows). Original,
development, staged and rollback environment file hashes, Git HEAD and index hashes
matched; the original database was never connected to during this inspection.

Verification: 53 targeted backend tests and all 11 frontend tests passed, with database
and issuance calls mocked; no integration fixtures were created. Both TypeScript checks
and builds passed. A temporary loopback API using the verified development configuration
returned health 200/database connected, rejected unauthenticated activation listing and
issuance with 401, and accepted only the configured origin in the tested CORS preflight.
The temporary server was closed; existing processes on ports 5100 and 3001 were untouched.
Real owner creation, interactive sign-in and actual issuance remain pending approval.

The activation list currently displays persisted status: a time-expired record may still
appear ACTIVE until its status changes. Verification and consumption enforce the expiry
timestamp regardless of that display. This cosmetic issue does not block initial owner
provisioning. The owner CLI is now development-only; production bootstrap requires a
separate reviewed procedure.

**Owner CLI loader correction (2026-10-12)**

The initial owner compatibility change left two extensionless native dynamic imports in
the source CLI. The launcher registers `tsx/cjs/api`, which handles CommonJS `require`,
but native ESM resolution could not locate `../config/database` and raised
`ERR_MODULE_NOT_FOUND` after owner database preflight, before the first password prompt.
The bootstrap service import had the same latent problem. Both are now lazy CommonJS
loads after the existing guards. The earlier Vitest-only checks missed this difference.

The launcher now reports a predefined failure stage and reviewed guidance, with no raw
exception messages, stacks, module paths, URLs, identity values or secret values. Missing
`OWNER_BOOTSTRAP_AUTHORIZED=true` is a separate, earlier failure at command arguments.
Use the approval-gated PowerShell command above, including its temporary authorization
and cleanup. A quoted display name is supported. Never pipe or redirect the owner command.

Verification: new real-tsx-loader regressions failed before the fix and passed afterward.
All 62 targeted backend tests and 11 frontend tests passed without real database fixtures;
both TypeScript checks and the backend build passed. The actual npm command passed database
preflight, reached its first hidden prompt in an interactive terminal, and was cancelled
before any password was entered. Piped empty input was correctly rejected with actionable
guidance. Runtime table grants and advisory-lock permission passed read-only checks.
Before/after fingerprints matched for all 42 development tables, all existing environment
files and Git HEAD/index. Users, codes, refresh tokens and bootstrap audit counts remain
zero. No account or activation code was created, no secrets changed, and the original
database was never connected to. Existing development servers were left untouched.

**Owner authorization forwarding checks (2026-10-12)**

The launcher and owner script now share one authorization validator. It requires both
an explicit `--bootstrap-owner` argument and the environment word `true`, accepting its
case variants because PowerShell serializes `$true` as `True`. Missing/false values,
`1`, `yes`, padded values and password environment input remain forbidden. Configuration
files cannot grant or override the authorization inherited from the operator's process.
Diagnostics now distinguish missing environment authorization from a missing CLI flag.

Real-process tests prove that Windows PowerShell and npm.cmd forward literal `'true'`,
`$true`, the bootstrap flag and a quoted display name with the npm `--` separator.
Omitting that separator makes npm consume the flags before Node sees them; bootstrap
correctly refuses that invocation. These tests intercept the launcher before protected
configuration loading or database access. The reported literal-`'true'` command with
the correct separator also reached the real hidden prompt here, and was cancelled
without entering a password. Its original failure cannot be attributed to casing or
the separator without evidence from the failing terminal.

To remove npm argument forwarding from the provisioning path, the following equivalent
guarded command was also verified to reach the first hidden prompt and then cancelled.
Run it only after approval, with your own email and name:

```powershell
Set-Location -LiteralPath 'D:\JAAZEX TECHNOLOGIES\Jaazex ERP\Code'
node.exe .\backend\scripts\isolated-dev.cjs check
if ($LASTEXITCODE -ne 0) { throw 'Development database check failed.' }
$env:OWNER_BOOTSTRAP_AUTHORIZED = 'true'
try {
    node.exe .\backend\scripts\isolated-dev.cjs owner --bootstrap-owner --email 'YOUR_EMAIL' --name 'YOUR_NAME'
    if ($LASTEXITCODE -ne 0) { throw 'Development owner provisioning did not complete.' }
} finally {
    Remove-Item Env:OWNER_BOOTSTRAP_AUTHORIZED -ErrorAction SilentlyContinue
}
```

Verification: 79 targeted backend tests passed, including 15 forwarding tests with the
actual Windows npm.cmd invocation; backend TypeScript checking and build passed. All
database calls in automated tests were mocked or intercepted before access. Interactive
verification supplied no password and created no account. All database, secret validation,
one-time bootstrap, role and interactive terminal restrictions remain enabled.

**Probe execution-path correction (2026-10-12)**

The original forwarding preload required the launcher as a dependency, causing
`require.main === module` to be false, called exported parsers itself, and exited before
the real `main()` function. It also simulated an environment merge. The supplied
PowerShell probe block temporarily set authorization and replaced NODE_OPTIONS, then
restored both. Therefore its successful parser results were not an end-to-end test of a
later normal invocation, or evidence of that invocation's inherited environment.

The corrected test preload does not require the launcher, call its exported parsers,
register tsx itself or modify the environment. Node executes the real entry point and
both real argument validators. The preload forces a controlled stop at configuration
loading, before protected files or database access, and emits only boolean results.
`realMainReachedConfiguration: true` confirms this boundary was reached; exit code 1
and a configuration-stage diagnostic are expected because the probe intentionally stops.

All 16 corrected real-process tests passed, including Windows npm.cmd and a sequence
where temporary authorization succeeds and its removal makes the subsequent invocation
fail at command arguments. Separately, normal startup with literal `'true'` in the same
PowerShell block reached the password stage and rejected piped empty input; after removing
authorization, the same command failed at command arguments. No password was supplied.
The TypeScript loader is registered after argument validation, so it cannot cause this
initial authorization-stage refusal. An existing NODE_OPTIONS preload could affect a
process before entry, but no such cause has been established for the reported attempt.

The exact earlier failing process environment was not captured. Its failure cannot be
conclusively attributed to variable cleanup, casing, npm, a preload or another terminal.
The verified safe next diagnostic is the normal guarded launcher with authorization set
and empty redirected input in the same block; it must stop at the password stage without
creating an account. Do not infer authorization for later commands after a cleanup block.
All 42 development table fingerprints and protected environment/Git fingerprints matched
the previous verification; users, codes, refresh tokens and bootstrap audits remain zero.
No runtime provisioning or security code was changed in this probe correction.

**Verification and changed files**

- All nine existing migrations applied to the new database. Only reference data was seeded:
  4 roles, 57 permissions, 16 modules and 3 plans (with reference relationship rows).
- The development database has zero users, companies, activation records, refresh tokens,
  bridge policies, audit records and rate counters after read-only verification.
- Backend regression suite: 231 passed, including 18 development launch-guard tests.
  Frontend suite: 9 passed. These 240 tests ran separately from the development DB;
  automated fixtures were created only in `jaazex_erp_test_1791808707842_40a3d4ed`, which
  is retained. No database was reset or dropped.
- Backend and frontend TypeScript checks and production builds passed. Existing Vite
  bundle-size and Prisma package-configuration deprecation warnings remain non-blocking.
- Read-only before/after counts and complete row digests matched for all 41 original
  database tables. Active backend/frontend environment and original Git HEAD/index hashes
  matched. Existing credentials, account records and Git history remain untouched.
- Windows ACL and new-role privilege checks passed. Live API/frontend smoke results are
  recorded below.

Final smoke verification passed with the actual restricted runtime role: backend health
HTTP 200 with database connected, frontend HTTP 200, frontend TypeScript source transform
HTTP 200, and frontend API proxy health HTTP 200. An unauthenticated profile request
returned HTTP 401. Vite denied an encoded direct request for the protected runtime
environment with HTTP 403. The initial optional file probe timed out during cold frontend
startup; after dependency transformation completed it passed without configuration changes.
The exact PowerShell background start/stop commands above were also exercised successfully.
All verification servers were stopped afterward.

A final scan of 203 source candidates found no exact matches for existing/staged/new
local secrets or database connection strings, credential-context password matches, or
recognized provider-token/private-key signatures. This targeted scan is not a guarantee
against every possible secret format. The new secrets are present only in ignored,
access-restricted local files.

Created source files: `backend/scripts/isolated-dev-config.cjs`,
`backend/scripts/isolated-dev.cjs`, `backend/scripts/setup-isolated-dev.cjs`,
`backend/tests/isolated-development.test.ts`, `docs/isolated-development.md`.

Modified: `.gitignore`, `package.json`, `backend/src/config/env.ts`,
`backend/src/server.ts`, `frontend/vite.config.ts`.

The three protected ignored files listed above were created locally. Build outputs/caches
were regenerated only under ignored locations. No dependency versions, lockfiles or migration
sources were changed. Nothing was staged, committed, pushed or copied to the sanitized upload repository.
