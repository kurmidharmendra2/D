import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type {
  ElectronicSignatureRecord,
  ErpDatabaseState,
  ErpUser,
  StorageUnit,
  WarehouseBin,
  WarehouseTask,
} from '../src/types/erp.ts';
import { BadRequestError, ForbiddenError, executeServerErpMutation } from './erpMutations.ts';
import {
  buildBatchGenealogy,
  buildDefaultDispensingBooths,
  buildDefaultWmBins,
  buildDefaultWmStorageTypes,
  buildWmExceptionsList,
  buildWmExecutiveSummary,
} from './wmEngine.ts';
import { verifyFormalSignature } from './esignService.ts';

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Warehouse & QA',
    status: 'ACTIVE',
    privileges: buildPrivilegesForRole(overrides.roleTemplate),
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

function exec(db: ErpDatabaseState, user: ErpUser, orgId: string, actionName: string, payload: Record<string, unknown>) {
  return executeServerErpMutation({ db, user, orgId, actionName, payload });
}

function run() {
  const orgId = 'ORG-WM-TEST';
  const seed = createDemoSeedData();
  let db: ErpDatabaseState = {
    ...seed,
    organisations: [{ ...seed.organisations[0], organisation_id: orgId, name: 'WM GMP Test Plant' }],
    stockBatches: [
      {
        id: 'bat-ok-1',
        organisation_id: orgId,
        materialCode: 'RM-API-101',
        materialName: 'Paracetamol IP API',
        materialType: 'RM',
        batchNumber: 'B-OK-2026-01',
        qty: 120,
        uom: 'KG',
        unitCost: 850,
        binLocation: 'BIN-Q1-01',
        rackZone: 'Q01',
        receivedDate: '2026-01-10',
        mfgDate: '2026-01-01',
        expiryDate: '2029-12-31',
        qcStatus: 'UNRESTRICTED_USE',
        reorderLevel: 50,
      },
      {
        id: 'bat-hold-2',
        organisation_id: orgId,
        materialCode: 'RM-API-102',
        materialName: 'Metformin HCl IP',
        materialType: 'RM',
        batchNumber: 'B-QH-2026-02',
        qty: 80,
        uom: 'KG',
        unitCost: 600,
        binLocation: 'BIN-Q1-04',
        rackZone: 'Q01',
        receivedDate: '2026-02-10',
        mfgDate: '2026-02-01',
        expiryDate: '2029-06-30',
        qcStatus: 'QUALITY_HOLD',
        reorderLevel: 40,
      },
      {
        id: 'bat-exp-3',
        organisation_id: orgId,
        materialCode: 'RM-EXC-103',
        materialName: 'MCC PH-102',
        materialType: 'RM',
        batchNumber: 'B-EXP-2024-01',
        qty: 50,
        uom: 'KG',
        unitCost: 220,
        binLocation: 'APP-B1-01',
        rackZone: 'RM1',
        receivedDate: '2022-01-10',
        mfgDate: '2022-01-01',
        expiryDate: '2024-01-01',
        qcStatus: 'UNRESTRICTED_USE',
        reorderLevel: 20,
      },
    ],
    wmStorageTypes: buildDefaultWmStorageTypes(orgId),
    wmBins: buildDefaultWmBins(orgId),
    dispensingBooths: buildDefaultDispensingBooths(orgId),
    storageUnits: [],
    warehouseTasks: [],
    boothLineClearances: [],
    partialDrumRecords: [],
    tempRhLogs: [],
    batchRecalls: [],
    electronicSignatures: [],
    wmExceptions: [],
    materialDocuments: [],
  };

  const wmUser = makeUser({ id: 'usr-wm', organisation_id: orgId, name: 'WM Officer', roleTemplate: 'WAREHOUSE_OFFICER', roleTitle: 'Warehouse Officer' });
  const qaUser = makeUser({ id: 'usr-qa', organisation_id: orgId, name: 'QA Head', roleTemplate: 'QA_QC_LEAD', roleTitle: 'QA Head' });
  const rootUser = makeUser({
    id: 'usr-root',
    organisation_id: orgId,
    name: 'Root Owner',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    roleTitle: 'Super-Super Admin',
    isSuperDeveloper: true,
  });

  // 1. Storage types & bins seeded
  assert.ok((db.wmStorageTypes ?? []).length >= 11, 'All 11 pharma storage types (902..999) must be seeded');
  assert.ok((db.wmBins ?? []).length >= 10);

  // 2. Register Storage Unit (LENUM) & enforce bin capacity block
  const suRes = exec(db, wmUser, orgId, 'createStorageUnit', {
    materialCode: 'RM-API-101',
    batchNumber: 'B-OK-2026-01',
    binCode: 'APP-A1-01',
    containerType: 'DRUM',
    netWeightKg: 100,
    tareWeightKg: 6,
  });
  db = suRes.db;
  const su = suRes.result as StorageUnit;
  assert.ok(su.lenum.startsWith('SU-'));

  assert.throws(
    () =>
      exec(db, wmUser, orgId, 'createStorageUnit', {
        materialCode: 'RM-API-101',
        batchNumber: 'B-OK-2026-01',
        binCode: 'APP-A1-01',
        netWeightKg: 5000, // exceeds 1500 kg max
      }),
    BadRequestError,
    'Over-capacity SU registration must be blocked'
  );

  // 3. Partial drum split & parent-child genealogy + automatic return WT
  const splitRes = exec(db, wmUser, orgId, 'splitOrReturnPartialDrum', {
    parentLenum: su.lenum,
    issuedQty: 30,
    returnBinCode: 'APP-A1-02',
    resealed: true,
    containerCondition: 'GOOD',
  });
  db = splitRes.db;
  assert.equal((db.partialDrumRecords ?? []).length, 1);
  assert.equal((db.partialDrumRecords ?? [])[0].remainingQty, 70);
  assert.ok((db.storageUnits ?? []).some((s) => s.parentLenum === su.lenum && s.netWeightKg === 70));

  // 4. Dual TO / EWM WT task creation & atomic confirmation
  const toRes = exec(db, wmUser, orgId, 'createWarehouseTask', {
    docMode: 'TRANSFER_ORDER',
    taskType: 'PUTAWAY',
    batchNumber: 'B-OK-2026-01',
    qty: 50,
    destStorageType: 'RM1',
    destBinCode: 'APP-A1-02',
  });
  db = toRes.db;
  const toTask = toRes.result as WarehouseTask;
  assert.ok(toTask.taskNo.startsWith('TO-'));

  const confRes = exec(db, wmUser, orgId, 'confirmWarehouseTask', { taskId: toTask.id });
  db = confRes.db;
  assert.equal((db.warehouseTasks ?? []).find((t) => t.id === toTask.id)?.status, 'CONFIRMED');
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'B-OK-2026-01')?.binLocation, 'APP-A1-02');
  assert.ok((db.materialDocuments ?? []).length >= 1, 'Task confirmation must write MATDOC entry');

  // 5. Bin putaway block prevents task creation into locked bin
  const targetBin = (db.wmBins ?? []).find((b) => b.binCode === 'APP-A1-01') as WarehouseBin;
  db = exec(db, wmUser, orgId, 'setWmBinBlock', { binId: targetBin.id, putawayBlocked: true, blockReason: 'Cleaning' }).db;
  assert.throws(
    () =>
      exec(db, wmUser, orgId, 'createWarehouseTask', {
        docMode: 'WAREHOUSE_TASK',
        taskType: 'BIN_TO_BIN',
        batchNumber: 'B-OK-2026-01',
        qty: 10,
        destBinCode: 'APP-A1-01',
      }),
    BadRequestError,
    'Putaway-blocked bin must reject incoming tasks'
  );

  // 6. GMP interlocks: Quarantine Hold & Expired batch blocked from PICKING
  assert.throws(
    () =>
      exec(db, wmUser, orgId, 'createWarehouseTask', {
        docMode: 'WAREHOUSE_TASK',
        taskType: 'PICKING',
        batchNumber: 'B-QH-2026-02',
        qty: 10,
        destBinCode: 'DSP-STG-01',
      }),
    BadRequestError,
    'Quarantine stock must be blocked from picking'
  );
  assert.throws(
    () =>
      exec(db, wmUser, orgId, 'createWarehouseTask', {
        docMode: 'WAREHOUSE_TASK',
        taskType: 'PICKING',
        batchNumber: 'B-EXP-2024-01',
        qty: 10,
        destBinCode: 'DSP-STG-01',
      }),
    BadRequestError,
    'Expired stock must be blocked from picking'
  );

  // 7. Automatic low-bin replenishment generates EWM Warehouse Tasks
  const replRes = exec(db, wmUser, orgId, 'triggerWmReplenishmentTasks', {});
  db = replRes.db;
  assert.ok(((replRes.result as WarehouseTask[]) ?? []).length >= 1, 'Replenishment must generate tasks for low bins');

  // 8. Dispensing Booth line clearance blocks incomplete checks & clears when complete
  const lcFail = exec(db, wmUser, orgId, 'recordBoothLineClearance', {
    boothCode: 'BOOTH-API-01',
    processOrderNo: 'PRO-TEST-1',
    previousMaterialCleared: false,
    equipmentCleaned: true,
    envWithinLimits: true,
    balanceCalibrated: true,
  });
  db = lcFail.db;
  assert.equal((db.dispensingBooths ?? []).find((b) => b.boothCode === 'BOOTH-API-01')?.lineClearanceStatus, 'BLOCKED');

  const lcOk = exec(db, wmUser, orgId, 'recordBoothLineClearance', {
    boothCode: 'BOOTH-API-01',
    processOrderNo: 'PRO-TEST-1',
    previousMaterialCleared: true,
    equipmentCleaned: true,
    envWithinLimits: true,
    balanceCalibrated: true,
    tempC: 21,
    rhPct: 45,
  });
  db = lcOk.db;
  assert.equal((db.dispensingBooths ?? []).find((b) => b.boothCode === 'BOOTH-API-01')?.lineClearanceStatus, 'CLEARED');

  // 9. Temp/RH Excursion logs exception & optionally places hold
  const excRes = exec(db, wmUser, orgId, 'logTempRhReading', {
    storageTypeCode: 'RM1',
    tempC: 34,
    rhPct: 82,
    applyHoldOnExcursion: true,
  });
  db = excRes.db;
  assert.ok((db.wmExceptions ?? []).some((e) => e.exceptionType === 'TEMP_RH_EXCURSION'));

  // 10. Batch Recall auto-blocks matching batch & SU across warehouse
  const recallRes = exec(db, qaUser, orgId, 'initiateBatchRecall', {
    batchNumber: 'B-OK-2026-01',
    severity: 'CLASS_I',
    reason: 'Stability OOS alert',
  });
  db = recallRes.db;
  assert.equal(db.stockBatches.find((b) => b.batchNumber === 'B-OK-2026-01')?.qcStatus, 'BLOCKED');
  assert.ok((db.batchRecalls ?? []).length === 1);

  // 11. Cryptographic e-signature creation + tamper detection + immutable delete block
  const sigRes = exec(db, qaUser, orgId, 'appendElectronicSignature', {
    recordId: toTask.id,
    recordRef: toTask.taskNo,
    moduleKey: 'wm',
    meaning: 'QA_RELEASED',
    reason: 'Batch review verified',
    documentSnapshot: { taskNo: toTask.taskNo, qty: 50 },
  });
  db = sigRes.db;
  const sigRec = sigRes.result as ElectronicSignatureRecord;
  const verifyOk = verifyFormalSignature(
    {
      signatureId: sigRec.signatureId,
      signingKeyRef: sigRec.signingKeyRef,
      algorithm: 'HMAC-SHA256',
      documentHashSha256: sigRec.documentHashSha256,
      signatureDigest: sigRec.signatureDigest,
      signedAt: sigRec.signedAt,
      meaning: sigRec.meaning,
      boundFields: {
        organisationId: orgId,
        userId: qaUser.id,
        recordId: toTask.id,
        documentVersion: '1.0',
        mfaVerified: false,
      },
    },
    { taskNo: toTask.taskNo, qty: 50 }
  );
  assert.equal(verifyOk.valid, true, 'Intact signed snapshot must verify');
  const verifyTampered = verifyFormalSignature(
    {
      signatureId: sigRec.signatureId,
      signingKeyRef: sigRec.signingKeyRef,
      algorithm: 'HMAC-SHA256',
      documentHashSha256: sigRec.documentHashSha256,
      signatureDigest: sigRec.signatureDigest,
      signedAt: sigRec.signedAt,
      meaning: sigRec.meaning,
      boundFields: {
        organisationId: orgId,
        userId: qaUser.id,
        recordId: toTask.id,
        documentVersion: '1.0',
        mfaVerified: false,
      },
    },
    { taskNo: toTask.taskNo, qty: 999 }
  );
  assert.equal(verifyTampered.valid, false, 'Modified snapshot must invalidate signature');

  // Even Super-Super Admin CANNOT delete immutable electronicSignatures or batchRecalls
  assert.throws(
    () =>
      exec(db, rootUser, orgId, 'superAdminOverrideDelete', {
        collection: 'electronicSignatures',
        recordId: sigRec.id,
        reason: 'Attempted tamper',
      }),
    ForbiddenError,
    'Super-Super Admin must NOT delete immutable electronic signatures'
  );

  // 12. Executive Summary, Exceptions List & Batch Genealogy Trace
  const summary = buildWmExecutiveSummary(db, orgId);
  assert.equal(summary.activeRecalls, 1);
  assert.ok(summary.aiRecommendations.length >= 1, 'Advisory AI insights must populate');
  const exceptions = buildWmExceptionsList(db, orgId);
  assert.ok(exceptions.some((e) => e.exceptionType === 'EXPIRED_MATERIAL'));
  assert.ok(exceptions.some((e) => e.exceptionType === 'BATCH_RECALL'));
  const trace = buildBatchGenealogy(db, orgId, 'B-OK-2026-01');
  assert.equal(trace.matchedBatches.length, 1);
  assert.equal(trace.partialDrums.length, 1);
  assert.equal(trace.recalls.length, 1);

  console.log('PASS: SAP WM / EWM & Pharmaceutical GMP test suite (all 12 scenarios passed).');
}

run();
