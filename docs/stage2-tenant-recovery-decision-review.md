# Stage 2 tenant migration — recovery and abort decision review

> **NO-GO / DRAFT ONLY / NO AUTHORITY TO CONNECT, RESTORE OR DEPLOY.**
> This source-only decision tree requires separate owner, DBA, security,
> and operator review. No hosted or protected backup was obtained, tested
> or restored. The source has **18** migrations while the protected Stage 2
> launcher pins **13**; preserve UNEXPECTED_LOCAL_MIGRATION.

See the [readiness gates](stage2-tenant-migration-production-readiness-checklist.md)
and [historical preflight](stage2-tenant-history-readonly-preflight-review.md).
CI transaction rollback is NOT an independent backup restore, an RTO/RPO
measurement or an authorization to roll back protected data.

## Required evidence BEFORE separate future authorization

- [ ] Exact approved target alias, PostgreSQL version, environment, tenant
  scope and change window, without credentials or personal identifiers.
- [ ] Independently signed change-control resolution of protected Stage 2
  13/18 migration pin/checksum mismatch. Do not modify checksums, history,
  fixture initializer, guarded launcher or checkpoint here.
- [ ] Immutable commit SHA, exact SQL/constraint manifest, reviewer, and
  named operator/incident commander with time-bounded permissions.
- [ ] Explicit business owner-approved RTO/RPO numbers, retention, access
  boundaries and write-loss/replay policy; do not invent thresholds.
- [ ] Completed actual backup plus an independently verified RESTORE into
  an isolated destination, with data/tenant/ledger/audit reconciliation
  and measured recovery time. A provider green status is NOT a restore test.
- [ ] Inventory and authority to fence ALL API replicas, workers, cron,
  background posting, integrations and old/new Prisma Clients.
- [ ] DBA-reviewed lock/statement timeouts, WAL/replication, storage,
  long-running transaction waits and source-data integrity preflight.
- [ ] Independent DB/security and owner sign-offs for each specific stage,
  named abort/restoration authority, escalation channel and expiry.

## Independent backup and isolated-restore evidence acceptance criteria

**Evidence remains entirely MISSING/UNVERIFIED.** A CI transaction abort
must never be relabelled backup success. The future authorized DBA and
independent reviewer need an immutable package that demonstrates:

| Evidence field | Reviewer must verify | Failure response |
| --- | --- | --- |
| Origin and scope | Approved target alias, tenant set, PostgreSQL version, schema/migration SHA, backup method, provider/account identity without credentials | STOP on unknown/wrong source or unapplied migration state |
| Backup completion | Backup ID, consistent snapshot/PITR position, start/finish UTC, checksum/integrity status, encryption and key custody, retention/expiry and independent location | STOP on missing/expired/inaccessible point |
| Restore isolation | Different approved restore destination, no connected business writers, permitted roles, distinct network and connection verification | STOP if restore targets original/production or unknown destination |
| Restored history and constraints | Matching migration IDs/checksums, tables, uniqueness, FKs (including column-specific converted-order delete), trigger state and roles/RLS | STOP on semantic/catalog drift |
| Tenant and GL data | Before/after aggregate row counts and selected digests, quotation/journal tenant links, posted debit/credit totals, source document links, idempotency and audit coverage | STOP on unexplained count/digest mismatch |
| Recovery performance | Actual measured restore start/finish, WAL/PITR lag, measured data-loss exposure and separately signed numeric RTO/RPO objectives | STOP if targets unmeasured or breached |
| Post-snapshot writes | Enumerated writes since recovery position, reconciliation/replay/compensation scope, observed gaps and business owner acceptance | STOP if newer writes cannot be accounted for |
| Evidence integrity and sign-off | Immutable redacted evidence reference, UTC collection times, collector, independent DBA/security review, approved retention and named restore decision authority | STOP without independent authorization |

**Review cases that must be rejected:** backup exists but no isolated
restore; restored cluster version differs without an approved
compatibility analysis; row count matches but FK/audit/ledger differs;
unclear cutover write exposure; an untested point-in-time recovery
claim; missing key custody; restored copy still reachable by old
writers; expired operator authority or an unreviewed 13-vs-18 pin.

**No actual evidence is supplied or inspected here.** Synthetic CI
can enforce only document completeness rules and fictional rollback
invariants; independently measured restore behavior requires separate
approved recovery infrastructure and cannot be inferred from CI.
## Offline recovery evidence packet structural validator (not a restore)

The pure, side-effect-free reviewer at
`backend/scripts/stage2-recovery-evidence-review.cjs` checks only
the **shape of metadata supplied for independent review**.
Companion in-memory tests at
`backend/tests/stage2-recovery-evidence-review.test.cjs`
include fake but complete records and missing/invalid references.
Even a structurally complete record returns
`executionAuthorized: false` and `protectedReadAuthorized: false`.

It rejects reuse of the protected target as the restore destination,
missing isolation, connected production writers, missing or placeholder
evidence fields, mismatched operator/reviewer identities, malformed
commit SHA, impossible backup/restore UTC chronology and zero duration.

**Limit:** strings and boolean declarations are not independently
verified proof. An operator could populate every field with fiction.
A structural PASS therefore never verifies a backup, an isolated
restore, key custody, real ledger consistency, RTO/RPO or owner
approval. The separate signed evidence and environment verification
gates above remain NO-GO.
## Cross-linked recovery evidence consistency (still NOT verified)

An expanded offline structural validator checks that the claimed restore
uses the **same backup ID** and **same immutable migration manifest**
recorded for the source, with a *different* restore artifact ID and
destination alias. Alias and reviewer comparisons are case-insensitive.
It rejects impossible UTC dates, backup retention that expires before
restore/review, review claimed before restore completion, a declared
restore duration inconsistent with timestamps, and declared RTO/RPO
values exceeded by the packet's own numeric measurements.

**These comparisons do not verify the truth of any field or authorize**
a protected read, backup, restore, deployment or migration. The
numerical checks compare only self-reported metadata; real RTO/RPO
measurement, PITR integrity, cryptographic evidence and approvals
still require independently controlled recovery infrastructure.
## Recovery decision matrix (review, not commands)

| Failure point | Evidence to preserve | Default response | Never assume |
| --- | --- | --- | --- |
| Unexpected migration/checksum fingerprint | Approved manifest, catalog state, stopped process | **NO-GO**, do not start schema change | Do not repin or baseline to force PASS |
| CREATE TRIGGER timeout or blocked writer | Catalog trigger state, lock waits, transaction status | Fence incompatible writers, verify DDL outcome before DBA-reviewed retry | No blind retry or assumption it committed |
| Nullable child phase with missing tenant guard | Null/mismatch counts, active writer versions, trigger inventory | Close unsafe write path, preserve evidence, escalate for explicit forward/abort decision | MATCH SIMPLE alone does not stop NULL bypass |
| Partial backfill or FK validation failure | Batch boundaries, rejected rows, active writes, FK validity | Stop, reconcile partial state and approve resolution separately | Never delete business records to force a pass |
| Removing a guard with old Prisma writers | Writer/worker inventory, rejected writes, trigger state | Retain compatible bridge or freeze writers under operator control | Never roll back application alone under NOT NULL |
| NOT NULL/index/lock timeout | DDL transaction/catolog status, lock graph and latency | Stop and verify actual committed state; seek independently approved retry | No automatic timeouts override |
| Post-cutover tenant/audit or ledger mismatch | Tenant anomalies, ledger balances, audit history and newest writes | Fence traffic, preserve data, invoke independent incident commander | DDL reversal is not enough to repair links |
| Application downgrade or replica failover | Old/new Client revisions and live errors, replica positions | Maintain compatible writer protection and reviewed traffic fence | Old nested Client will not automatically survive NOT NULL |
| Missing/invalid independent restore evidence | Backup object, restore copy ID, checksums/digests, timings | **NO-GO**, independently test recovery before any further stage | Dashboard label is not a verified recovery point |
| Emergency restore after new business writes | Approved RPO, exact new writes, replay/compensation plan | Close/fence writers; require explicit owner+DB/security restore decision | Restoring a snapshot can lose newer writes |

## Conditional recovery branches — NONE authorized

1. Preserve read-only evidence, UTC clock, approved target alias, exact
   stage SHA, catalog state, writer versions and redacted audit stream.
2. Independent DBA assesses whether the attempted step never started,
   was atomically aborted, partially applied, or committed, and whether
   the legacy writer guard is still active.
3. The authorized incident commander selects *one* independently reviewed
   option only after required approval: verify and retry a no-op, a
   narrow forward correction, or a separately authorized restore from
   an independently tested point. This document selects NONE.
4. A recovery decision must quantify new writes since the recovery point
   and any replay, compensation or manual business reconciliation.
5. Independent verifier compares tenant IDs, FK catalogs, journal/GL
   totals, source document links, audit, migration history and versions.
6. Traffic may reopen only with recorded owner/DB/security sign-off,
   valid old/new writer compatibility and approved monitoring window.
   Otherwise the system remains STOP / NO-GO.

## Evidence register (all pending)

| Field | Actual state |
| --- | --- |
| Approved target / stage SHA | **MISSING** |
| Incident commander / independent DBA and security | **UNASSIGNED** |
| Last verified backup and isolated restore ID | **NOT TESTED** |
| Measured RTO/RPO and potential unreplayed writes | **NOT MEASURED** |
| Fenced API/worker/write inventory | **NOT VERIFIED** |
| Tenant/ledger/audit integrity after recovery | **NOT VERIFIED** |
| Decision + expiry + authority to reopen | **NOT GIVEN** |

**Final decision: NO-GO.** Nothing here authorizes any protected
database inspection, DDL, cloud resource, backup restore or deployment.
