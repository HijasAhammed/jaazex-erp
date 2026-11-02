# Dependency remediation candidate — 28 October 2026

This **isolated** branch is not the live Render preview branch. The user has not
approved production deployment. No database, invoices, permissions or services
are modified by the proposed dependency updates.

## Findings and proposal

- The installed frontend Vite `6.4.3` is in a vulnerable range. The Vite
  v6.4.4 patch itself has an additional advisory, so this candidate asks npm
  to install `vite@^6.4.5` in the frontend.
- The existing hoisted Vite 7.3.6 and the findings for Prisma, Zod, qs,
  body-parser, ip-address and React Router need independent review. The
  automated step uses **only non-forced, SemVer-compatible lockfile fixes**.
- Zod and React Router may require major-version changes; the automation does
  not force those upgrades or claim to fix them.
- The last standard `npm ci` output showed 16 vulnerabilities (including four
  critical), while the explicit npm audit output showed nine (five high, four
  moderate). This discrepancy is **unresolved**, not proof of remediation.

## Reproducible lockfile regeneration

The dedicated GitHub Actions workflow (if enabled and authorized) runs on this
security branch only. It resolves the updated frontend manifest, applies
`npm audit fix --package-lock-only --ignore-scripts` without `--force`,
then uses `npm ci` and compiles/tests both workspaces. Only on successful
checks does it commit the generated `package-lock.json` to this same branch.

If GitHub Actions is unavailable, do the same inside an isolated local
checkout with Node 22.23.4 and npm 10.9.9. Do not merge this branch
or deploy it until the lockfile is regenerated and verified. The branch may be
**temporarily unbuildable via npm ci** until then, because the Vite manifest
range was intentionally raised before regenerating the lockfile.

## Required approval gates

1. A committed, npm-generated lockfile that matches the package manifests.
2. Backend and frontend compilation and tests pass on that lockfile.
3. Compare both `npm ci` and detailed npm audit severity reports.
4. Independently review and remediate remaining high/critical advisories.
5. Run signed-in beta acceptance testing before merging to the preview branch.
6. No automatic production or paid-service deployment.

Production beta remains NOT APPROVED.

## Additional candidate: Vitest 4

The first isolated run updated Vite and other compatible packages and passed all
39 backend and 5 frontend tests. The next candidate raises the backend test
runner from Vitest 3 to the supported Vitest 4.1 release line. This is
intended to replace vulnerable `tinypool@1.1.1` with a version at least 2.1.2.
This is a major-version test-tool migration and remains unapproved until
npm-generated lockfile, compilation, and test results are verified.

## Additional candidate: React Router 7

The Vitest 4 and Vite updates have passed isolated builds and eliminated all
critical advisory counts in the candidate lockfile. The next isolated trial
updates React Router DOM to the patched 7.18.5 release line; this is a major
version migration and must pass TypeScript, route rendering tests, and later
manual authenticated route checks before merging. No live Render deployment.

## Additional candidate: Zod 4

A first isolated attempt updates the backend validation library to Zod
4.6.7, which resolves the remaining known high-severity advisory. It
must pass TypeScript compilation and request validation tests. If
validation APIs change or runtime semantics differ, this migration must
be reviewed separately; do not merge solely because npm audit is clean.

## Verified isolated remediation evidence — 2026-10-28

- GitHub Actions run `40670717704` passed, including regeneration of
  `package-lock.json` and a reproducible `npm ci` under npm 10.9.9.
- Backend focused tests: **40 passed**. Frontend focused tests: **5 passed**.
- `npm ci` and explicit production/full `npm audit` each reported
  **zero known vulnerabilities** on the proposed dependency tree.
- The Zod 4 migration uses `ZodError.issues`, the unified Zod 4 `error`
  parameter, and reusable base registration fields to preserve the
  tenant-user and Indian GST cross-field validation flows.
- The verified lockfile was committed as `3e558f9`. The separate CI audit
  gate is now strict to catch any future reintroduced advisories.
- This is **not** a penetration test or signed-in multi-tenant workflow
  acceptance. No merge or Render deployment has been performed.
