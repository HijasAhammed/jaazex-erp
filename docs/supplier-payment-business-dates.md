# Supplier payment business dates

`paymentDate` is a calendar business date, not the instant when payment was recorded.
The API accepts a validated `YYYY-MM-DD` and returns the existing ISO timestamp shape
at `00:00:00.000Z`. PostgreSQL stores its calendar components at midnight in the
existing `TIMESTAMP(3) WITHOUT TIME ZONE` column. The insert explicitly casts bound
text to `date`, then `timestamp`, so neither the Node host nor PostgreSQL session
timezone changes those components. `createdAt` is not changed by this correction.

Previously a JavaScript Date parameter was sent as `timestamptz`; assignment into
this column used PostgreSQL's session timezone. UTC midnight consequently became
05:30 under Asia/Calcutta (04:00 under Asia/Dubai), then Prisma exposed the stored
components as UTC. This violated the date-only normalization contract.

No migration or historical rewrite is required. Existing payments and their
idempotent replays retain their persisted timestamps. Request canonicalization,
hashes, amounts and balances are unchanged. New payments use the corrected binding.
Accounts Payable aging continues to use invoice due dates and tenant-local reporting
dates; it is not a historical payment-date snapshot report.

Regression tests inject SET LOCAL timezone into real disposable-database service
transactions only. They exercise India and UAE fixtures under Asia/Kolkata,
Asia/Dubai and UTC, exact persisted/API midnight values, year boundaries, date-range
filters, partial/full settlement, replay and tenant-local overdue boundaries.
