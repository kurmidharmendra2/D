# SAP MM / P2P Document Chain & Database Architecture

This document summarizes the implemented **Procure-to-Pay (P2P)** transaction backbone for **Dharmendra.ai Studio ERP**, connecting:

`PR (EBAN) → RFQ / Quote → PO (EKKO/EKPO) → Security Inward → GRN (MATDOC 101) → Quality Inspection (321/344) → Inventory → Invoice Verification MIRO (RBKP/RSEG) → Vendor Payment (BSIK/BSAK)`

---

## 1. PostgreSQL / Supabase Schema (`supabase/migrations/005_sap_mm_p2p_backbone.sql`)

All 28 new tables are additive (`CREATE TABLE IF NOT EXISTS`), use `NUMERIC(18,4)` for precision quantities/values, enforce composite unique keys, and enable `FORCE ROW LEVEL SECURITY` scoped by `organisation_id`:

| SAP Reference | PostgreSQL Table(s) | Purpose |
| --- | --- | --- |
| Org Structure | `company_codes`, `plants`, `storage_locations`, `purchasing_organizations`, `purchasing_groups` | Enterprise hierarchy |
| `MARC` / `MBEW` | `plant_material_data`, `material_valuation` | Plant storage & moving-average/standard valuation |
| `LFB1` / `LFM1` | `vendor_company_data`, `vendor_purchasing_data` | Vendor reconciliation & purchasing org views |
| `EINA` / `EINE` | `purchasing_info_records`, `source_lists`, `quota_arrangements` | Sourcing & info records |
| `EBAN` / `EBKN` | `purchase_requisitions` + `pr_account_assignments` | Requisition & account assignment |
| RFQ / Quote | `rfq_headers`, `rfq_items`, `vendor_quotations` | Bidding & quote comparison |
| `EKKO` / `EKPO` / `EKET` / `EKKN` / `EKBE` | `purchase_order_items`, `po_delivery_schedules`, `po_account_assignments`, `po_history` | PO line structure, schedules & history |
| Gate Inward | `security_inwards` | Verified gate inward prerequisite for GRN |
| `MATDOC` (`MKPF`/`MSEG` views) | `material_documents` + `material_document_headers` / `material_document_items` views | Unified S/4HANA material movement ledger |
| `RBKP` / `RSEG` | `vendor_invoice_headers`, `vendor_invoice_items` | MIRO invoices with unique `(organisation_id, vendor_id, vendor_invoice_no)` |
| `BSIK` / `BSAK` | `vendor_payments`, `payment_allocations` | Partial & full vendor settlements |
| `OBYC` | `gl_account_determination` | Configurable GL determination rules |
| Spine | `p2p_document_links` | Unique `(organisation_id, stage, doc_number)` chain spine |

An atomic PostgreSQL RPC function `verify_p2p_invoice_miro_atomic(...)` is included for transactional MIRO verification when connected to live PostgreSQL.

---

## 2. Dynamic OBYC Accounting Integration (Zero Hardcoded GL Codes)

All GRN, MIRO, and vendor payment postings resolve GL accounts exclusively through `resolveObycAccount(db, orgId, txKey, movementType, valuationClass)` in `server/p2pBackbone.ts`:

| Event | Debit Key | Credit Key | Movement |
| --- | --- | --- | --- |
| Goods Receipt (`postGrn`) | `BSX` (Inventory) | `WRX` (GR/IR Clearing) | `101` |
| QC Release (`decideQcLot`) | Stock status → Unrestricted | — | `321` |
| QC Reject (`decideQcLot`) | Stock status → Blocked + auto-blocks AP | — | `344` |
| MIRO Match (`verifyMiroInvoice`) | `WRX` + `VST` (Input GST) + optional `PRD` (Price Variance) | `VENDOR_RECON` (AP Control) | — |
| Vendor Payment (`recordVendorPayment`) | `VENDOR_RECON` | `BANK_CLEARING` | — |

Authorized Finance approvers (`fi.approve`) can edit or add OBYC rules via the **MATDOC / OBYC** tab inside **SAP MM** or via the `upsertObycRule` mutation. Every rule update is audit-logged.

---

## 3. Server-Enforced Document Chain Controls

Implemented in `server/erpMutations.ts` (preserving Maker-Checker, approval caps, and tenant isolation):

1. **PR → RFQ / PO**: Blocks RFQ or PO creation against unapproved PRs; prevents duplicate conversion of `CONVERTED_TO_PO` PRs; awards the linked RFQ when converting to PO.
2. **PO → Security Gate Inward**: `approvePo` creates a single inward gate pass and blocks duplicate approvals.
3. **Security Gate → GRN**: `postGrn` rejects unverified gate inward (unless explicitly audited super-admin override), enforces cumulative partial GRN quantity + `overDeliveryTolPct` tolerance, supports `idempotencyKey` replay protection, writes `MATDOC` (`101`), `EKBE` (`E_GR`), `QC_LOT`, `AP` bill, and updates `p2pDocumentLinks`.
4. **GRN → Quality Inspection**: `decideQcLot` records `MATDOC` `321` (Released) or `344` (Rejected). Rejecting a lot automatically sets `paymentBlocked: true` and `threeWayMatchStatus: 'BLOCKED_QC_REJECT'` on linked AP invoices.
5. **GRN + QC → MIRO 3-Way Match**: `verifyMiroInvoice` checks duplicate `(vendor, vendorInvoiceNo)`, QC rejection, billed qty ≤ GRN qty, and unit price within ±tolerance % before posting balanced GL entries.
6. **MIRO → Vendor Payment**: `recordVendorPayment` (alias of `markApPaid`) blocks `paymentBlocked` invoices, supports partial (`PARTIAL_PAID`) and final (`PAID`) settlements with `paymentMethod`/`utrNumber`/`bankReference`, and balances Dr == Cr via OBYC.

---

## 4. API & UI Integration

- **Read Endpoint**: `GET /api/mm/p2p-backbone` (auth + `mm`/`fi`/`wm`/`qm`/`gate` view check, tenant-scoped) returns `{ ok, report, obycRules, recentMatDocs, recentPoHistory, recentPayments }`.
- **UI (Additive inside `SapMmView.tsx` & `SapMmP2pPanels.tsx`)**:
  - **Create PO modal**: Optional **Link Approved PR** dropdown auto-fills material, qty, UOM, estimated price, and expected date.
  - **P2P Chain & MIRO** tab: Live integrity KPI strip, exception banner, horizontal chain cards per PO (`PR → RFQ → PO → Gate → GRN → QC → MATDOC → MIRO/AP → Payment`), **MIRO 3-Way Match** modal, and **Record Payment** modal.
  - **MATDOC / OBYC** tab: Material document ledger (`101`/`321`/`344`), `EKBE` PO history, and editable OBYC account determination table.

---

## 5. Verification & Current Readiness Status

- **Completed & Verified in Application Runtime**:
  - `supabase/migrations/005_sap_mm_p2p_backbone.sql` authored and version-controlled.
  - Server-side chain enforcement, OBYC dynamic GL engine, MIRO 3-way match, QC auto-block, idempotency, partial/full vendor payments, and UI tabs implemented.
  - End-to-end automated tests in `server/p2pBackbone.test.ts` plus existing `server/erpIntegrity.test.ts` and `server/securityHardening.test.ts`.
- **Pending External Credentials (Not Connected in This Environment)**:
  - Live PostgreSQL / Supabase connection (`DATABASE_URL`) — migrations `001`–`005` are ready to apply once provisioned; `/api/erp/health` reports readiness honestly (`PENDING_CREDENTIALS` when absent).
  - External distributed rate limiter (`REDIS_URL`), CA/KMS signing keys (`SIGNING_KEY_REFERENCE`), and external SMTP/email gateway.
