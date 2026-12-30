import assert from 'node:assert/strict';
import { ALL_MODULES, createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import { executeServerErpMutation, ForbiddenError, BadRequestError } from './erpMutations.ts';
import {
  appendServerAudit,
  checkGranularPrivilege,
  checkUserPrivilege,
  createSuiteRecordsForOrg,
  filterWorkspacePayloadByRbac,
  sanitizeGranularOverrides,
  sanitizePrivilegeMatrixForAdmin,
  verifyAuditTrailIntegrity,
} from './erpStore.ts';
import { resolveRoleLevel, checkApprovalCapUSD } from '../src/config/rbac.config.ts';
import {
  GLOBAL_ENTERPRISE_STANDARDS,
  checkAlcoaPlusEntry,
  evaluateGlobalStandardsReadiness,
  validateGstinFormat,
} from '../src/config/complianceStandards.config.ts';
import { detectSahhayakPersona } from '../src/config/sahhayakRouter.config.ts';
import {
  ENTERPRISE_SUITE_MODULES,
  SUITE_MODULE_KEYS,
  isSuiteModuleKey,
} from '../src/config/enterpriseSuite.config.ts';
import {
  BULK_MASTER_CATALOG,
  INTEGRATION_CATALOG,
  INTEGRATION_GROUPS,
  buildDefaultGrnChecklistItems,
  evaluateGrnChecklist,
  validateEwayBillFields,
} from '../src/config/enterprisePlatform.config.ts';
import { evaluateSequentialGrnStages } from '../src/config/esign.config.ts';
import {
  CROSS_MODULE_WORKFLOWS,
  buildCentralNotifications,
  buildCentralSummary,
  buildMaterial360Trace,
  buildUniversalApprovals,
} from '../src/config/enterpriseCenter.config.ts';
import {
  ADMIN_AUTHORITY_HIERARCHY,
  ROOT_CONTROL_SECTIONS,
  analyzeModuleImpact,
  computeConfigDiffEntries,
  createDefaultRootControlConfig,
} from '../src/config/rootControl.config.ts';
import {
  CROSS_MODULE_AUTOMATIONS_10,
  DEFAULT_WORKFLOW_POLICIES,
  ENTERPRISE_11_MODULES,
  buildMobileBarcodeOpsItems,
  computeAiDecisionIntelligence,
  computeEnterprise11ModuleHealth,
} from '../src/config/enterpriseIntelligence.config.ts';

function makeUser(overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>): ErpUser {
  return {
    department: 'Operations',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function sumGlByEntry(db: ErpDatabaseState, entryNumber: string): { debit: number; credit: number; count: number } {
  const rows = db.glEntries.filter((g) => g.entryNumber === entryNumber);
  return {
    debit: Number(rows.reduce((s, r) => s + r.debit, 0).toFixed(2)),
    credit: Number(rows.reduce((s, r) => s + r.credit, 0).toFixed(2)),
    count: rows.length,
  };
}

function run() {
  let db = createDemoSeedData();
  const orgA = db.organisations[0].organisation_id;
  const orgB = 'ORG-ISOLATED-TEST';

  const maker = makeUser({
    id: 'usr-test-maker',
    organisation_id: orgA,
    name: 'Test Maker Officer',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'Officer',
  });
  const checker = makeUser({
    id: 'usr-test-checker',
    organisation_id: orgA,
    name: 'Test Checker Manager',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'Department Manager',
  });
  const superAdmin = makeUser({
    id: 'usr-test-super-admin',
    organisation_id: orgA,
    name: 'Test Org Super Admin',
    roleTemplate: 'SUPER_ADMIN',
    roleTitle: 'Managing Director',
    isSuperAdmin: true,
  });
  const otherOrgManager = makeUser({
    id: 'usr-test-other-org',
    organisation_id: orgB,
    name: 'Org B Manager',
    roleTemplate: 'DEPARTMENT_MANAGER',
    roleTitle: 'Department Manager',
  });

  // 1. RBAC spoofing prevention
  const spoofAttempt = makeUser({
    id: 'usr-spoof',
    organisation_id: orgA,
    name: 'Spoof User',
    roleTemplate: 'STANDARD_OPERATOR',
    roleTitle: 'Super-Super Admin MD CEO',
    roleLevelId: 'L13_SUPER_SUPER_ADMIN',
  });
  assert.notEqual(resolveRoleLevel(spoofAttempt), 'L13_SUPER_SUPER_ADMIN', 'Spoofed title/roleLevelId must never resolve to L13');
  assert.notEqual(resolveRoleLevel(spoofAttempt), 'L12_MD_CEO', 'Spoofed title must never resolve to L12');

  const forgedTemplate = makeUser({
    id: 'usr-forged-tpl',
    organisation_id: orgA,
    name: 'Forged Template User',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    roleTitle: 'Operator',
    isSuperDeveloper: false,
  });
  assert.equal(resolveRoleLevel(forgedTemplate), 'L1_OPERATOR', 'SUPER_SUPER_DEVELOPER without isSuperDeveloper flag must fail closed');

  // 2. Approval cap verification
  const capFail = checkApprovalCapUSD(maker, 250000);
  assert.equal(capFail.allowed, false, 'Officer must be blocked above $0 cap');
  const capOk = checkApprovalCapUSD(superAdmin, 10_000_000);
  assert.equal(capOk.allowed, true, 'Org Super Admin (L12) has unlimited approval cap');

  // 3. Ensure vendor exists for Org A
  const vendor = db.vendors.find((v) => v.organisation_id === orgA);
  assert.ok(vendor, 'Seeded vendor must exist in Org A');

  // 4. Create PO (Maker) -> Self-approve blocked -> Checker approves -> GRN (Double-Entry) -> QC -> Release (Maker-Checker)
  const poOutcome = executeServerErpMutation({
    db,
    user: maker,
    orgId: orgA,
    actionName: 'createPo',
    payload: {
      vendorId: vendor.id,
      materialCode: 'RM-TEST-01',
      materialName: 'Test API Compound',
      qty: 100,
      uom: 'KG',
      unitPrice: 500,
      gstPct: 18,
      expectedDate: new Date().toISOString().slice(0, 10),
    },
  });
  db = poOutcome.db;
  const createdPo = poOutcome.result as { id: string; poNumber: string };
  assert.ok(createdPo?.id, 'PO created');

  assert.throws(
    () => executeServerErpMutation({ db, user: maker, orgId: orgA, actionName: 'approvePo', payload: { poId: createdPo.id } }),
    ForbiddenError,
    'Maker must NOT self-approve their own PO'
  );

  // Cross-tenant isolation check: Org B user cannot approve Org A PO
  assert.throws(
    () => executeServerErpMutation({ db, user: otherOrgManager, orgId: orgB, actionName: 'approvePo', payload: { poId: createdPo.id } }),
    BadRequestError,
    'Cross-tenant user must NOT access or approve Org A PO'
  );

  const poApprove = executeServerErpMutation({
    db,
    user: checker,
    orgId: orgA,
    actionName: 'approvePo',
    payload: { poId: createdPo.id },
  });
  db = poApprove.db;

  const poGatePass = db.materialGatePasses.find((g) => g.linkedDocNo === createdPo.poNumber && g.organisation_id === orgA);
  assert.ok(poGatePass, 'PO approval must auto-create Security Gate inward pass');
  db = executeServerErpMutation({
    db,
    user: maker,
    orgId: orgA,
    actionName: 'verifyMaterialGatePass',
    payload: { gatePassId: poGatePass.id, vehicleNumber: 'MH-12-AB-1234' },
  }).db;

  // GRN posting creates balanced double-entry GL via OBYC rules (DR BSX == CR WRX)
  const grnBeforeGlIds = new Set(db.glEntries.map((g) => g.id));
  const grnOut = executeServerErpMutation({
    db,
    user: maker,
    orgId: orgA,
    actionName: 'postGrn',
    payload: {
      poId: createdPo.id,
      batchNumber: 'BATCH-TEST-99',
      qtyReceived: 100,
      binLocation: 'BIN-A1-R1',
      expiryDate: '2028-12-31',
    },
  });
  db = grnOut.db;
  const newGrnGls = db.glEntries.filter((g) => !grnBeforeGlIds.has(g.id));
  assert.equal(newGrnGls.length, 2, 'GRN must create 2 balanced GL lines');
  const grnSums = sumGlByEntry(db, newGrnGls[0].entryNumber);
  assert.equal(grnSums.debit, grnSums.credit, 'GRN double-entry GL must balance exactly');

  // QC Maker-Checker & double-release guard
  const qcLot = db.qcLots.find((l) => l.organisation_id === orgA && l.batchNumber === 'BATCH-TEST-99');
  assert.ok(qcLot, 'GRN must auto-create QC lot');
  db = executeServerErpMutation({
    db,
    user: maker,
    orgId: orgA,
    actionName: 'recordQcResults',
    payload: {
      lotId: qcLot.id,
      analystName: maker.name,
      arNumber: 'AR-TEST-99',
      parameters: qcLot.parameters.map((p) => ({ ...p, observed: p.specMin })),
    },
  }).db;
  assert.throws(
    () => executeServerErpMutation({ db, user: maker, orgId: orgA, actionName: 'decideQcLot', payload: { lotId: qcLot.id, decision: 'RELEASED' } }),
    ForbiddenError,
    'QC analyst must NOT release the lot they tested'
  );
  db = executeServerErpMutation({
    db,
    user: checker,
    orgId: orgA,
    actionName: 'decideQcLot',
    payload: { lotId: qcLot.id, decision: 'RELEASED' },
  }).db;
  assert.throws(
    () => executeServerErpMutation({ db, user: checker, orgId: orgA, actionName: 'decideQcLot', payload: { lotId: qcLot.id, decision: 'REJECTED' } }),
    BadRequestError,
    'Finalized QC lot must NOT be decided twice'
  );

  // 5. CAPA & Change Control Maker-Checker & audit trail
  db = executeServerErpMutation({
    db,
    user: maker,
    orgId: orgA,
    actionName: 'createCapa',
    payload: {
      linkedDeviationNo: 'DEV-TEST',
      actionPlan: 'Retrain operators',
      ownerName: maker.name,
      dueDate: '2027-01-31',
      status: 'IMPLEMENTED',
    },
  }).db;
  const capa = db.capas[0];
  assert.throws(
    () => executeServerErpMutation({ db, user: maker, orgId: orgA, actionName: 'closeCapa', payload: { capaId: capa.id } }),
    ForbiddenError,
    'CAPA creator must NOT self-close their CAPA'
  );
  db = executeServerErpMutation({
    db,
    user: checker,
    orgId: orgA,
    actionName: 'closeCapa',
    payload: { capaId: capa.id },
  }).db;
  assert.equal(db.capas.find((c) => c.id === capa.id)?.status, 'VERIFIED_CLOSED');

  // 6. Double-entry GL direct validation
  assert.throws(
    () => executeServerErpMutation({ db, user: checker, orgId: orgA, actionName: 'createGlEntry', payload: { accountCode: '500100', accountName: 'Test', debit: 0, credit: 0 } }),
    BadRequestError,
    'Zero-value GL entry must be rejected'
  );
  assert.throws(
    () => executeServerErpMutation({ db, user: checker, orgId: orgA, actionName: 'createGlEntry', payload: { accountCode: '500100', accountName: 'Test', debit: 100, credit: 50 } }),
    BadRequestError,
    'Unbalanced combined GL entry must be rejected'
  );

  // 7. Lifetime Data Retention check
  assert.throws(
    () => executeServerErpMutation({ db, user: checker, orgId: orgA, actionName: 'deleteRecord', payload: { collection: 'vendors', id: vendor.id } }),
    ForbiddenError,
    'Standard user DELETE must be blocked'
  );

  // 8. Tamper-evident SHA-256 audit hash-chain verification
  db = {
    ...db,
    auditLogs: appendServerAudit(db, checker, orgA, {
      module: 'Integrity Test',
      action: 'APPROVE',
      recordRef: 'TEST-CHAIN-1',
      oldValue: 'OPEN',
      newValue: 'VERIFIED',
    }),
  };
  const validChain = verifyAuditTrailIntegrity(db.auditLogs);
  assert.equal(validChain.ok, true, 'Freshly written audit chain must verify OK');
  assert.ok(validChain.chainedEntries >= 5, 'Multiple chained entries recorded');

  const tamperedLogs = db.auditLogs.map((entry, idx) =>
    idx === 0 ? { ...entry, newValue: 'TAMPERED_VALUE' } : entry
  );
  const brokenChain = verifyAuditTrailIntegrity(tamperedLogs);
  assert.equal(brokenChain.ok, false, 'Tampered audit entry must fail SHA-256 verification');
  assert.equal(brokenChain.tamperedIds.length, 1, 'Exactly one tampered entry detected');

  // 9. AP payment double-entry & double-payment guard
  const openAp = db.apInvoices.find((a) => a.organisation_id === orgA && a.status === 'OPEN');
  assert.ok(openAp, 'Open AP invoice must exist');
  const beforeApGlIds = new Set(db.glEntries.map((g) => g.id));
  db = executeServerErpMutation({
    db,
    user: superAdmin,
    orgId: orgA,
    actionName: 'markApPaid',
    payload: { apId: openAp.id },
  }).db;
  const apGls = db.glEntries.filter((g) => !beforeApGlIds.has(g.id));
  assert.equal(apGls.length, 2, 'AP payment must post balanced DR/CR lines');
  const apSum = sumGlByEntry(db, apGls[0].entryNumber);
  assert.equal(apSum.debit, apSum.credit, 'AP payment GL must balance');
  assert.throws(
    () => executeServerErpMutation({ db, user: superAdmin, orgId: orgA, actionName: 'markApPaid', payload: { apId: openAp.id } }),
    BadRequestError,
    'Already PAID AP invoice must NOT be paid twice'
  );

  // 10. Sales Order Dispatch double-entry & double-dispatch guard
  const openSo = db.salesOrders.find((s) => s.organisation_id === orgA && s.status !== 'DISPATCHED');
  if (openSo) {
    const beforeSoGlIds = new Set(db.glEntries.map((g) => g.id));
    db = executeServerErpMutation({
      db,
      user: checker,
      orgId: orgA,
      actionName: 'dispatchSalesOrder',
      payload: { soId: openSo.id, vehicleNumber: 'MH-12-AB-1234' },
    }).db;
    const soGls = db.glEntries.filter((g) => !beforeSoGlIds.has(g.id));
    assert.equal(soGls.length, 2, 'Sales dispatch must post balanced DR AR / CR Revenue lines');
    const soSum = sumGlByEntry(db, soGls[0].entryNumber);
    assert.equal(soSum.debit, soSum.credit, 'Sales dispatch GL must balance');
    assert.throws(
      () => executeServerErpMutation({ db, user: checker, orgId: orgA, actionName: 'dispatchSalesOrder', payload: { soId: openSo.id, vehicleNumber: 'MH-12-AB-1234' } }),
      BadRequestError,
      'Already dispatched SO must NOT be dispatched twice'
    );
  }

  // 11. Global Enterprise Standards (all 11 required standards + GSTIN + ALCOA+ + live readiness)
  const expectedStandardIds = [
    'ISO_9001',
    'ISO_14001',
    'ISO_45001',
    'ISO_IEC_17025',
    'WHO_GMP',
    'FDA_21_CFR_PART_11',
    'EU_GMP_ANNEX_11',
    'GAMP_5',
    'ALCOA_PLUS',
    'IFRS_GAAP',
    'INDIA_GST',
  ];
  assert.equal(GLOBAL_ENTERPRISE_STANDARDS.length, 11, 'Exactly 11 global standards must be registered');
  for (const id of expectedStandardIds) {
    assert.ok(
      GLOBAL_ENTERPRISE_STANDARDS.some((s) => s.id === id),
      `Missing required standard: ${id}`
    );
  }
  assert.equal(validateGstinFormat('27AAACC1234A1Z5').valid, true, 'Valid Indian GSTIN must pass');
  assert.equal(validateGstinFormat('00AAACC1234A1Z5').valid, false, 'Invalid state code GSTIN must fail');
  assert.equal(validateGstinFormat('INVALID-GSTIN').valid, false, 'Malformed GSTIN must fail');
  assert.throws(
    () =>
      executeServerErpMutation({
        db,
        user: checker,
        orgId: orgA,
        actionName: 'createVendor',
        payload: {
          code: 'VND-BAD-GST',
          name: 'Bad GST Vendor',
          category: 'API / Raw Material',
          gstin: 'BAD123',
          email: 'bad@vendor.test',
          phone: '9999999999',
          rating: 80,
          onTimePct: 90,
          qualityScorePct: 90,
          paymentTerms: 'Net 30',
          status: 'APPROVED',
        },
      }),
    BadRequestError,
    'Vendor creation must reject malformed GSTIN'
  );
  const alcoaCheck = checkAlcoaPlusEntry(db.auditLogs[0]);
  assert.equal(alcoaCheck.passedCount, 9, 'Fresh chained audit entry must satisfy all 9 ALCOA+ attributes');
  const readiness = evaluateGlobalStandardsReadiness(
    db,
    orgA,
    validChain,
    { primaryExists: true, backupExists: true }
  );
  assert.equal(readiness.standards.length, 11, 'Live readiness evaluator must return all 11 standards');

  // 12. 4-Level Granular RBAC Inheritance, Child Overrides & 6-Flag Print Enforcement
  const granularUser = makeUser({
    id: 'usr-granular',
    organisation_id: orgA,
    name: 'Granular Officer',
    roleTemplate: 'WAREHOUSE_OFFICER',
    roleTitle: 'Warehouse Officer',
    privileges: {
      ...buildPrivilegesForRole('WAREHOUSE_OFFICER'),
      wm: { view: true, add: true, edit: true, delete: false, print: false, approve: false },
      qm: { view: true, add: false, edit: false, delete: false, approve: false }, // legacy omitted print -> defaults to view
    },
    granularPrivileges: {
      'wm:receiving:grn:print_label': { print: true }, // L4 allow overrides L1 print: false
      'mm:draft': { view: false }, // L2 view deny blocks L3/L4 under mm:draft
      'qm:qc_sampling:coa:print_coa': { print: false }, // L4 explicit deny overrides legacy print default
    },
  });
  assert.equal(checkUserPrivilege(granularUser, 'wm', 'print'), false, 'Explicit L1 print:false must block module printing');
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'wm', stage: 'receiving', transaction: 'grn', option: 'print_label' }, 'print'),
    true,
    'L4 explicit print:true override must allow label printing'
  );
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'wm', stage: 'dispensing', transaction: 'material_issue', option: 'print_slip' }, 'print'),
    false,
    'Other WM print nodes must inherit L1 print:false'
  );
  assert.equal(checkUserPrivilege(granularUser, 'qm', 'print'), true, 'Legacy omitted print flag defaults to view=true');
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'qm', stage: 'qc_sampling', transaction: 'coa', option: 'print_coa' }, 'print'),
    false,
    'L4 explicit CoA print:false must block printing'
  );
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'mm', stage: 'draft', transaction: 'pr', option: 'export_excel' }, 'edit'),
    false,
    'L2 view:false must block descendant child actions'
  );
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'admin' }, 'delete'),
    false,
    'Lifetime Data Retention must lock admin.delete'
  );
  assert.equal(
    checkGranularPrivilege(granularUser, { module: 'purge' }, 'view'),
    false,
    'Non-root users must never access purge'
  );

  // Sanitizer locks invalid keys, purge, and admin.delete
  const sanitizedOverrides = sanitizeGranularOverrides({
    'admin': { delete: true, view: true },
    'purge': { view: true },
    'bad!!key': { view: true },
    'wm:receiving:grn:print_label': { print: true },
  });
  assert.equal(sanitizedOverrides['purge'], undefined, 'Sanitizer must drop purge overrides');
  assert.equal(sanitizedOverrides['bad!!key'], undefined, 'Sanitizer must drop malformed keys');
  assert.equal(sanitizedOverrides['admin']?.delete, false, 'Sanitizer must force admin.delete=false for non-root');
  assert.equal(sanitizedOverrides['wm:receiving:grn:print_label']?.print, true, 'Valid L4 override preserved');

  const sanitizedMatrix = sanitizePrivilegeMatrixForAdmin(granularUser.privileges);
  assert.equal(sanitizedMatrix.wm.print, false, 'Admin sanitizer must preserve explicit print:false');
  assert.equal(sanitizedMatrix.qm.print, true, 'Admin sanitizer must default omitted print to view');

  // 13. Sahayak Auto-Intent Persona Router across all 9 specialist archetypes + manual override
  assert.equal(detectSahhayakPersona({ prompt: 'Open QC queue status' }).personaId, 'QUICK_COMMAND');
  assert.equal(detectSahhayakPersona({ prompt: 'Draft SOP and 5-Why CAPA root cause analysis for assay drop' }).personaId, 'DEEP_REASONING');
  assert.equal(detectSahhayakPersona({ prompt: 'मेरी शिफ्ट के लिए SOP समझाएं' }).personaId, 'DEEP_REASONING');
  assert.equal(detectSahhayakPersona({ prompt: 'Summarize FDA 21 CFR Part 11 and WHO GMP Annex 11 rules' }).personaId, 'LIVE_RESEARCH');
  assert.equal(detectSahhayakPersona({ prompt: 'Show approvals pending > 48 hours and summarize Excel sheet' }).personaId, 'OFFICE_COPILOT');
  assert.equal(detectSahhayakPersona({ prompt: 'Fix this ZPL label template and RS-232 weighing balance regex parser' }).personaId, 'CODE_DEBUG');
  assert.equal(detectSahhayakPersona({ prompt: 'Extract MoM action items, owners and deadlines from this meeting transcript' }).personaId, 'MEETING_TRANSCRIPT');
  assert.equal(detectSahhayakPersona({ prompt: 'Quiz me for LMS SOP training step-by-step' }).personaId, 'TUTOR_LMS');
  assert.equal(detectSahhayakPersona({ prompt: 'Explain my CTC payslip breakdown and TDS tax deduction' }).personaId, 'FINANCIAL_ASSISTANT');
  assert.equal(detectSahhayakPersona({ prompt: 'I am new here on my first day and feeling overwhelmed' }).personaId, 'SUPPORTIVE_COMPANION');
  const manualRoute = detectSahhayakPersona({ prompt: 'hello', personaOverride: 'CODE_DEBUG' });
  assert.equal(manualRoute.personaId, 'CODE_DEBUG');
  assert.equal(manualRoute.routingSource, 'manual');

  // 14. 32-Module Enterprise Application Suite Integrity, Tenant Isolation, PAM360 Masking & RBAC
  assert.equal(ENTERPRISE_SUITE_MODULES.length, 32, 'Exactly 32 Enterprise Suite modules must be registered');
  assert.equal(new Set(SUITE_MODULE_KEYS).size, 32, 'All 32 Enterprise Suite module keys must be unique');
  const allModuleKeys = new Set(ALL_MODULES.map((m) => m.key));
  const superAdminPrivs = buildPrivilegesForRole('SUPER_ADMIN');
  for (const modKey of SUITE_MODULE_KEYS) {
    assert.ok(isSuiteModuleKey(modKey), `isSuiteModuleKey must accept ${modKey}`);
    assert.ok(allModuleKeys.has(modKey), `${modKey} must be registered in ALL_MODULES`);
    assert.ok(superAdminPrivs[modKey], `${modKey} must exist in buildPrivilegesForRole`);
  }

  const orgASuite = createSuiteRecordsForOrg(orgA);
  const orgBSuite = createSuiteRecordsForOrg(orgB);
  assert.ok(orgASuite.length >= 32, 'Org A must receive realistic sample records across all 32 modules');
  assert.ok(orgASuite.every((r) => r.organisation_id === orgA), 'Every Org A suite record must carry organisation_id === orgA');
  const seededModuleKeys = new Set(orgASuite.map((r) => r.moduleKey));
  for (const modKey of SUITE_MODULE_KEYS) {
    assert.ok(seededModuleKeys.has(modKey), `Org A suite seed must include at least one record for ${modKey}`);
  }

  const operatorUser = makeUser({
    id: 'usr-suite-op',
    organisation_id: orgA,
    name: 'Suite Operator',
    roleTemplate: 'STANDARD_OPERATOR',
    roleTitle: 'Operator',
  });
  assert.equal(checkUserPrivilege(operatorUser, 'suite_ams', 'view'), false, 'STANDARD_OPERATOR denied suite_ams');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_pam360', 'view'), false, 'STANDARD_OPERATOR denied suite_pam360');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_ad_audit', 'view'), false, 'STANDARD_OPERATOR denied suite_ad_audit');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_my_setu', 'view'), true, 'STANDARD_OPERATOR allowed suite_my_setu');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_attendance', 'view'), true, 'STANDARD_OPERATOR allowed suite_attendance');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_isafe', 'view'), true, 'STANDARD_OPERATOR allowed suite_isafe');
  assert.equal(checkUserPrivilege(operatorUser, 'suite_gpt', 'view'), true, 'STANDARD_OPERATOR allowed suite_gpt');

  const multiTenantDb: ErpDatabaseState = {
    ...db,
    suiteRecords: [...orgASuite, ...orgBSuite],
  };
  const opPayload = filterWorkspacePayloadByRbac(multiTenantDb, operatorUser, orgA);
  const opSuite = opPayload.suiteRecords ?? [];
  assert.ok(opSuite.every((r) => r.organisation_id === orgA), 'Filtered payload must never leak Org B suiteRecords');
  assert.equal(opSuite.some((r) => r.moduleKey === 'suite_ams'), false, 'Unauthorized suite_ams records must be hidden');
  assert.equal(opSuite.some((r) => r.moduleKey === 'suite_pam360'), false, 'Unauthorized suite_pam360 records must be hidden');
  assert.equal(opSuite.some((r) => r.moduleKey === 'suite_ad_audit'), false, 'Unauthorized suite_ad_audit records must be hidden');

  const adminPayload = filterWorkspacePayloadByRbac(multiTenantDb, superAdmin, orgA);
  const pamRecords = (adminPayload.suiteRecords ?? []).filter((r) => r.moduleKey === 'suite_pam360');
  assert.ok(pamRecords.length > 0, 'Org Super Admin must see suite_pam360 records for their tenant');
  assert.ok(
    pamRecords.every((r) => String(r.data.vaultSecretRef || '').includes('Masked')),
    'PAM360 vaultSecretRef must always be masked in client workspace payloads'
  );
  assert.ok(
    (adminPayload.suiteRecords ?? []).every((r) => r.organisation_id === orgA),
    'Org Super Admin payload must stay isolated to Org A'
  );

  // 15. Centralized Single-Source-of-Truth Ecosystem Builders (Summary, Approvals, Notifications, Material 360)
  assert.equal(CROSS_MODULE_WORKFLOWS.length, 5, 'All 5 cross-module workflow blueprints must be registered');
  const centralSumA = buildCentralSummary(multiTenantDb, orgA);
  const centralSumB = buildCentralSummary(multiTenantDb, orgB);
  assert.equal(centralSumA.organisationId, orgA, 'Summary scoped strictly to orgA');
  assert.ok(centralSumA.totalStockBatches > 0, 'Org A summary must reflect live stock batches');
  assert.ok(centralSumA.totalMaterials > 0, 'Org A summary must count unique materials');
  assert.equal(centralSumB.totalStockBatches, 0, 'Org B summary must never count Org A stock batches');

  const opApprovals = buildUniversalApprovals(
    multiTenantDb,
    orgA,
    operatorUser,
    (m) => checkUserPrivilege(operatorUser, m, 'view'),
    (m) => checkUserPrivilege(operatorUser, m, 'approve')
  );
  assert.equal(
    opApprovals.some((a) => a.sourceModule === 'admin' || a.sourceModule === 'suite_ams'),
    false,
    'Operator must never receive unauthorized admin/AMS approvals'
  );

  const opNotifs = buildCentralNotifications(
    multiTenantDb,
    orgA,
    operatorUser,
    (m) => checkUserPrivilege(operatorUser, m, 'view'),
    (m) => checkUserPrivilege(operatorUser, m, 'approve')
  );
  assert.ok(Array.isArray(opNotifs), 'Central notifications builder must return array');

  const sampleBatch = multiTenantDb.stockBatches.find((b) => b.organisation_id === orgA);
  assert.ok(sampleBatch, 'Seeded stock batch exists for Material 360 trace');
  const trace = buildMaterial360Trace(
    multiTenantDb,
    orgA,
    sampleBatch.materialCode,
    (m) => checkUserPrivilege(superAdmin, m, 'view')
  );
  assert.ok(trace.stockBatches.length > 0, 'Material 360 trace must resolve live stock batches');
  assert.ok(
    trace.stockBatches.every((b) => b.materialCode === sampleBatch.materialCode),
    'Material 360 trace must match requested material code'
  );
  const isolatedTrace = buildMaterial360Trace(
    multiTenantDb,
    orgB,
    sampleBatch.materialCode,
    () => true
  );
  assert.equal(isolatedTrace.stockBatches.length, 0, 'Material 360 trace must enforce strict tenant isolation');

  // 14. Enterprise Platform Upgrade checks (25 integrations across 7 groups A–G, 20 bulk masters, E-Way validator, GRN A-E gate)
  assert.equal(INTEGRATION_GROUPS.length, 7, 'Integration Hub must organize connectors into exactly 7 groups (A–G)');
  assert.equal(INTEGRATION_CATALOG.length, 25, 'Integration Management Hub must cover 25 registered connectors across groups A–G');
  for (const requiredId of [
    'ENTERPRISE_EMAIL_SECURITY',
    'WEIGHING_BALANCE_SERIAL',
    'LIMS_INSTRUMENT_BRIDGE',
    'SHOPIFY_SYNC',
    'QUICKBOOKS_SYNC',
  ]) {
    assert.ok(
      INTEGRATION_CATALOG.some((c) => c.id === requiredId),
      `Expected ${requiredId} to be registered in INTEGRATION_CATALOG`
    );
  }
  assert.equal(BULK_MASTER_CATALOG.length, 20, 'Bulk Master Hub must cover exactly 20 master datasets');

  const ewayBad = validateEwayBillFields({
    documentNumber: '',
    fromGstin: 'INVALID',
    toGstin: '',
    transportMode: 'ROAD',
    vehicleNumber: '',
    distanceKm: 0,
    items: [],
  });
  assert.ok(ewayBad.length >= 5, 'E-Way Bill validator must block missing GSTIN/vehicle/items/distance');

  const ewayOk = validateEwayBillFields({
    documentNumber: 'INV-2026-001',
    documentDate: '2026-12-22',
    fromName: 'Apex Auto Systems',
    fromGstin: '23AAACA1234A1Z5',
    toName: 'Deccan Motors Ltd',
    toGstin: '27AAACD5678B1Z2',
    transportMode: 'ROAD',
    vehicleNumber: 'MP09AB1234',
    distanceKm: 185,
    items: [{ description: 'Brake Caliper', hsnCode: '87083000', qty: 20, uom: 'Nos', taxableValue: 50000, cgstPct: 9, sgstPct: 9, igstPct: 0 }],
  });
  assert.equal(ewayOk.length, 0, 'Valid E-Way Bill draft must pass mandatory validation');

  const grnItems = buildDefaultGrnChecklistItems('RM');
  const grnSections = new Set(grnItems.map((i) => i.section));
  assert.deepEqual([...grnSections].sort(), ['A', 'B', 'C', 'D', 'E'], 'GRN checklist must include all 5 sections A–E');
  const initialEval = evaluateGrnChecklist(grnItems);
  assert.equal(initialEval.isBlocked, true, 'Unanswered mandatory GRN checklist must block GRN');
  const seqInit = evaluateSequentialGrnStages(grnItems);
  const bySec = (arr: typeof seqInit, s: 'A' | 'B' | 'C' | 'D' | 'E') => arr.find((x) => x.section === s)!;
  assert.equal(bySec(seqInit, 'A').unlocked, true, 'GRN Stage A must start unlocked');
  assert.equal(bySec(seqInit, 'B').unlocked, false, 'GRN Stage B must start locked until A is complete');
  assert.equal(bySec(seqInit, 'E').unlocked, false, 'GRN Stage E must start locked');
  const stageADone = grnItems.map((i) => (i.section === 'A' ? { ...i, answer: 'YES' as const } : i));
  const seqAfterA = evaluateSequentialGrnStages(stageADone);
  assert.equal(bySec(seqAfterA, 'A').complete, true, 'Stage A must be marked complete');
  assert.equal(bySec(seqAfterA, 'B').unlocked, true, 'Completing Stage A must unlock Stage B');
  assert.equal(bySec(seqAfterA, 'C').unlocked, false, 'Stage C must remain locked until Stage B is complete');
  const clearedItems = grnItems.map((i) => ({ ...i, answer: 'YES' as const }));
  const clearedEval = evaluateGrnChecklist(clearedItems);
  assert.equal(clearedEval.isBlocked, false, 'Fully answered YES mandatory GRN checklist must unblock GRN');
  assert.equal(clearedEval.completionPct, 100, 'Fully answered GRN checklist must reach 100% completion');
  const seqAll = evaluateSequentialGrnStages(clearedItems);
  assert.equal(bySec(seqAll, 'E').unlocked, true, 'Completing A–D must unlock Stage E');
  assert.equal(bySec(seqAll, 'E').complete, true, 'Stage E must be marked complete');

  // 15. Five Enterprise-Wide Capabilities (11-Module Command Centre, 10 Automations, AI Intelligence, Barcode Ops)
  assert.equal(ENTERPRISE_11_MODULES.length, 11, 'Unified ERP must define exactly 11 integrated modules');
  assert.equal(CROSS_MODULE_AUTOMATIONS_10.length, 10, 'All 10 cross-module workflow automations must be registered');
  assert.ok(DEFAULT_WORKFLOW_POLICIES.length >= 8, 'Universal workflow policy defaults must cover core departments');

  const modHealthA = computeEnterprise11ModuleHealth(multiTenantDb, orgA, () => true);
  const modHealthB = computeEnterprise11ModuleHealth(multiTenantDb, orgB, () => true);
  assert.equal(modHealthA.length, 11, '11-module health matrix must return all 11 modules');
  assert.ok(modHealthA[0].recordCount > 0, 'Org A Module 1 health must reflect live records');
  assert.equal(modHealthB[0].recordCount, 0, 'Org B Module 1 health must remain strictly isolated');

  const aiIntelA = computeAiDecisionIntelligence(multiTenantDb, orgA, () => true);
  assert.ok(aiIntelA.length >= 1, 'AI Decision Intelligence must produce insights or optimal status');
  assert.ok(
    aiIntelA.every((i) => i.dataBasis === 'ACTUAL' || i.dataBasis === 'CALCULATED' || i.dataBasis === 'PREDICTIVE'),
    'Every intelligence insight must explicitly tag ACTUAL, CALCULATED, or PREDICTIVE'
  );

  const barcodeA = buildMobileBarcodeOpsItems(multiTenantDb, orgA, () => true);
  const barcodeB = buildMobileBarcodeOpsItems(multiTenantDb, orgB, () => true);
  assert.ok(barcodeA.length > 0, 'Org A must expose scannable barcode operation items');
  assert.equal(barcodeB.length, 0, 'Org B barcode ops must never leak Org A records');

  // 16. Module 12 — Super-Super Admin Root Control Centre
  assert.equal(ROOT_CONTROL_SECTIONS.length, 18, 'Module 12 must define all 18 control centre sections');
  assert.ok(
    ROOT_CONTROL_SECTIONS.some((s) => s.id === 'guest_demo_approvals'),
    'Module 12 must include Guest Demo Approvals section'
  );
  assert.ok(
    ROOT_CONTROL_SECTIONS.some((s) => s.id === 'pricing_management'),
    'Module 12 must include Pricing & Subscription Management section'
  );
  assert.equal(ADMIN_AUTHORITY_HIERARCHY.length, 7, 'Authority hierarchy must define all 7 tiers');
  assert.equal(ADMIN_AUTHORITY_HIERARCHY[0].id, 'SUPER_SUPER_ADMIN', 'Rank 1 must be SUPER_SUPER_ADMIN');
  assert.equal(ADMIN_AUTHORITY_HIERARCHY[0].protectedFromSubordinates, true, 'Root tier must be protected');

  const rootCfg = createDefaultRootControlConfig('Integrity Org');
  assert.ok(rootCfg.masters.length >= 11, 'Module 12 must include all 11 core masters');
  assert.ok(rootCfg.modules.length >= 20, 'Module 12 must include core ERP modules');
  assert.ok(rootCfg.layout.widgets.length >= 4, 'Layout builder must include default widgets');
  assert.equal(rootCfg.security.protectRootFromSubordinates, true, 'Root protection guard must be locked true');

  const rootCfgModified = {
    ...rootCfg,
    globalSettings: { ...rootCfg.globalSettings, currency: 'USD' as const },
  };
  const cfgDiffs = computeConfigDiffEntries(rootCfg, rootCfgModified);
  assert.ok(cfgDiffs.some((d) => d.path === 'globalSettings.currency'), 'Config diff must detect currency change');

  const adminImpact = analyzeModuleImpact(rootCfg, 'MODULE', 'admin');
  assert.equal(adminImpact.safeToDisable, false, 'Core admin governance module must never be safe to disable');
  const wmImpact = analyzeModuleImpact(rootCfg, 'MODULE', 'wm');
  assert.ok(wmImpact.dependentModules.length > 0, 'Warehouse module impact check must report downstream dependencies');

  const subAdminPrivs = buildPrivilegesForRole('SUPER_ADMIN');
  const rootPrivs = buildPrivilegesForRole('SUPER_SUPER_DEVELOPER');
  assert.equal(subAdminPrivs.root_control.view, false, 'Subordinate Super Admin must NOT receive root_control view');
  assert.equal(rootPrivs.root_control.view, true, 'Root Developer must receive full root_control access');

  const subAdminUser: ErpUser = {
    id: 'u-sub-admin-test',
    organisation_id: orgA,
    name: 'Org Super Admin Test',
    email: 'subadmin@test.local',
    department: 'Management',
    roleTitle: 'Super Admin',
    roleTemplate: 'SUPER_ADMIN',
    isSuperAdmin: true,
    isSuperDeveloper: false,
    status: 'ACTIVE',
    privileges: subAdminPrivs,
    createdAt: new Date().toISOString(),
  };
  const rootAdminUser: ErpUser = {
    ...subAdminUser,
    id: 'u-root-test',
    name: 'Root Developer Test',
    roleTitle: 'Super-Super Admin',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    isSuperDeveloper: true,
    privileges: rootPrivs,
  };
  assert.equal(checkUserPrivilege(subAdminUser, 'root_control', 'view'), false, 'Server RBAC must block SUPER_ADMIN from root_control');
  assert.equal(checkUserPrivilege(rootAdminUser, 'root_control', 'edit'), true, 'Server RBAC must allow SUPER_SUPER_DEVELOPER on root_control');

  console.log('ALL_ERP_INTEGRITY_TESTS_PASSED', {
    chainedAuditEntries: validChain.chainedEntries,
    tamperedDetected: brokenChain.tamperedIds.length,
    grnBalancedAmount: grnSums.debit,
    apBalancedAmount: apSum.debit,
    standardsEvaluated: readiness.standardsCount,
    alcoaScore: `${alcoaCheck.passedCount}/${alcoaCheck.totalCount}`,
    granularChecks: 'PASSED',
    sahhayakArchetypes: 9,
    enterpriseSuiteModules: ENTERPRISE_SUITE_MODULES.length,
    centralWorkflows: CROSS_MODULE_WORKFLOWS.length,
    integrationCategories: INTEGRATION_CATALOG.length,
    bulkMasters: BULK_MASTER_CATALOG.length,
    grnChecklistSections: grnSections.size,
    integratedModules: ENTERPRISE_11_MODULES.length,
    automationBlueprints: CROSS_MODULE_AUTOMATIONS_10.length,
    aiInsights: aiIntelA.length,
    barcodeOpsItems: barcodeA.length,
    module12Sections: ROOT_CONTROL_SECTIONS.length,
    authorityTiers: ADMIN_AUTHORITY_HIERARCHY.length,
  });
}

run();
