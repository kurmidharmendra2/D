# Dharmendra.ai Studio — SAP PP / PP-PI Architecture

## Overview
Additive pharmaceutical **Production Planning & Process Industry (SAP PP / PP-PI)** upgrade implemented while preserving 100% of existing ERP UI, routes, tabs, modals, and data compatibility.

## Components Added
- **Database Migration**: `supabase/migrations/007_sap_pp_pi_foundation.sql` (16 tables mirroring `CRHD`, `STKO`/`STPO`, Master Recipes/Phases, `C223` Production Versions, Planned Orders, `AFKO`/`AFPO`/`RESB`, MRNs `311`/`261`/`262`, `AFRU` phase confirmations, `QALS` IPQC checks, FG Handovers, Costing/Settlement `KGI2`/`KKAX`/`KKS2`/`KO88`, Deviations/CAPA) with `NUMERIC(18,4)` precision, indexes, and `FORCE ROW LEVEL SECURITY` scoped by `organisation_id`.
- **Types**: Additive TypeScript interfaces in `src/types/erp.ts` + `'PP'` added to `GlJournalEntry['sourceModule']`.
- **Pure Engine**: `server/ppEngine.ts` (default pharma work centers, configurable potency/LOD calculation avoiding double adjustment, lifecycle transition validator, MRP overview, executive summary, order trace, and advisory-only production insights).
- **Atomic Mutations**: `server/ppMutations.ts` (delegated cleanly from `server/erpMutations.ts`, dynamically resolving GL accounts via `resolveObycAccount()` and posting `MATDOC` via `nextMatDocNumber()`).
- **API Endpoints** (`server/erpRoutes.ts`):
  - `GET /api/pp/executive-summary`
  - `GET /api/pp/mrp-overview`
  - `GET /api/pp/order-trace?orderNo=...`
- **UI Panels**: `src/components/erp/SapPpPiPanels.tsx` mounted as 4 additive tabs inside `src/components/erp/SapPpView.tsx` (all 5 existing tabs preserved untouched).
- **Backup & Compliance**: All 10 collections included in encrypted tenant backups (`server/backupService.ts`). `ppPhaseConfirmations`, `ppFgHandovers`, and `ppOrderCostings` are append-only locked against `superAdminOverrideDelete`.

## Mandatory Lifecycle Covered (`server/ppPiLifecycle.test.ts`)
`Work Center -> Master Recipe -> QA Approval -> Production Version -> MRP -> Planned Order -> Process Order (CRTD) -> PREL -> REL -> MRN (261 + MATDOC + GL) -> Sequential Phases (0010–0070) -> Critical IPQC Hold & Auto-Deviation -> QA Closure -> FG GR (101) & Handover (DLV) -> TECO -> Costing & Settlement (Dr == Cr) -> CLSD`.

## Pending External Infrastructure (Not Claimed as Live)
- Live PostgreSQL execution of `007_sap_pp_pi_foundation.sql` (requires external `DATABASE_URL`).
- Physical shop-floor weighing balances, PLC/SCADA sensors, printers, and RFID/barcode hardware gateways.
- External KMS/CA digital signature certificates, Redis distributed cache/locks, and SMTP alerting.
