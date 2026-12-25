# Future Backend Domain Modules (Planned — NOT Implemented in Phase 1)

This directory intentionally contains only the **Phase 1 foundation modules**:
`config`, `database`, `health`, `audit`, `auth`, `users`, `roles`, `organization`.

The following domain boundaries are reserved for future approved phases:

| Module Directory | Phase | Responsibility & Core Boundary Rules |
|---|---|---|
| `beneficiaries/` | 2 | Individual & household records, immutable legal names + normalized Arabic search keys, verification statuses, keyset pagination. |
| `family-relationships/` | 2 | Household member graph, head-of-household, effective-dated relationship history, cycle prevention. |
| `duplicate-review/` | 2 | Candidate duplicate scoring (`pg_trgm` + ID/DOB/phone) and manual staff review queue. **Never auto-merge.** |
| `aid-programs/` | 3 | Humanitarian programs, funding caps, versioned eligibility rules, entitlement cycles. |
| `entitlements/` | 3 | Reproducible entitlement calculations, issuance batches, appeal/override audit trail. |
| `merchants/` | 4 | Approved merchants/suppliers, branches, contracts, strictly isolated merchant accounts. |
| `distribution/` | 4 | Vouchers/baskets, atomic redemptions (`SELECT ... FOR UPDATE` + `Idempotency-Key`). |
| `offline-sync/` | 4 | Field/merchant offline mutation ingestion, idempotent replay, conflict resolution queue. |
| `inventory/` | 5 | Warehouses, SKUs, lots/expiry dates, append-only double-entry stock movement ledger. |
| `procurement/` | 5 | Purchase requests, POs, goods receipt notes (GRN), supplier invoices. |
| `finance/` | 5 | Budgets, allocations, disbursements, merchant settlements, immutable `NUMERIC` ledger. |
| `reporting/` | 6 | Operational KPIs, materialized views, async Arabic RTL exports (CSV/PDF). |
