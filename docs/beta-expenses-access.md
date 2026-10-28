# Jaazex ERP beta — Expenses permission activation

## Current behavior

Expenses is protected by the subscribed `expenses` module entitlement and the per-user
effective permissions `expenses.read`, `expenses.create` and `expenses.update`.
A COMPANY_ADMIN role does **not** implicitly bypass those checks.

## Reviewed beta policy

For an explicitly approved company administrator, a platform operator may provision
one or more of the three Expenses permissions through the existing tenant-bound,
audited user grant mechanism. Do not modify the shared COMPANY_ADMIN role and do not
grant rights to every existing tenant. The user's other permissions remain unchanged.

The grant launcher is restricted to **isolated development environments** and requires
the authorization environment flag, an explicit CLI flag, a company code, a target
user UUID, a platform SUPER_ADMIN actor UUID, and a substantive reason. It checks
the target company's ownership and account statuses and writes an audit log. It
**must not** be pointed at the active Render preview or production database.

For activation on the hosted preview, a separately reviewed operator procedure
and runtime mechanism are required; merely deploying this commit will not change
any live permission grants.

## Beta acceptance checks (once a specific grant is authorized and applied)

1. Target company administrator receives only the requested `expenses.*` grants
   in their refreshed profile; another company administrator does not.
2. The Expenses module is present in their company's subscription entitlement.
3. The target administrator can list categories and expenses with `expenses.read`.
4. A user with only `expenses.read` cannot create or edit expenses.
5. Users of other tenants receive no access to this company's records.
6. Creating and editing fictional test expenses produces correct audit events;
   no payment or accounting posting is implied.

No existing invoices, expenses, or database permissions are modified by this
source-code change.
