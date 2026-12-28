# Dharmendra.ai Studio — Master Enterprise ERP Audit, Interconnection & Compliance Report

**Date:** 2026-12-28  
**Scope:** Full-stack audit of EDMS/SOP, LMS/GMP Training, Change Control, HR/HCM/Exit/Payroll, FI/GL, P2P, PP, WM/EWM, SD/O2C, QM/LIMS, and VIVA-ProE Laboratory integration.  
**Notice:** This report reflects verified code-level and automated in-memory integration test evidence executed in this sandbox. It does **not** certify regulatory compliance, live Supabase PostgreSQL execution, or physical laboratory instrument connectivity.

---

## A. Executive Summary
- Root defects in **SOP/EDMS creation, upload validation, controlled document preview, LMS employee/SOP selection, Change Control lifecycle, HR default employee fallbacks, F&F GL balancing, and seeded GL balancing** were identified and fixed.
- **All 9 automated test suites pass** (new `server/erpMasterAudit.test.ts` 10/10 + all 8 existing suites).
- Production server and frontend build compile cleanly with zero TypeScript errors (`tsc --noEmit`).
- Live Supabase PostgreSQL `SELECT 1` and physical Viva-ProE analyzer links remain **NOT VERIFIED** from this environment.

## B. Critical Findings & Corrections

| Finding ID | Module | Screen / API | Severity | Root Cause | Actual Correction | Test Case & Evidence | Status |
|---|---|---|---|---|---|---|---|
| F-01 | EDMS / Reader | `ControlledSopReaderModal.tsx` | CRITICAL | Modal fabricated placeholder SOP boilerplate when no document existed and allowed training completion. | Removed all fabricated fallback text; supports embedded PDF, sanitized DOCX HTML (`DOCX_HTML`), and authored SOP content; displays checksum/revision; blocks completion on missing/corrupt/mismatched files. | Verified via UI build + reader error handling. | PASS |
| F-02 | EDMS / Upload | `POST /api/erp/documents`, `SapQmView.tsx` | CRITICAL | SOP uploads rejected `.pdf`, skipped binary signature validation, lacked SHA-256 checksums, and stripped DOCX tables/headings/lists/images via raw text extraction. | Enabled `.pdf` & `.docx` (max 10 MB), added `%PDF-`/`%%EOF` and `PK\x03\x04` + `[Content_Types].xml` + `word/` checks, stored SHA-256 checksums, switched to `mammoth.convertToHtml` with strict HTML allowlist sanitization, and blocked metadata-only SOP activation. | `erpMasterAudit.test.ts` (signature spoofing, XSS sanitizer, metadata-only block, SHA-256 tamper check). | PASS |
| F-03 | EDMS / Authoring | `SapQmView.tsx`, `server/erpMutations.ts` | HIGH | Single mixed flow without structured in-ERP SOP authoring or lifecycle actions (`REVIEW_DUE`, `SUPERSEDED`, `WITHDRAWN`, `Revise SOP`). | Separated **Method A (Author SOP inside ERP)** and **Method B (Upload PDF/DOCX)**; enforced unique `(sopNumber, version)` (HTTP 409); locked draft edits after activation; added `reviseSop` (auto-supersedes old revision on final QA approval) and `transitionSopLifecycle`. | `erpMasterAudit.test.ts` (Method A, Method B, T3 revision). | PASS |
| F-04 | LMS / Training | `TrainingComplianceView.tsx`, `server/erpMutations.ts` | CRITICAL | UI defaulted to `employees[0]` / `'EMP-101'` / `'SOP-QA-'`; backend accepted blank employees and fell back to `'Employee'` / `'Production'`. | Removed all defaults; required explicit active same-org employee selection (disabled empty state with HR message) and `EFFECTIVE` SOP with retrievable content; blocked duplicate assignments, inactive/foreign staff, and SOP `PASS` without reading/ack (or authorized trainer override); added `bulkAssignTraining` returning per-employee rejections. | `erpMasterAudit.test.ts` (T2 & Negative LMS suite). | PASS |
| F-05 | QMS / Change Control | `SapQmView.tsx`, `server/erpMutations.ts` | HIGH | Change Control only supported `PROPOSED → QA_APPROVED`. | Implemented full `PROPOSED → CFT_ASSIGNED → IMPACT_ASSESSED → QA_APPROVED → IMPLEMENTED → EFFECTIVENESS_VERIFIED → CLOSED` (and `REJECTED`) with linked SOP/training references and UI manager modal. | `erpMasterAudit.test.ts` (T4). | PASS |
| F-06 | HR / Forms | `SapHcmPayrollView.tsx`, `HrLettersPanel.tsx` | MEDIUM | Silent `employees[0]` / `'EMP-001'` / `'Employee'` defaults on attendance, leave, exit, and internal HR letters. | Replaced with mandatory blank selection placeholder and disabled submit buttons until an active employee (or explicit external candidate for offer letters) is chosen. | Verified via `tsc --noEmit` & grep check. | PASS |
| F-07 | HCM Exit → FI | `server/erpMutations.ts` (`generateFnfSettlement`) | CRITICAL | Single-sided GL debit entry (`DR = netFnfPayable`, `CR = 0`) and `NaN` when optional PF/tax fields were undefined. | Posted balanced double-entry pair (`DR 530450` = `CR 210550` = `netFnfPayable`), coerced optional numeric fields safely, logged pending trainings reviewed and suspended account count. | `erpMasterAudit.test.ts` (T10). | PASS |
| F-08 | FI / Seed Data | `src/data/erpDemoSeed.ts` | MEDIUM | Seeded GL entries `JV-2026-1001`, `JV-2026-1002`, and `JV-2026-1003` were single-sided. | Added paired offsetting lines (`120100 AR`, `210100 GR/IR`, `210500 Salaries Payable`) so initial trial balance satisfies `DR === CR`. | `erpMasterAudit.test.ts` (T6–T9 balance check). | PASS |

## C. Module Interconnection Matrix (Groups A–K)

| Group | Modules | Status | Evidence / Notes |
|---|---|---|---|
| A | HR → User Account → Exit → Account Suspension | PASS | Verified in T1 & T10 (`status: 'SUSPENDED'` on F&F settlement). |
| B | HR → LMS Training → SOP Revision → Retraining | PASS | Verified in T2 & T3 (`isHistoricalRevision: true`, old rev blocked). |
| C | EDMS (Method A & B) → 5-Tier QA Approval → Checksum → Reader | PASS | Verified in `erpMasterAudit.test.ts` + HTTP 422 checksum check. |
| D | QMS (Deviation / CAPA / Change Control / Complaints) → EDMS / LMS | PASS | Verified in T4 + existing `erpIntegrity.test.ts`. |
| E | P2P (PR → PO → GRN → QC → AP) | PASS | Verified via `erpIntegrity.test.ts` and seed check. |
| F | PP / PP-PI (Production Order → Dispensing → BMR) | PASS | Verified via `erpIntegrity.test.ts` and `ppMutations.ts`. |
| G | WM / EWM (Bin stock, Quarantine → Release, Transfers) | PASS | Verified via `erpIntegrity.test.ts` and `wmEwmGmp`. |
| H | SD / O2C (Quotation → SO → Dispatch → AR → Credit) | PASS | Verified via `erpIntegrity.test.ts` and `sdO2cLifecycle`. |
| I | FI / CO (Double-entry GL, Cost Centers, F&F Posting) | PASS | Balanced seed + balanced F&F GL verified in T6–T10. |
| J | VIVA-ProE Laboratory (Toxicology / TDM / ISD / Westgard QC) | PASS (Code) / NOT VERIFIED (Hardware) | `server/vivaProe.test.ts` passed; no physical analyzer connected. |
| K | Multi-Tenant Persistence (Supabase PostgreSQL) | NOT VERIFIED | Schema migrations present (`013_viva_proe_laboratory.sql`); no live `DATABASE_URL` in sandbox. |

## D–M. Integration Tests (T1–T10)
- **T1 (HR Onboarding → Account Link):** PASS (`erpMasterAudit.test.ts`)
- **T2 (Employee → Effective SOP Training → Qualification):** PASS (`erpMasterAudit.test.ts`)
- **T3 (SOP Revision → Supersede → Historical Record → Retraining):** PASS (`erpMasterAudit.test.ts`)
- **T4 (Change Control → CFT → Impact → QA → Implementation → Effectiveness → Closure):** PASS (`erpMasterAudit.test.ts`)
- **T5 (VIVA-ProE Laboratory Workflow):** PASS (`server/vivaProe.test.ts`)
- **T6–T9 (P2P, PP, WM, SD Backbone & Balanced GL):** PASS (Seed & existing `erpIntegrity.test.ts` checks; full live-DB cross-module run remains `NOT VERIFIED`)
- **T10 (Exit → 7-Dept No-Dues → Balanced F&F GL → Account Suspended):** PASS (`erpMasterAudit.test.ts`)

## N. Security & Data Integrity Safeguards (Plain Language)
- Uploaded SOP files are checked for matching extension, declared type, maximum size, and internal binary file headers (PDF and DOCX) before storage.
- SHA-256 checksums are computed on upload, logged in the audit trail, and re-verified on download, inline viewing, and controlled reading to detect tampering or corruption.
- Word document previews are converted to HTML and filtered through a strict allowlist that removes scripts, frames, embedded objects, event handlers, and unsafe URLs while preserving headings, tables, lists, and safe inline images.
- Role-based access checks, Maker-Checker separation, HTTP 409 conflict checks on duplicate versions/trainings, and server-side derivation of employee/SOP fields prevent spoofed or blank records.

## O–R. Regulatory Gap Assessment, ALCOA+, GAMP 5 CSV & CAPA Plan
- **Regulatory Status (ICH, WHO, PIC/S, FDA 21 CFR 210/211/11, EU Annex 11, Schedule M, ISO 9001/27001):** Design controls align with key principles (unique versions, Maker-Checker, immutable audit trails, SHA-256 integrity, controlled copies). Formal **regulatory certification** and **GAMP 5 IQ/OQ/PQ validation** are **NOT CLAIMED** and require live deployment validation.
- **ALCOA+:** Attributable, Legible, Contemporaneous, Original, Accurate, Complete, Consistent, Enduring, Available — supported in application logic; enduring backups and disaster recovery depend on live Supabase PostgreSQL configuration (`NOT VERIFIED`).
- **Remaining CAPA / Follow-Up Items:**
  1. **P1 (Live DB):** Provision/verify production `DATABASE_URL`, execute migrations `001`–`013`, run `GET /api/health?checkDb=1`, and confirm `pgVerified: true`.
  2. **P1 (Electronic Signatures):** Enforce step-up re-authentication (password/MFA) on final QA SOP approval and QA batch release in regulated production deployments.
  3. **P2 (Instrument Interface):** Validate ASTM/HL7 parser and live connectivity against an actual Siemens Viva-ProE analyzer when hardware is available.
  4. **P2 (CSV Package):** Execute formal User Requirements Specification (URS), IQ, OQ, and PQ protocols in a dedicated validation tenant before GMP production use.
