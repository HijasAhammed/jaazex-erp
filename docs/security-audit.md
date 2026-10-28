# Jaazex ERP — dependency audit for beta (report-only)

Run `npm run security:audit` in the repo root. This performs two read-only registry
queries (explicitly including the backend and frontend workspaces plus root) and prints a `JAAZEX_SECURITY_AUDIT_RESULT` JSON line for each:
**production-dependencies-only** (`--omit=dev`) and **all-installed-dependencies**.

The results include package names, severity, whether packages are direct dependencies,
and whether npm proposes a compatible fix. A nonzero exit code from `npm audit`
can indicate known findings and is not discarded. An absent/failed registry response
is shown as `UNAVAILABLE`, never mistaken for zero vulnerabilities.

The audit prints a report during Render backend builds but is **not** a passing
security gate while known findings remain. Do not approve beta or production
on the strength of a successful compile/deploy or this report alone.

For remediation: capture the audit results; review affected execution paths and
fixed versions; update package manifests and lockfile together using npm's
resolver in an isolated checkout; run backend/frontend tests; re-audit; and only
then commit/deploy. Avoid `npm audit fix --force` without reviewing major-version
changes. The current CI/Render stage does not automatically modify packages.

The package lock currently includes Vite 6.4.3 (frontend install) and Vite
7.3.6 (hoisted transitive install), which merit review against October 2026
security advisories. Because these are build/development tools, distinguish
the risk of a publicly exposed dev server from that of a deployed static bundle.

This check does not create test invoices, database changes or permission grants.
