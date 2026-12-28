import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type { ErpDatabaseState, ErpUser, Employee, DocumentAttachment } from '../src/types/erp.ts';
import {
  BadRequestError,
  ConflictError,
  executeServerErpMutation,
} from './erpMutations.ts';
import {
  computeSha256Hex,
  isValidDocxBuffer,
  isValidPdfBuffer,
  sanitizeDocxHtml,
} from './erpRoutes.ts';

function cloneSeed(): ErpDatabaseState {
  const seed = createDemoSeedData();
  seed.users = seed.users ?? [];
  seed.employees = seed.employees ?? [];
  seed.sops = seed.sops ?? [];
  seed.trainingRecords = seed.trainingRecords ?? [];
  seed.changeControls = seed.changeControls ?? [];
  seed.documents = seed.documents ?? [];
  seed.glEntries = seed.glEntries ?? [];
  seed.exitClearances = seed.exitClearances ?? [];
  seed.auditLogs = seed.auditLogs ?? [];
  seed.costCenters = seed.costCenters ?? [];
  return structuredClone(seed);
}

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Quality Assurance',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

let db = cloneSeed();
const ORG_ID = db.organisations[0].organisation_id;
const OTHER_ORG_ID = 'ORG-ISOLATED-OTHER';

const admin = makeUser({ id: 'u_audit_admin', organisation_id: ORG_ID, name: 'Audit Admin', roleTitle: 'Super Admin', roleTemplate: 'SUPER_ADMIN', isSuperAdmin: true });
const qaHead = makeUser({ id: 'u_audit_qa_head', organisation_id: ORG_ID, name: 'QA Head', roleTitle: 'QA Head', roleTemplate: 'SUPER_ADMIN', isSuperAdmin: true });
const deptReviewer = makeUser({ id: 'u_audit_reviewer', organisation_id: ORG_ID, name: 'Dept Reviewer', roleTitle: 'Dept Reviewer', roleTemplate: 'DEPARTMENT_MANAGER' });
const deptHod = makeUser({ id: 'u_audit_hod', organisation_id: ORG_ID, name: 'Dept HOD', roleTitle: 'Dept Head', roleTemplate: 'DEPARTMENT_MANAGER' });
const qaReviewer = makeUser({ id: 'u_audit_qa_rev', organisation_id: ORG_ID, name: 'QA Reviewer', roleTitle: 'QA Officer', roleTemplate: 'SUPER_ADMIN', isSuperAdmin: true });

function approveSopToEffective(state: ErpDatabaseState, sopId: string): ErpDatabaseState {
  let cur = state;
  cur = executeServerErpMutation({
    db: cur, user: deptReviewer, orgId: ORG_ID, actionName: 'advanceSopApproval',
    payload: { sopId, decision: 'APPROVE', remarks: 'Dept technical review complete' },
  }).db;
  cur = executeServerErpMutation({
    db: cur, user: deptHod, orgId: ORG_ID, actionName: 'advanceSopApproval',
    payload: { sopId, decision: 'APPROVE', remarks: 'HOD approval granted' },
  }).db;
  cur = executeServerErpMutation({
    db: cur, user: qaReviewer, orgId: ORG_ID, actionName: 'advanceSopApproval',
    payload: { sopId, decision: 'APPROVE', remarks: 'QA compliance check passed' },
  }).db;
  cur = executeServerErpMutation({
    db: cur, user: qaHead, orgId: ORG_ID, actionName: 'advanceSopApproval',
    payload: { sopId, decision: 'APPROVE', remarks: 'Final QA activation' },
  }).db;
  return cur;
}

// 1. Binary signature validation & XSS sanitization
test('EDMS binary signature validation rejects spoofed PDF/DOCX and accepts valid signatures', () => {
  const validPdf = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n%%EOF\n', 'latin1');
  const fakePdf = Buffer.from('NOT A PDF FILE AT ALL 1234567890', 'latin1');
  const truncatedPdf = Buffer.from('%PDF-1.7\ntruncated without trailer marker', 'latin1');
  assert.equal(isValidPdfBuffer(validPdf), true);
  assert.equal(isValidPdfBuffer(fakePdf), false);
  assert.equal(isValidPdfBuffer(truncatedPdf), false);

  const validDocxLike = Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from('padding [Content_Types].xml word/document.xml padding', 'latin1'),
  ]);
  const fakeDocx = Buffer.from('PK\x03\x04 random zip without word metadata', 'latin1');
  const plainText = Buffer.from('Just plain text pretending to be docx', 'latin1');
  assert.equal(isValidDocxBuffer(validDocxLike), true);
  assert.equal(isValidDocxBuffer(fakeDocx), false);
  assert.equal(isValidDocxBuffer(plainText), false);
});

test('EDMS DOCX HTML sanitizer strips active scripts/handlers/unsafe URLs while preserving formatting', () => {
  const dirty = `
    <h1>Controlled SOP Heading</h1>
    <script>alert("xss")</script>
    <iframe src="https://evil.example"></iframe>
    <svg onload="alert(1)"><circle /></svg>
    <p onclick="evil()">Procedure step <strong>one</strong></p>
    <table><thead><tr><th colspan="2">Parameters</th></tr></thead><tbody><tr><td>Temp</td><td>25 C</td></tr></tbody></table>
    <ul><li>Item A</li></ul>
    <img src="data:image/png;base64,iVBORw0KGgo=" onerror="alert(2)" alt="Diagram" />
    <img src="javascript:alert(3)" alt="Bad" />
    <a href="javascript:alert(4)">Bad link</a>
    <a href="https://example.com/spec">Safe link</a>
  `;
  const clean = sanitizeDocxHtml(dirty);
  assert.ok(clean.includes('<h1>Controlled SOP Heading</h1>'));
  assert.ok(clean.includes('<table>'));
  assert.ok(clean.includes('<th colspan="2">Parameters</th>'));
  assert.ok(clean.includes('<ul><li>Item A</li></ul>'));
  assert.ok(clean.includes('src="data:image/png;base64,iVBORw0KGgo="'));
  assert.ok(clean.includes('href="https://example.com/spec"'));
  assert.ok(clean.includes('rel="noopener noreferrer"'));
  assert.ok(!/script|iframe|svg|onerror|onclick|javascript:/i.test(clean));
});

test('EDMS blocks metadata-only SOP from becoming EFFECTIVE and prevents duplicate (sopNumber, version)', () => {
  const created = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createSop',
    payload: {
      sopNumber: 'SOP-META-001',
      title: 'Metadata Only SOP',
      department: 'Quality Assurance',
      version: '1.0',
      effectiveDate: '2026-01-01',
      nextReviewDate: '2027-01-01',
      creationMode: 'UPLOADED',
    },
  });
  db = created.db;
  const metaSopId = (created.result as { id: string }).id;

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createSop',
      payload: {
        sopNumber: 'SOP-META-001',
        title: 'Duplicate SOP',
        department: 'Quality Assurance',
        version: '1.0',
      },
    });
  }, ConflictError);

  assert.throws(() => {
    approveSopToEffective(db, metaSopId);
  }, BadRequestError);
});

// T1: Employee creation
let activeEmp!: Employee;
let inactiveEmp!: Employee;
let foreignEmp!: Employee;
let trainerEmp!: Employee;

test('T1: HR Employee Onboarding creates active employee with valid organisation linkage', () => {
  const res1 = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createEmployee',
    payload: {
      empCode: 'EMP-AUDIT-101',
      name: 'Meera Nair',
      department: 'Quality Control',
      designation: 'Senior Analyst',
      email: 'meera.nair@audit-test.local',
      joiningDate: '2026-01-15',
      basicSalary: 45000,
      hra: 18000,
      allowances: 7000,
      status: 'ACTIVE',
      provisionUserAccount: true,
    },
  });
  db = res1.db;
  activeEmp = db.employees.find((e) => e.empCode === 'EMP-AUDIT-101')!;
  assert.ok(activeEmp, 'Created active employee should exist in db.employees');
  assert.equal(activeEmp.status, 'ACTIVE');
  assert.equal(activeEmp.organisation_id, ORG_ID);

  const resTrainer = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createEmployee',
    payload: {
      empCode: 'EMP-AUDIT-TRN',
      name: 'Dr. Ravi Kulkarni',
      department: 'Quality Assurance',
      designation: 'QA Trainer',
      email: 'ravi.k@audit-test.local',
      joiningDate: '2025-05-10',
      basicSalary: 70000,
      hra: 25000,
      allowances: 15000,
      status: 'ACTIVE',
    },
  });
  db = resTrainer.db;
  trainerEmp = db.employees.find((e) => e.empCode === 'EMP-AUDIT-TRN')!;
  assert.ok(trainerEmp, 'Created trainer employee should exist in db.employees');

  inactiveEmp = {
    ...activeEmp,
    id: 'emp_inactive_audit',
    empCode: 'EMP-AUDIT-999',
    name: 'Inactive Worker',
    status: 'OFFBOARDED',
  };
  foreignEmp = {
    ...activeEmp,
    id: 'emp_foreign_audit',
    organisation_id: OTHER_ORG_ID,
    empCode: 'EMP-FOREIGN-01',
    name: 'Other Org Employee',
    status: 'ACTIVE',
  };
  db = { ...db, employees: [inactiveEmp, foreignEmp, ...db.employees] };
});

// Method A authored SOP + SHA-256 Method B uploaded PDF SOP
let authoredSopId = '';
let draftSopId = '';

test('Method A Authored SOP & Method B Uploaded PDF SOP activate to EFFECTIVE; draft edits locked post-activation', () => {
  const draft = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createSop',
    payload: {
      sopNumber: 'SOP-AUTH-100',
      title: 'Analytical Balance Calibration Procedure',
      department: 'Quality Control',
      version: '1.0',
      creationMode: 'AUTHORED',
      authoredContent: {
        purpose: 'Ensure accurate mass measurements.',
        scope: 'All QC analytical balances.',
        procedure: '1. Verify level bubble. 2. Perform daily weight check.',
      },
    },
  });
  db = draft.db;
  authoredSopId = (draft.result as { id: string }).id;

  db = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'updateSopDraftContent',
    payload: {
      sopId: authoredSopId,
      authoredContent: {
        purpose: 'Ensure accurate traceable mass measurements.',
        scope: 'All QC analytical balances.',
        procedure: '1. Verify level bubble. 2. Run certified calibration weights.',
      },
    },
  }).db;

  const d2 = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createSop',
    payload: {
      sopNumber: 'SOP-DRAFT-200',
      title: 'Unapproved Draft SOP',
      department: 'Quality Assurance',
      version: '1.0',
      creationMode: 'AUTHORED',
      authoredContent: { purpose: 'P', scope: 'S', procedure: 'Proc' },
    },
  });
  db = d2.db;
  draftSopId = (d2.result as { id: string }).id;

  db = approveSopToEffective(db, authoredSopId);
  assert.equal(db.sops.find((s) => s.id === authoredSopId)!.status, 'EFFECTIVE');

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'updateSopDraftContent',
      payload: { sopId: authoredSopId, authoredContent: { purpose: 'Tamper', scope: 'S', procedure: 'P' } },
    });
  }, BadRequestError);

  const pdfBuf = Buffer.from('%PDF-1.7\n%controlled-sop-pdf-content\n%%EOF\n', 'latin1');
  const checksum = computeSha256Hex(pdfBuf);
  const pdfDoc: DocumentAttachment = {
    id: 'doc_pdf_audit_1',
    organisation_id: ORG_ID,
    module: 'sop_docx',
    recordRef: 'SOP-PDF-300',
    fileName: 'SOP-PDF-300.pdf',
    mimeType: 'application/pdf',
    sizeBytes: pdfBuf.length,
    version: 1,
    status: 'ACTIVE',
    sha256Checksum: checksum,
    fileSignatureValid: true,
    storageKey: 'sop_pdf_300.pdf',
    uploadedById: admin.id,
    uploadedByName: admin.name,
    uploadedByRole: admin.roleTitle,
    uploadedAt: new Date().toISOString(),
    remarks: 'Controlled SOP PDF upload for audit test',
  };
  db = { ...db, documents: [pdfDoc, ...db.documents] };
  const pdfSop = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createSop',
    payload: {
      sopNumber: 'SOP-PDF-300',
      title: 'Controlled Uploaded PDF SOP',
      department: 'Quality Assurance',
      version: '1.0',
      creationMode: 'UPLOADED',
    },
  });
  db = pdfSop.db;
  const pdfSopId = (pdfSop.result as { id: string }).id;
  db = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'attachSopDocx',
    payload: { sopId: pdfSopId, docId: pdfDoc.id, fileName: pdfDoc.fileName },
  }).db;
  db = approveSopToEffective(db, pdfSopId);
  const effPdf = db.sops.find((s) => s.id === pdfSopId)!;
  assert.equal(effPdf.status, 'EFFECTIVE');
  assert.equal(effPdf.sopDocumentChecksum, checksum);
  assert.notEqual(computeSha256Hex(Buffer.from('%PDF-1.7\n%TAMPERED\n%%EOF\n', 'latin1')), checksum);
});

// T2 + Negative LMS validation
let v1TrainingId = '';
test('T2 & Negative LMS: Rejects blank/missing/inactive/foreign/draft/duplicate assignments; completes valid SOP training', () => {
  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { employeeId: '', category: 'SOP', sopId: authoredSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { empCode: 'EMP-101', category: 'SOP', sopId: authoredSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { employeeId: inactiveEmp.id, category: 'SOP', sopId: authoredSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { employeeId: foreignEmp.id, category: 'SOP', sopId: authoredSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { employeeId: activeEmp.id, category: 'SOP', sopId: draftSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);

  const assigned = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
    payload: {
      employeeId: activeEmp.id,
      category: 'SOP',
      sopId: authoredSopId,
      trainerEmployeeId: trainerEmp.id,
      dueDate: '2026-12-31',
      mandatory: true,
    },
  });
  db = assigned.db;
  const rec = assigned.result as { id: string; empCode: string; empName: string; sopVersion: string };
  v1TrainingId = rec.id;
  assert.equal(rec.empCode, activeEmp.empCode);
  assert.equal(rec.empName, activeEmp.name);
  assert.equal(rec.sopVersion, '1.0');

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: {
        employeeId: activeEmp.id,
        category: 'SOP',
        sopId: authoredSopId,
        trainerEmployeeId: trainerEmp.id,
      },
    });
  }, ConflictError);

  const bulk = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'bulkAssignTraining',
    payload: {
      employeeIds: [activeEmp.id, inactiveEmp.id, foreignEmp.id, trainerEmp.id],
      category: 'SOP',
      sopId: authoredSopId,
      trainerEmployeeId: trainerEmp.id,
    },
  });
  db = bulk.db;
  const bulkRes = bulk.result as { assignedCount: number; rejected: Array<{ employeeId: string; reason: string }> };
  assert.equal(bulkRes.assignedCount, 1);
  assert.equal(bulkRes.rejected.length, 3);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: qaHead, orgId: ORG_ID, actionName: 'completeTrainingRecord',
      payload: { trainingId: v1TrainingId, assessmentScore: 95 },
    });
  }, BadRequestError);

  db = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'completeTrainingRecord',
    payload: { trainingId: v1TrainingId, assessmentScore: 95, trainerVerified: true, trainerId: trainerEmp.id, trainerName: trainerEmp.name },
  }).db;
  const qualified = db.trainingRecords.find((t) => t.id === v1TrainingId)!;
  assert.equal(qualified.result, 'PASS');
  assert.ok(qualified.qualifiedAt);
});

// T3: SOP Revision
test('T3: SOP Revision supersedes v1.0, preserves historical training, and allows retraining on v2.0', () => {
  const rev = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'reviseSop',
    payload: { sopId: authoredSopId, newVersion: '2.0', reason: 'Updated weight tolerance limits' },
  });
  db = rev.db;
  const v2SopId = (rev.result as { id: string }).id;
  assert.equal(db.sops.find((s) => s.id === authoredSopId)!.status, 'EFFECTIVE');

  db = approveSopToEffective(db, v2SopId);
  assert.equal(db.sops.find((s) => s.id === v2SopId)!.status, 'EFFECTIVE');
  assert.equal(db.sops.find((s) => s.id === authoredSopId)!.status, 'SUPERSEDED');
  const oldTrn = db.trainingRecords.find((t) => t.id === v1TrainingId)!;
  assert.equal(oldTrn.result, 'PASS');
  assert.equal(oldTrn.isHistoricalRevision, true);

  assert.throws(() => {
    executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
      payload: { employeeId: activeEmp.id, category: 'SOP', sopId: authoredSopId, trainerEmployeeId: trainerEmp.id },
    });
  }, BadRequestError);
  const retrain = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'createTrainingRecord',
    payload: { employeeId: activeEmp.id, category: 'SOP', sopId: v2SopId, trainerEmployeeId: trainerEmp.id },
  });
  db = retrain.db;
  assert.equal((retrain.result as { sopVersion: string }).sopVersion, '2.0');
});

// T4: Change Control Full Lifecycle
test('T4: Change Control progresses PROPOSED -> CFT_ASSIGNED -> IMPACT_ASSESSED -> QA_APPROVED -> IMPLEMENTED -> EFFECTIVENESS_VERIFIED -> CLOSED', () => {
  const ccfCreate = executeServerErpMutation({
    db, user: deptReviewer, orgId: ORG_ID, actionName: 'createChangeControl',
    payload: {
      title: 'Update Analytical Balance Calibration Interval',
      category: 'Equipment',
      impactSummary: 'Applies to QC balances.',
      requestedBy: deptReviewer.name,
    },
  });
  db = ccfCreate.db;
  const ccfId = (ccfCreate.result as { id: string } | undefined)?.id
    ?? db.changeControls.find((c) => c.title === 'Update Analytical Balance Calibration Interval')!.id;

  db = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'CFT_ASSIGNED', cftMembers: [{ name: 'QA Head', department: 'Quality Assurance', role: 'Approver' }] },
  }).db;
  db = executeServerErpMutation({
    db, user: deptReviewer, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'IMPACT_ASSESSED', impactAssessment: 'Low product risk; requires SOP revision & retraining.' },
  }).db;
  db = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'QA_APPROVED' },
  }).db;
  db = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'IMPLEMENTED', implementationSummary: 'SOP updated to v2.0', linkedSopId: authoredSopId },
  }).db;
  db = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'EFFECTIVENESS_VERIFIED', effectivenessVerification: 'Zero calibration drift over 30 days.' },
  }).db;
  db = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'advanceChangeControl',
    payload: { ccfId, nextStatus: 'CLOSED' },
  }).db;

  const finalCcf = db.changeControls.find((c) => c.id === ccfId)!;
  assert.equal(finalCcf.status, 'CLOSED');
  assert.ok(finalCcf.closedAt);
});

// T6–T9: Module backbone & GL Double-Entry Balance Check
test('T6-T9: ERP seed backbone links P2P, PP, WM, SD and maintains balanced GL journals', () => {
  assert.ok(db.purchaseOrders.length > 0, 'P2P Purchase Orders exist');
  assert.ok(db.qcLots.length > 0, 'QM Inspection Lots exist');
  assert.ok(db.productionOrders.length > 0, 'PP Production Orders exist');
  assert.ok(db.salesOrders.length > 0, 'SD Sales Orders exist');

  const byRef = new Map<string, { dr: number; cr: number }>();
  for (const g of db.glEntries.filter((x) => x.organisation_id === ORG_ID)) {
    const key = g.entryNumber || g.id;
    const agg = byRef.get(key) ?? { dr: 0, cr: 0 };
    agg.dr += Number(g.debit || 0);
    agg.cr += Number(g.credit || 0);
    byRef.set(key, agg);
  }
  assert.ok(byRef.size > 0, 'GL entries exist');
  for (const [ref, agg] of byRef) {
    assert.equal(
      Math.round(agg.dr * 100),
      Math.round(agg.cr * 100),
      `GL entry ${ref} unbalanced: DR=${agg.dr}, CR=${agg.cr}`
    );
  }
});

// T10: Exit Management -> 7-Dept No-Dues -> Balanced F&F GL DR=CR -> Offboarded & Account Suspended
test('T10: Exit Management completes 7-Dept No-Dues, posts balanced F&F GL (DR=CR), offboards employee, and suspends account', () => {
  const empUser = makeUser({
    id: 'u_emp_exit',
    organisation_id: ORG_ID,
    name: activeEmp.name,
    email: activeEmp.email || 'meera.nair@audit-test.local',
    roleTitle: 'Senior Analyst',
    roleTemplate: 'STANDARD_OPERATOR',
    status: 'ACTIVE',
  });
  db = { ...db, users: [empUser, ...db.users] };

  const exitInit = executeServerErpMutation({
    db, user: admin, orgId: ORG_ID, actionName: 'initiateEmployeeExit',
    payload: {
      empId: activeEmp.id,
      exitType: 'RESIGNATION',
      resignationDate: '2026-11-01',
      noticePeriodDays: 30,
      lastWorkingDay: '2026-11-30',
      reason: 'Career move',
    },
  });
  db = exitInit.db;
  const exitCase = db.exitClearances.find((x) => x.empId === activeEmp.id)!;
  assert.ok(exitCase, 'Exit case should exist in db.exitClearances');

  for (const clr of exitCase.clearances) {
    db = executeServerErpMutation({
      db, user: admin, orgId: ORG_ID, actionName: 'clearDepartmentNoDues',
      payload: { exitId: exitCase.id, departmentKey: clr.departmentKey, recoveryAmount: 0, remarks: 'No dues.' },
    }).db;
  }

  const fnf = executeServerErpMutation({
    db, user: qaHead, orgId: ORG_ID, actionName: 'generateFnfSettlement',
    payload: { exitId: exitCase.id, payableDays: 25, leaveEncashmentDays: 5 },
  });
  db = fnf.db;

  const updatedEmp = db.employees.find((e) => e.id === activeEmp.id)!;
  assert.equal(updatedEmp.status, 'OFFBOARDED');

  const updatedUser = db.users.find((u) => u.id === empUser.id)!;
  assert.equal(updatedUser.status, 'SUSPENDED', 'Linked ERP account must be suspended after F&F settlement');

  const settledCase = db.exitClearances.find((x) => x.id === exitCase.id)!;
  const jvNo = settledCase.fnfSettlement?.fiJournalEntryNo;
  assert.ok(jvNo, 'F&F FI Journal Entry number recorded');
  const fnfGlLines = db.glEntries.filter((g) => g.entryNumber === jvNo);
  assert.equal(fnfGlLines.length, 2, 'F&F settlement must post balanced DR + CR pair');
  const totalDr = fnfGlLines.reduce((s, l) => s + Number(l.debit || 0), 0);
  const totalCr = fnfGlLines.reduce((s, l) => s + Number(l.credit || 0), 0);
  assert.equal(totalDr, totalCr, 'F&F GL must be balanced (DR === CR)');
  assert.ok(totalDr > 0, 'F&F GL amount must be positive');
});

console.log(`\nALL ${passed} MASTER AUDIT TESTS PASSED.`);
