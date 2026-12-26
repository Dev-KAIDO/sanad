# Backend Domain Module Boundaries

Implemented modules:
- **Phase 1 (Foundation):** `config`, `database`, `health`, `audit`, `auth`, `users`, `roles`, `organization`.
- **Phase 2 (Beneficiaries & Families):** `beneficiaries`, `families`, `duplicate-review`.

The following domain boundaries remain reserved for future approved phases:

| Module Directory | Phase | Responsibility & Core Boundary Rules |
|---|---|---|
| `beneficiaries/` *(implemented in Phase 2)* | 2 | Individual records, immutable legal names + normalized Arabic search keys, archive status, keyset pagination, optimistic concurrency. |
| `families/` *(implemented in Phase 2)* | 2 | Household records, head-of-household representation, history-preserving membership graph (`family_memberships`), atomic transfers. |
| `duplicate-review/` *(implemented in Phase 2)* | 2 | Explainable candidate duplicate scoring (`pg_trgm` + ID/DOB/phone/family) and manual staff review queue. **Never auto-merge.** |
| `aid-programs/` | 3 | Humanitarian programs, funding caps, versioned eligibility rules, entitlement cycles. |
| `entitlements/` | 3 | Reproducible entitlement calculations, issuance batches, appeal/override audit trail. |
| `merchants/` | 4 | Approved merchants/suppliers, branches, contracts, strictly isolated merchant accounts. |
| `distribution/` | 4 | Vouchers/baskets, atomic redemptions (`SELECT ... FOR UPDATE` + `Idempotency-Key`). |
| `offline-sync/` | 4 | Field/merchant offline mutation ingestion, idempotent replay, conflict resolution queue. |
| `inventory/` | 5 | Warehouses, SKUs, lots/expiry dates, append-only double-entry stock movement ledger. |
| `procurement/` | 5 | Purchase requests, POs, goods receipt notes (GRN), supplier invoices. |
| `finance/` | 5 | Budgets, allocations, disbursements, merchant settlements, immutable `NUMERIC` ledger. |
| `reporting/` | 6 | Operational KPIs, materialized views, async Arabic RTL exports (CSV/PDF). |
