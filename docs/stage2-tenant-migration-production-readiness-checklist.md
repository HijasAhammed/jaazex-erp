# Stage 2 tenant-constraint migration — production readiness and NO-GO register

> **Status: NO-GO / PLANNING ONLY / NO APPROVAL TO EXECUTE.**
>
> This is a future operational *decision and evidence checklist*, not a migration,
> SQL script, runbook authorization, permission grant, backup instruction,
> launch approval, or representation that any protected system has been inspected.
> **No production, preview, Render, protected Stage 2 or retained database was
> queried, changed, backed up, restored or migrated for this checklist.**

**Draft security branch:** `security/dependency-remediation-20261028` (PR #1; keep
draft/unmerged). **Last reviewed synthetic CI baseline:** source commit
`62c1363`, PostgreSQL run
[#41231290203](https://github.com/HijasAhammed/jaazex-erp/actions/runs/41231290203)
and security run
[#41231290241](https://github.com/HijasAhammed/jaazex-erp/actions/runs/41231290241),
both PASS **only on disposable CI**. A future new commit must have
its own same-SHA green checks; prior passes are not transferable approval.

**Latest isolated verification (2026-11-02):** source commit
`4f7d93dd5ecbb138a16ff977059a264e19c7522d` passed
[PostgreSQL tenant/rollback CI](https://github.com/HijasAhammed/jaazex-erp/actions/runs/41457083245)
and [dependency/security CI](https://github.com/HijasAhammed/jaazex-erp/actions/runs/41457083246).
The expanded recovery-metadata tests remain **structural/synthetic only**;
they do not supply protected database access, an independent restore,
verified RTO/RPO or execution approval. Historical CI evidence above remains
historical; no approval gate is satisfied by these new runs.

**Five-migration source recheck (2026-11-02, no execution):**
`20261021180000_expense_recording` has composite tenant FKs for expense
category, optional supplier and creator. In contrast,
`20261021200000_quotations_management` links customer/creator/converted
order and line product by ID alone; `20261021220000_accounting_general_ledger`
links account parent, journal actors and line accounts by ID alone;
`20261021230000_accounting_periods_and_sales_posting` links period closer
and mapping accounts by ID alone; and
`20261021235000_supplier_finance_and_expense_posting` links new
mapping-account/category associations by ID alone. These are database-layer
tenant-ownership review gaps, **not evidence of an exploitable API path**.
Disposable CI rehearses selected proposed composite constraints, but those
candidate constraints are not checked-in protected migrations. A further
review must cover the exact composite keys, NULL/delete behavior,
historical data, Prisma writers, fixtures, grants and financial policy;
the 13-migration guard remains unchanged.

**Writer compatibility follow-up (2026-11-02, source/CI review only):**
`backend/tests/ci-prisma-tenant-compatibility.test.cjs` inventories exactly
two quotation nested-line create sites and six journal nested-line create
sites. Its temporary shadow Prisma schema/client tests require tenant IDs
on direct child creates but allow the tenant to be supplied by the parent
for nested creates. Separate disposable PostgreSQL tests rehearse both
old/new Client nested writes, cross-tenant rejection, NULL ownership
refusal, concurrent writers, and trigger install/removal lock failures.
These are *candidate-only*, not a compatible production rollout.
In the CI-only hard-cutover rehearsal, legacy nested writes continue
while the child-owner trigger is installed, then fail NOT NULL after
the trigger is removed. **Removing that guard while legacy writers are
still active is unsafe.** The proposed production migration therefore
requires an independently approved writer-version inventory, old-writer
drain or compatible bridge, lock/rollback plan, and real-browser
regression evidence; no trigger, launcher pin or canonical Prisma
schema was changed in this review.

**Protected compatibility gate:** existing browser launcher pins **13**
checksummed migrations; this repo has **18**. The deliberate
`UNEXPECTED_LOCAL_MIGRATION` refusal must remain in place.
No pin/checksum/checkpoint edits, migration history re-baselining, fixture
initialization, protected role or environment changes are implied or allowed.
Any proposal to change this guard is a distinct, separately approved project.

**Finance gates:** `INPUT_TAX_ELIGIBILITY_POLICY_UNAPPROVED` and
`EXPENSE_POSTING_POLICY_BLOCKED` remain enforced. Testing source-ledger
methods with permitted fictional CI data is **not** finance-policy approval.

## Gate vocabulary and rules

- **BLOCKED** means missing permission or evidence; do not start or retry.
- **NOT_VERIFIED** means not checked against the specified real target.
- **CI_PASS_ONLY** means synthetic, ephemeral regression evidence exists.
- **APPROVED** may be written **only** after a named, authorized decision
  and a traceable, scope-bound approval record exist. Self-assigned project
  roles in planning notes are not a formal migration approval.
- Every evidence reference needs an immutable artifact/version, timestamp
  (UTC), target identifier *without credentials*, collector, reviewer,
  scope, outcome and retention location. Store secrets and personal data
  outside this repo and redact business identifiers in shared reports.
- Every failed or ambiguous gate is **STOP / NO-GO**. Do not mark
  PASS because a later gate passes, or apply a compensating migration
  without independent authorization.

## Current decision and evidence register

| ID | Required decision or evidence | Current status | Evidence or decision to supply before progressing |
| --- | --- | --- | --- |
| G0 | Owner, infrastructure operator, migration operator, independent database reviewer, security approver and abort/restore authority identified | **BLOCKED** | Named approval identities and segregation-of-duty exceptions approved for exact scope |
| G1 | Exact intended environment / cluster, region, database ID, instance version, tenant scope, read/write boundaries and access window | **BLOCKED** | Signed scope, access controls and prohibition on unreviewed target substitution |
| G2 | Protected Stage 2 13-versus-18 migration refusal reconciled by **separate** change control | **BLOCKED** | Reviewed plan, pin/checkpoint/hash compatibility proof and explicit approval; no alteration in this PR |
| G3 | Actual target migration history, catalog, grants, active jobs and tenant data independently inspected **read-only** | **NOT_VERIFIED** | Scope-authorized preflight report with row counts and unexpected-history STOP findings |
| G4 | Tenant ownership, backfill quality and historical anomalies resolved | **NOT_VERIFIED** | Zero unexplained null/orphan/cross-company violations; reconciled before/after counts |
| G5 | Writer compatibility across old/new Prisma, nested/direct writes, trigger privileges and background workers | **CI_PASS_ONLY** | Protected-environment-equivalent rehearsal, writer inventory and reviewed old-writer drain/bridge |
| G6 | Column-specific converted-order composite FK and Prisma-generated migration diff approved | **BLOCKED** | Explicit PostgreSQL `ON DELETE SET NULL ("convertedSalesOrderId")` DDL and deletion regression; no blanket SetNull |
| G7 | Immutable candidate schema/SQL, migration sequence, checksums, reversible stage plan and DB lock review | **BLOCKED** | Separate signed design, exact SQL review and versioned operational runbook |
| G8 | Target-specific backup/retention/encryption/access plan and restore evidence | **NOT_VERIFIED** | Verified completed backup and independent *isolated* restoration with consistency and timing evidence |
| G9 | Maintenance window, writer freeze/traffic controls, time budgets, lock monitoring and stop criteria | **BLOCKED** | Approved thresholds, observers, escalation, pool/job inventories and rollback decision tree |
| G10 | Synthetic CI and independent disaster/lock/rollback rehearsal for the **exact** candidate | **CI_PASS_ONLY** | Same-commit green workflows plus independently approved realistic restore/cutover rehearsal |
| G11 | Post-change verification, tenant/audit/finance integrity, runtime grants and canary observation | **BLOCKED** | Signed read-only query plan, expected invariants, test identities and observation window |
| G12 | Owner/operator/DB/security sign-off to execute the named individual stage | **BLOCKED** | Scope-limited record with timestamp, SHA, migration IDs, target and expiry |
| G13 | Production or protected migration execution | **NOT AUTHORIZED** | No operation permitted by this document |

**Decision at creation: NO-GO.** No rows above are inferred to be approved,
and no target-specific backup, restore, historical preflight or approval is
claimed. CI_PASS_ONLY records are evidence of a technical hypothesis, not
evidence for a protected or hosted environment.

**Historical-data query review packet (UNRUN on any protected or hosted target):** [source-derived PostgreSQL SELECT examples, migration applicability matrix and redacted evidence template](stage2-tenant-history-readonly-preflight-review.md). No protected database was contacted; the examples require separate review and explicit target-scoped read authorization.

**Abort/restore decision review (NO-GO):** [staged failure matrix, isolated restore requirements and new-write reconciliation](stage2-tenant-recovery-decision-review.md). Backup, restore, cutover and recovery were NOT performed or approved.

## Pre-execution evidence packet — assemble only after scope authorization

### A. Immutable target and source inventory

- [ ] Record exact repository commit, Prisma schema hash, each existing
  migration path/checksum and any future new migration hash. **Do not**
  edit historical 13 or newer 5 migration files, migration table rows,
  checkpoint file, browser launcher pin or signed checkpoint as a shortcut.
- [ ] Read-only inventory of exact target identity, PostgreSQL version,
  extensions, table/row sizes, indexes, FK actions, triggers, RLS/ACL
  state, owners, role privileges and currently applied checksummed
  migration history. Stop on unknown/drifted/out-of-order states.
- [ ] Identify all API replicas, background queues/workers, cron jobs,
  scripts, ad hoc clients, Prisma Client generations and operators
  capable of writing quotation/journal lines. Document which instances
  can write `NULL companyId` and how they will be stopped or guarded.
- [ ] Inventory existing long-running transactions, sessions, replication
  and connection pools, and record provider-specific DDL limitations.
- [ ] Get separate approval **before** any protected read, role/grant
  inspection, cluster connection, retained-database use or cost.

### B. Historical-data integrity preflight (read-only)

For the *approved exact dataset* generate **aggregate counts and redacted
sample keys** (not customer/user PII) for these cases, per table and per
tenant where safe:

- [ ] Orphan quotation parents, customer/creator/converted-order references,
  mismatched quotation company/customer/creator and wrong-company product
  referenced by quotation lines.
- [ ] Orphan journal parents/lines and journal creator/poster vs company,
  cross-company account and journal line references; parent account
  mismatches/cycles and period closer mismatches.
- [ ] All seven company-account mapping owner mismatches, expense
  category/account mapping mismatches and nullable association semantics.
- [ ] Missing child `companyId`, parent/child tenant mismatches,
  duplicate candidate `(id,companyId)` keys, invalid FK targets and
  empty/non-null anomalies after a **read-only** dry-run of proposed
  parent-derived backfill counts.
- [ ] Null `convertedSalesOrderId` and non-null order references,
  `ON DELETE` target-column catalog semantics, and correctness of
  quotation `companyId` after sales-order deletion.
- [ ] Finance invariants: journal debit=credit, posted immutability and
  periods, source-ledger uniqueness, tenant isolation and audit coverage;
  do not try to approve blocked tax/expense posting by a preflight.
- [ ] Repeat these scans after traffic control and any approved bounded
  backfill; compare before/after row-count/digest evidence including new
  writes during the transition. Unknown or nonzero unexplained bad rows
  are **STOP**, not a request to delete data automatically.

No SQL is supplied here to run against a live database. Query text,
performance limits, statement/lock timeouts and observer privileges
must be peer reviewed for the exact schema before any authorized scan.

### C. Backup, tested restore and recovery objectives

- [ ] Owner and DBA agree retention, encryption, key custody, access
  boundaries, independent storage location, regulatory constraints and
  tested snapshot/logical/PITR approach for the actual database/provider.
- [ ] Record **completed** backup object ID, target identity, start/end
  timestamps, integrity validation and exact restore point. A provider
  dashboard label or an untested backup claim does not qualify.
- [ ] Under *separate* authorization restore into an isolated recovery
  identity with **no production writers**; compare migration history,
  schema/ACLs, critical row counts/digests, tenant links, journal totals
  and audit/sequence behavior. Never overwrite the original to test a
  restore. Protect sample data and dispose of copies by approved policy.
- [ ] Record demonstrated recovery time and data-loss exposure. The
  business owner approves actual **RTO/RPO numeric limits** before a
  window; no values are presumed from synthetic GitHub Actions.
- [ ] Validate credentials, DNS/routing and independent connection tests
  to the restored copy without exposing secrets; log who has authority
  to activate restoration and who verifies it.
- [ ] State explicitly whether post-cutover writes can be replayed
  safely after restore. A database restore can discard newer writes,
  so recovery may require closure of traffic and business reconciliation.

### D. Migration sequence and mixed-version constraints

- [ ] Independent PostgreSQL/Prisma diff of all planned additive SQL
  with exact on-delete/update behavior and index coverage. No migration
  checksum rewrites or unreviewed `prisma db push`.
- [ ] Evaluate temporary tenant guard deployment and **atomic**
  installation before allowing legacy writers to create nullable
  child company IDs. Existing composite FKs using PostgreSQL `MATCH
  SIMPLE` alone do **not** prevent wrong-company references with
  `NULL companyId`. Temporary CI triggers are a proposal only.
- [ ] Stage nullable columns only with a proven no-gap writer guard,
  then bounded parent-based backfill and recheck for late writes.
  Quotation lines inherit from quotations, journal lines from journals,
  never from unrelated product or account.
- [ ] Preserve or explicitly recreate column-specific `ON DELETE SET
  NULL ("convertedSalesOrderId")`; Prisma introspection alone loses
  its target-column subset. Fail migration review if a generated diff
  would null non-nullable `companyId`.
- [ ] Assess parent composite uniqueness and all new FKs, PostgreSQL
  version/capabilities, `NOT VALID` / `VALIDATE CONSTRAINT`,
  `CREATE INDEX CONCURRENTLY` outside transaction and invalid-index
  cleanup, planned FK/trigger DDL locks, and whether `SET NOT NULL`
  scans or acquires blocking locks.
- [ ] Demonstrate mixed old/new Client traffic, services and workers;
  test replay, audit rollback, concurrent posting, row ownership,
  transaction locks and API boundaries. Drain legacy writers **or**
  approve a retained compatible guard *before* NOT NULL enforcement.
- [ ] Set and review numeric lock/statement/transaction/connection
  timeouts and expected abort behavior. CI used a **350 ms synthetic
  lock timeout**, which is **not** a recommended live threshold.

### E. Observability, stop signals and rollback ownership

Before any authorized stage, name the observer, escalation channel,
severity threshold and evidence export for each area:

| Monitor | Minimum tracked signal | STOP / abort condition |
| --- | --- | --- |
| SQL lock contention | Waiting/granted locks, blocked DDL sessions, lock hold times, deadlocks | Any exceeded **approved** max wait, deadlock/error sequence or unknown blocker |
| Application access | Request failure/latency, HTTP 5xx and 401/403, connection-pool saturation | Unexpected sustained regression or cross-tenant access result |
| Writers and work queues | Replica versions, cron/worker count, queued jobs, rejected old-client writes | Undrained unsupported writer or unknown mutation after freeze |
| Data integrity | Null/unowned lines, FK mismatch, tenant-mapping drift, posted-ledger balance, duplicate sources | Any unexplained violation, mismatch or lost audit |
| Migration status | Exact applied IDs/checksums, catalog constraints, trigger state, retry history | Divergent state, partial operation or unexpected migration |
| Storage and recovery | Backup/restore object identity, free space, WAL/replica health, retention | Unverified recovery point or recovery capacity lost |

**Rollback decision matrix (must be tailored and signed):**

| Stage | Default safe response on failure | What must NOT happen |
| --- | --- | --- |
| Before any new DDL | Stop; keep existing services, pins and schema intact | Do not assume GitHub CI allows executing |
| Trigger CREATE/DROP timeout | Verify catalog state; keep writer fence; separately authorize bounded retry | Never assume DDL succeeded or blindly retry |
| Nullable/bridge phase | Halt writes if tenant guard unverified; collect integrity evidence; DBA chooses approved forward fix vs rollback | Never leave old writers active with unguarded nullable child IDs |
| Backfill or FK validation | Stop batches; reconcile partial completed work and active writes before independent decision | Do not delete mismatching business records to force PASS |
| After NOT NULL | Keep compatible guard or fully drained writer fleet; diagnose failures | Do not roll back app to an incompatible old Prisma Client |
| After traffic reopened | Close/fence traffic if integrity fails, preserve evidence, invoke owner-approved incident response and reconciliation | Do not assume reverting SQL or restoring a snapshot preserves newer writes |
| Irreversible data uncertainty | Restore only under explicit independent restore authority after verified recovery plan | No automatic destructive reset/drop, Prisma resolve/baseline or live data replacement |

### F. Formal authorization and execution record

The following rows are **proposed roles only**, and remain *unassigned
for operational authority* until independently confirmed. A single
person may propose to fill multiple roles, but that does not satisfy
any independent review or an explicit decision.

| Required sign-off | Decision / authorized scope | Approved identity + UTC time | Evidence reference |
| --- | --- | --- | --- |
| Business/project owner | Product impact, RTO/RPO, maintenance window, business reconciliation | **PENDING** | **MISSING** |
| Infrastructure/account owner | Exact provider/environment, spending, retention, access window | **PENDING** | **MISSING** |
| Migration operator | Actual SQL sequence, credentials, timeout/runbook, abort procedure | **PENDING** | **MISSING** |
| Independent DB reviewer | DDL/FK/index/lock review, backfill and restore verification | **PENDING** | **MISSING** |
| Security approver | Tenant isolation, grants/RLS/trigger permissions, secrets/redaction | **PENDING** | **MISSING** |
| Restore/incident authority | Restore identity, RPO/RTO, traffic fence and failover conditions | **PENDING** | **MISSING** |
| Stage 2 launcher owner | Separate 13-vs-18 migration pin/checkpoint decision | **PENDING** | **MISSING** |
| Finance policy authority | Tax credit and expense posting policy (separate scope) | **BLOCKED** | **MISSING** |

**Stage-specific approval record (blank template):**

- Proposed stage ID and objective: **UNSET**
- Exact target (non-secret cluster/database identity): **UNSET**
- Tenant scope and excluded systems: **UNSET**
- Source SHA and migration/checksum manifest: **UNSET**
- Approved window (UTC) / maximum runtime: **UNSET**
- Required read-only preflight artifact: **MISSING**
- Backup and completed isolated restore artifact: **MISSING**
- Owner/operator/independent security-DB approval evidence: **MISSING**
- Validated abort trigger and named restore authority: **MISSING**
- Runbook version and tested rollback path: **MISSING**
- Execution authorization, expiry and revocation channel: **NOT GIVEN**
- Post-stage results and independent verifier: **MISSING**
- Outcome: **NO-GO; NO STAGE AUTHORIZED**

## Source-only readiness package acceptance

- [x] Draft/CI architecture and trigger/nullable/converted-order risks
  documented in
  [additive tenant design](stage2-additive-tenant-constraints-design.md).
- [x] Disposable PostgreSQL service, mixed Prisma, tenant-trigger DDL
  lock/rollback and accounting-source rehearsal recorded on baseline
  commit `62c1363` with the two linked successful CI runs.
- [ ] Full target-scoped historical read-only preflight and reconciled anomalies.
- [ ] Approved exact-migration SQL and safety diff, independent reviewer.
- [ ] Exact-environment backup **and independently tested restore**.
- [ ] Measured lock/concurrency capacity, writer-control compatibility,
  rollback, monitoring and approved RTO/RPO thresholds.
- [ ] Stage 2 pin/checkpoint issue independently resolved with approval.
- [ ] Named and evidenced approvals for each proposed environment/stage.

**Final gate: NO-GO.** All operational checkboxes remain unchecked.
Do not execute this checklist against protected data or infer authority
from a green CI result, proposed role assignment or an informal
`ok proceed`. Review and fill only under separate explicit scope approval.
