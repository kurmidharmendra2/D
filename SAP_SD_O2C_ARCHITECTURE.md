# SAP SD – Enterprise Order-to-Cash (O2C) Architecture

## 1. Upgrade Scope & UI Preservation
This upgrade enhances the existing **SAP SD** module inside Dharmendra.ai Studio ERP into an end-to-end Order-to-Cash backbone integrated directly with **SAP MM/WM**, **SAP PP**, and **SAP FI**.

- **100% existing UI preserved**: all 7 original tabs, forms, modals, buttons, theme, typography, and colors in `SapSdView.tsx` remain untouched.
- **Additive Fiori tabs**:
  - `Executive Cockpit & AI` (`cockpit_ai`)
  - `Customer 360°` (`customer_360`)
  - `Pricing & ATP` (`pricing_atp`)
  - `Delivery, Pick & PGI` (`delivery_pgi`)
  - `Control Tower, Returns & Export` (`tower_returns`)
- **Centralized E-Way Bill**: A4 E-Way Bill generation & printing stays centralized inside **SAP FI** (`EwayBillPrintView.tsx` → `SapFiCoView.tsx` `tab === 'eway'`) with direct cross-linking from SD deliveries and invoices.

## 2. Database Schema & Persistence
Additive PostgreSQL migration **`/supabase/migrations/008_sap_sd_o2c_enterprise.sql`** introduces 10 tenant-scoped tables with `FORCE ROW LEVEL SECURITY` (`organisation_id`):
1. `sd_enterprise_areas` (`SO01`/`SO02`, channel, division, plant, shipping point)
2. `sd_pricing_conditions` (`PR00`, `K004`, `K005`, `K007`, `RA00`, `KF00`, `INSU`, `PACK`, `ZSUR`, `REBATE`)
3. `sd_inquiries` (pre-sales inquiry tracking & quotation conversion)
4. `sd_contracts` (value/quantity contracts & rebate accruals)
5. `sd_deliveries` (partial/complete outbound deliveries, FEFO batch, HU packing, PGI `601`/`602`, POD)
6. `sd_customer_payments` (append-only partial/full receipts with `Dr Bank / Cr AR` GL)
7. `sd_return_orders` (mandatory pharmaceutical `QUALITY_INSPECTION` gate before `653` restock + Credit Note GL)
8. `sd_export_docs` (FX rate, Incoterms, LC, LUT/Bond, Shipping Bill, Bill of Lading, GST treatment)
9. `sd_gst_einvoice_logs` (append-only IRP payload log honestly flagged `PENDING_EXTERNAL_API`)
10. `sd_credit_releases` (append-only audited credit override log)

All 10 collections are hydrated in `server/erpStore.ts` and included in `TENANT_COLLECTIONS` inside `server/backupService.ts`. Append-only records (`sdCustomerPayments`, `sdCreditReleases`, `sdGstEinvoiceLogs`) are locked against `superAdminOverrideDelete`.

## 3. Server Architecture & API Endpoints
- **`server/sdEngine.ts`**: Condition-technique pricing & GST split (`INTRA_STATE`, `INTER_STATE`, `EXPORT_LUT`, `EXEMPT`), expiry/QA-aware ATP with FEFO ranking and PP supply visibility, credit exposure & risk scoring, Customer 360°, Dispatch Control Tower, Revenue Assurance, Executive Cockpit, and explainable advisory-only AI query engine.
- **`server/sdMutations.ts`**: Atomic O2C mutations integrated into `server/erpMutations.ts`, enforcing duplicate Customer PO blocking, credit holds & audited release overrides, pick/pack & expiry gates before PGI `601`, idempotency protection, balanced double-entry GL (`Dr == Cr`), authorized PGI reversal `602`, overpayment prevention, and mandatory QA disposition on returns `653`.
- **Authenticated REST Endpoints (`server/erpRoutes.ts`, mounted at `/api`)**:
  - `GET /api/sd/cockpit`
  - `GET /api/sd/customer-360`
  - `GET /api/sd/dispatch-tower`
  - `GET /api/sd/revenue-assurance`
  - `GET /api/sd/atp`
  - `POST /api/sd/ai-query` (strictly `advisoryOnly: true`)

## 4. Verification
Run full verification:
```bash
npx tsx server/sdO2cLifecycle.test.ts
npx tsx server/ppPiLifecycle.test.ts
npx tsx server/wmEwmGmp.test.ts
npx tsx server/p2pBackbone.test.ts
npm run test:integrity && npm run test:security
```

## 5. Pending External Integrations & Credentials
The ERP never fakes external government or banking responses. The following remain honestly flagged pending external provisioning:
- **PostgreSQL / Supabase (`DATABASE_URL`)**: Required to execute migrations `001`–`008` in live DB mode.
- **GST E-Invoice (NIC / IRP) & E-Way Bill Portal API**: Logged as `PENDING_EXTERNAL_API` / `NOT_CONFIGURED` until live GSP/IRP credentials are configured; printable A4 E-Way Bill remains available inside SAP FI.
- **Notifications (WhatsApp / SMS / SMTP)**: Not configured in this environment.
- **Bank / Payment Gateway & Auto-Reconciliation**: Receipts are recorded manually with balanced GL postings; live bank feed webhooks pending credentials.
- **Transporter GPS / Telematics**: Shipment status & POD are recorded inside the Dispatch Control Tower; live GPS webhook feed pending provider credentials.
