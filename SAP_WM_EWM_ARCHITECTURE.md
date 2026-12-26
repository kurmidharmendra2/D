# SAP WM / EWM Inspired Pharmaceutical GMP Architecture

This document summarizes the upgraded **SAP WM** module inside **Dharmendra.ai Studio ERP**, extending the existing 7 tabs (`Batch Stock FEFO`, `GRN Pre-Checklist`, `Goods Receipts`, `Store Transfers`, `Material Dispensing`, `Bin & Rack Map`, `Valuation & Cycle Count`) with a unified WM/EWM task engine, pharmaceutical GMP controls, RF handheld execution mode, and PostgreSQL schema migration `006`.

---

## 1. Phased Implementation Status

| Phase | Scope | Status |
| --- | --- | --- |
| **Phase 1 — Core Warehouse Foundation** | WH01 hierarchy, 11 pharma storage types (`902`, `Q01`, `S01`, `RM1`, `PM1`, `DSP`, `DSP-IN`, `PSA`, `REJ`, `916`, `999`), bins (`LAGP`), capacity & lock controls, Storage Units (`LENUM`) | Implemented & tested |
| **Phase 2 — Operational Automation** | Unified Transfer Order (`TO-`) / EWM Warehouse Task (`WT-`/`WO-`) engine, auto bin suggestion (`NEXT_EMPTY_BIN`, `CAPACITY_BASED`, etc.), atomic confirmation writing `MATDOC`, automatic low-bin replenishment | Implemented & tested |
| **Phase 3 — Pharmaceutical GMP** | QC/Quarantine/Expiry picking interlocks, existing BOM dispensing + potency/LOD & weighing balance modules, Dispensing Booths & mandatory Line Clearance, Partial Drum parent-child genealogy + return WT, server-side password-verified cryptographic e-signatures (`HMAC-SHA256`), append-only lock blocking even Super-Super Admin deletion | Implemented & tested |
| **Phase 4 — Advanced Enterprise** | Touch-first **RF Handheld UI** mode, Temp/RH excursion logging + optional auto-hold, Batch Recall auto-blocking across bins & SUs, searchable Forward/Backward **Batch Genealogy**, human-in-the-loop **AI Warehouse Advisory** (never auto-approves GMP actions) | Implemented & tested |
| **Phase 5 — Production Deployment** | PostgreSQL migration `supabase/migrations/006_sap_wm_ewm_gmp_foundation.sql` with `FORCE ROW LEVEL SECURITY` and atomic `confirm_warehouse_task_atomic(...)` RPC, regression tests (`wmEwmGmp.test.ts`, `p2pBackbone.test.ts`, `erpIntegrity.test.ts`, `securityHardening.test.ts`) | Migration ready; live external DB/hardware pending credentials |

---

## 2. Three Core Technical Design Decisions

1. **Hybrid WM / EWM Task Engine (`server/wmEngine.ts` + `server/wmMutations.ts`)**: Single `warehouseTasks` model supports both traditional **Transfer Orders (`TO-YYYY-XXXXX`)** and modern **Warehouse Tasks / Orders (`WT-YYYY-XXXXX` / `WO-YYYY-XXXXX`)** without duplicate tables or UI rebuilds.
2. **Server-Side Cryptographic E-Signatures (`POST /api/wm/esign`)**: Re-authenticates the signer's password server-side via `verifySecret()`, then generates a server-timestamped `HMAC-SHA256` signature bound to organisation, user ID, record ID, version, SHA-256 document hash, meaning, and reason using `server/esignService.ts`. Any post-signature change invalidates verification. `auditLogs`, `electronicSignatures`, `materialDocuments`, and `batchRecalls` cannot be deleted even via Super-Super Admin override.
3. **Atomic Inventory Integrity**: Every task confirmation atomically updates source bin weight, destination bin weight, batch location/status, Storage Unit location, `MATDOC` ledger, and tamper-evident audit trail on the server.

---

## 3. New Authenticated API Endpoints

- `GET /api/wm/executive-summary`: Real-time stock/bin utilization, open TOs/WTs, replenishment alerts, and advisory AI recommendations.
- `GET /api/wm/exceptions`: Open GMP, expiry, quarantine, temp/RH excursion, and recall exceptions.
- `GET /api/wm/genealogy?batch=...`: Forward/backward trace across GRN, QC, Storage Units, Partial Drums, Dispensing, Production Orders, and Dispatches.
- `POST /api/wm/esign`: Password-verified server-side cryptographic electronic signature endpoint.

---

## 4. Pending External Dependencies (Not Connected in This Environment)

- **Live PostgreSQL / Supabase (`DATABASE_URL`)**: Migrations `001`–`006` are authored and ready to apply once connected.
- **Physical Weighing Scales / Thermal Printers / Industrial Scanners / IoT Temp-RH Sensors**: Existing adapters and manual/verified simulation interfaces are provided; live RS-232/MQTT/ZPL hardware endpoints require plant network credentials.
- **External HSM / CA-Issued Digital Certificates (`SIGNING_KEY_REFERENCE`), Redis (`REDIS_URL`), and SMTP**: Server uses HMAC-SHA256 with configured secret until external KMS/CA keys are supplied.
