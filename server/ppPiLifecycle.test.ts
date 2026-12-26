import assert from 'node:assert/strict';
import { createDemoSeedData, buildPrivilegesForRole } from '../src/data/erpDemoSeed.ts';
import type {
  ErpDatabaseState,
  ErpUser,
  PpFgHandoverRecord,
  PpMasterRecipe,
  PpMrnRecord,
  PpOrderCostingRecord,
  PpPhaseConfirmation,
  PpPlannedOrder,
  ProductionOrder,
} from '../src/types/erp.ts';
import { BadRequestError, ForbiddenError, executeServerErpMutation } from './erpMutations.ts';
import {
  buildDefaultPpWorkCenters,
  buildPpExecutiveSummary,
  buildPpMrpOverview,
  buildPpOrderTrace,
  calculateConfigurablePotencyQty,
} from './ppEngine.ts';

function makeUser(
  overrides: Partial<ErpUser> & Pick<ErpUser, 'id' | 'organisation_id' | 'name' | 'roleTemplate' | 'roleTitle'>
): ErpUser {
  return {
    department: 'Production & QA',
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
  const orgId = 'ORG-PP-TEST';
  const seed = createDemoSeedData();

  let db: ErpDatabaseState = {
    ...seed,
    organisations: [{ ...seed.organisations[0], organisation_id: orgId, name: 'PP-PI Test Pharma Plant' }],
    boms: [
      {
        id: 'bom-pp-1',
        organisation_id: orgId,
        bomCode: 'BOM-PCM-500',
        mfrCode: 'MFR-PCM-500',
        productCode: 'FG-PCM-500',
        productName: 'Paracetamol 500mg Tablets',
        batchSize: 10000,
        uom: 'Tabs',
        version: '1.0',
        status: 'EFFECTIVE',
        origin: 'PRODUCTION',
        components: [
          {
            materialCode: 'RM-API-PCM',
            materialName: 'Paracetamol IP API',
            materialType: 'RM',
            qtyPerBatch: 50,
            uom: 'Kg',
            isApi: true,
            defaultPotencyPct: 98.0,
            defaultLodPct: 1.0,
          },
          {
            materialCode: 'RM-EXC-MCC',
            materialName: 'Microcrystalline Cellulose',
            materialType: 'RM',
            qtyPerBatch: 15,
            uom: 'Kg',
            isApi: false,
          },
        ],
      },
    ],
    stockBatches: [
      {
        id: 'stk-api-ok',
        organisation_id: orgId,
        batchNumber: 'API-OK-2026',
        materialCode: 'RM-API-PCM',
        materialName: 'Paracetamol IP API',
        materialType: 'RM',
        binLocation: 'BIN-RM-01',
        rackZone: 'RM-APPROVED',
        qty: 200,
        uom: 'Kg',
        reorderLevel: 20,
        unitCost: 420,
        receivedDate: '2026-01-10',
        mfgDate: '2026-01-01',
        expiryDate: '2029-12-31',
        qcStatus: 'UNRESTRICTED_USE',
      },
      {
        id: 'stk-api-exp',
        organisation_id: orgId,
        batchNumber: 'API-EXP-2024',
        materialCode: 'RM-API-PCM',
        materialName: 'Paracetamol IP API',
        materialType: 'RM',
        binLocation: 'BIN-RM-02',
        rackZone: 'RM-APPROVED',
        qty: 50,
        uom: 'Kg',
        reorderLevel: 20,
        unitCost: 400,
        receivedDate: '2023-01-10',
        mfgDate: '2023-01-01',
        expiryDate: '2024-01-01',
        qcStatus: 'UNRESTRICTED_USE',
      },
      {
        id: 'stk-exc-ok',
        organisation_id: orgId,
        batchNumber: 'EXC-OK-2026',
        materialCode: 'RM-EXC-MCC',
        materialName: 'Microcrystalline Cellulose',
        materialType: 'RM',
        binLocation: 'BIN-RM-03',
        rackZone: 'RM-APPROVED',
        qty: 100,
        uom: 'Kg',
        reorderLevel: 10,
        unitCost: 180,
        receivedDate: '2026-01-15',
        mfgDate: '2026-01-01',
        expiryDate: '2029-12-31',
        qcStatus: 'UNRESTRICTED_USE',
      },
    ],
    equipment: [
      {
        ...seed.equipment[0],
        id: 'eqp-pp-1',
        organisation_id: orgId,
        equipmentCode: 'EQP-GRAN-01',
        name: 'RMG Granulator 01',
        operationalStatus: 'AVAILABLE',
        calibrationStatus: 'VALID',
      },
    ],
    productionOrders: [],
    bmrs: [],
    bprs: [],
    qcLots: [],
    glEntries: [],
    materialDocuments: [],
    p2pDocumentLinks: [],
    ppWorkCenters: buildDefaultPpWorkCenters(orgId),
    ppMasterRecipes: [],
    ppProductionVersions: [],
    ppPlannedOrders: [],
    ppMrns: [],
    ppPhaseConfirmations: [],
    ppIpqcChecks: [],
    ppFgHandovers: [],
    ppOrderCostings: [],
    ppDeviations: [],
  };

  const superAdmin = makeUser({
    id: 'u-root',
    organisation_id: orgId,
    name: 'Root Admin',
    roleTemplate: 'SUPER_SUPER_DEVELOPER',
    roleTitle: 'Super-Super Admin',
    isSuperDeveloper: true,
  });

  // 1. Configurable potency/LOD engine avoids double correction
  const stdBoth = calculateConfigurablePotencyQty(50, 98, 2, 'STANDARD_BOTH');
  const assayOnly = calculateConfigurablePotencyQty(50, 98, 2, 'ASSAY_ONLY');
  const lodOnly = calculateConfigurablePotencyQty(50, 98, 2, 'LOD_ONLY');
  const asIs = calculateConfigurablePotencyQty(50, 98, 2, 'AS_IS');
  assert.ok(stdBoth > assayOnly, 'STANDARD_BOTH must exceed ASSAY_ONLY');
  assert.equal(asIs, 50, 'AS_IS must not adjust quantity');
  assert.ok(lodOnly > 50, 'LOD_ONLY must increase quantity for moisture');
  console.log('PASS 1: Configurable API potency/LOD calculation');

  // 2. Work Center + Master Recipe + QA Approval + Production Version (blocked until approved)
  const rRec = exec(db, superAdmin, orgId, 'upsertPpMasterRecipe', {
    recipeCode: 'REC-PCM-500',
    productCode: 'FG-PCM-500',
    productName: 'Paracetamol 500mg Tablets',
    stdBatchSize: 10000,
    uom: 'Tabs',
    version: '1.0',
  });
  db = rRec.db;
  const recipe = rRec.result as PpMasterRecipe;
  assert.equal(recipe.phases.length, 7);

  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'upsertPpProductionVersion', {
        versionCode: '0001',
        bomId: 'bom-pp-1',
        recipeId: recipe.id,
      }),
    BadRequestError,
    'Must block Production Version linking unapproved Master Recipe'
  );

  db = exec(db, superAdmin, orgId, 'approvePpMasterRecipe', { recipeId: recipe.id }).db;
  db = exec(db, superAdmin, orgId, 'upsertPpProductionVersion', {
    versionCode: '0001',
    bomId: 'bom-pp-1',
    recipeId: recipe.id,
  }).db;
  assert.equal((db.ppProductionVersions ?? []).length, 1);
  console.log('PASS 2: Work Center, Master Recipe approval gate & Production Version (C223)');

  // 3. MRP -> Planned Order -> Convert to Process Order (CRTD)
  const rMrp = exec(db, superAdmin, orgId, 'runPpMrpEngine', {
    bomId: 'bom-pp-1',
    targetBatches: 1,
    generatePrs: true,
  });
  db = rMrp.db;
  const plo = (rMrp.result as { plannedOrder: PpPlannedOrder }).plannedOrder;
  assert.equal(plo.status, 'OPEN');

  const rConv = exec(db, superAdmin, orgId, 'convertPlannedOrderToProcessOrder', {
    plannedOrderId: plo.id,
    equipmentId: 'eqp-pp-1',
    batchNumber: 'PCM-B-2026-01',
    potencyMethod: 'ASSAY_ONLY',
  });
  db = rConv.db;
  const order = (rConv.result as { order: ProductionOrder }).order;
  assert.equal(order.lifecycleStatus, 'CRTD');
  console.log('PASS 3: MRP -> Planned Order -> Process Order (CRTD)');

  // 4. Lifecycle enforcement (cannot skip REL; CRTD -> PREL -> REL passes)
  assert.throws(
    () => exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'CNF' }),
    BadRequestError,
    'Must block jumping over REL'
  );
  db = exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'PREL' }).db;
  db = exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'REL' }).db;
  assert.equal(db.productionOrders[0].lifecycleStatus, 'REL');
  console.log('PASS 4: Lifecycle transitions CRTD -> PREL -> REL enforced');

  // 5. MRN create & issue (261) + duplicate blocked + expired batch blocked
  const rMrn = exec(db, superAdmin, orgId, 'createPpMrn', {
    productionOrderNo: order.orderNumber,
    movementType: '261',
    potencyMethod: 'STANDARD_BOTH',
    idempotencyKey: 'mrn-key-1',
  });
  db = rMrn.db;
  const mrn = rMrn.result as PpMrnRecord;
  const rIssue = exec(db, superAdmin, orgId, 'issuePpMrn', { mrnId: mrn.id, idempotencyKey: 'mrn-key-1' });
  db = rIssue.db;
  assert.ok((rIssue.result as PpMrnRecord).matDocNumber?.startsWith('MD-'));
  assert.ok((db.materialDocuments ?? []).length >= 2);
  assert.throws(
    () => exec(db, superAdmin, orgId, 'issuePpMrn', { mrnId: mrn.id, idempotencyKey: 'mrn-key-1' }),
    BadRequestError,
    'Duplicate MRN issue must be blocked'
  );
  const rExpMrn = exec(db, superAdmin, orgId, 'createPpMrn', {
    productionOrderNo: order.orderNumber,
    movementType: '261',
    items: [
      {
        materialCode: 'RM-API-PCM',
        materialName: 'Paracetamol IP API',
        batchNumber: 'API-EXP-2024',
        isApi: true,
        standardQty: 5,
        potencyPct: 98,
        lodPct: 1,
        uom: 'Kg',
      },
    ],
  });
  db = rExpMrn.db;
  assert.throws(
    () => exec(db, superAdmin, orgId, 'issuePpMrn', { mrnId: (rExpMrn.result as PpMrnRecord).id }),
    BadRequestError,
    'Expired batch issue must be blocked'
  );
  console.log('PASS 5: MRN Mvt 261 + MATDOC + duplicate & expired batch interlocks');

  // 6. Sequential phase execution (0020 blocked before 0010; confirm 0010..0070)
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'confirmPpPhase', {
        productionOrderNo: order.orderNumber,
        phaseNo: '0020',
      }),
    BadRequestError,
    'Phase 0020 must be blocked before 0010'
  );
  for (const ph of ['0010', '0020', '0030', '0040', '0050', '0060', '0070']) {
    const rPh = exec(db, superAdmin, orgId, 'confirmPpPhase', {
      productionOrderNo: order.orderNumber,
      phaseNo: ph,
      observedParams: `OK @ ${ph}`,
    });
    db = rPh.db;
    assert.ok((rPh.result as PpPhaseConfirmation).confirmationNo.startsWith('CNF-'));
  }
  assert.equal(db.productionOrders[0].lifecycleStatus, 'CNF');
  console.log('PASS 6: Sequential shop-floor phase confirmations 0010..0070 -> CNF');

  // 7. Critical IPQC failure triggers Quality Hold & blocks FG Handover -> QA closes deviation
  const rFail = exec(db, superAdmin, orgId, 'recordPpIpqcCheck', {
    productionOrderNo: order.orderNumber,
    phaseNo: '0050',
    parameterName: 'Assay',
    specMin: 95,
    specMax: 105,
    observedValue: 88.2,
    uom: '%',
    isCritical: true,
  });
  db = rFail.db;
  assert.equal(db.productionOrders[0].qualityHoldActive, true);
  const autoDev = (db.ppDeviations ?? [])[0];
  assert.equal(autoDev.severity, 'CRITICAL');

  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'postFgGoodsReceiptAndHandover', {
        productionOrderNo: order.orderNumber,
        actualQty: 9900,
        packSize: '10 x 10 Blister',
      }),
    BadRequestError,
    'FG Handover must be blocked under active Quality Hold'
  );

  db = exec(db, superAdmin, orgId, 'closePpDeviation', {
    deviationId: autoDev.id,
    rootCause: 'Sample prep dilution error verified by retest',
    capaRef: 'CAPA-2026-09',
  }).db;
  assert.equal(db.productionOrders[0].qualityHoldActive, false);
  console.log('PASS 7: Critical IPQC auto-hold, deviation creation & QA hold release');

  // 8. FG Goods Receipt (101) & Digital Handover -> DLV
  const rHo = exec(db, superAdmin, orgId, 'postFgGoodsReceiptAndHandover', {
    productionOrderNo: order.orderNumber,
    actualQty: 9900,
    packSize: '10 x 10 Blister',
    warehouseSignBy: 'WH Supervisor',
  });
  db = rHo.db;
  const ho = rHo.result as PpFgHandoverRecord;
  assert.ok(ho.matDoc101.startsWith('MD-'));
  assert.equal(db.productionOrders[0].lifecycleStatus, 'DLV');
  console.log('PASS 8: FG GR (101) & Digital Handover -> DLV');

  // 9. TECO -> CLSD blocked before KO88 settlement -> Costing & Settlement (Dr == Cr) -> CLSD
  db = exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'TECO' }).db;
  assert.throws(
    () => exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'CLSD' }),
    BadRequestError,
    'CLSD must require settled costing'
  );

  const rCost = exec(db, superAdmin, orgId, 'calculateAndSettlePpOrderCost', {
    productionOrderNo: order.orderNumber,
  });
  db = rCost.db;
  const cost = rCost.result as PpOrderCostingRecord;
  assert.equal(cost.glDebitTotal, cost.glCreditTotal, 'Settlement GL Debit must equal Credit');
  assert.equal(cost.status, 'SETTLED');

  db = exec(db, superAdmin, orgId, 'advanceProcessOrderStatus', { orderId: order.id, targetStatus: 'CLSD' }).db;
  assert.equal(db.productionOrders[0].lifecycleStatus, 'CLSD');
  console.log('PASS 9: Balanced KO88 settlement (Dr == Cr) & TECO -> CLSD');

  // 10. Append-only GMP lock blocks superAdminOverrideDelete
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'ppPhaseConfirmations',
        recordId: (db.ppPhaseConfirmations ?? [])[0].id,
      }),
    ForbiddenError
  );
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'ppFgHandovers',
        recordId: ho.id,
      }),
    ForbiddenError
  );
  assert.throws(
    () =>
      exec(db, superAdmin, orgId, 'superAdminOverrideDelete', {
        collection: 'ppOrderCostings',
        recordId: cost.id,
      }),
    ForbiddenError
  );
  console.log('PASS 10: Append-only GMP records locked from override delete');

  // 11. Executive summary, MRP overview & Order traceability
  const summary = buildPpExecutiveSummary(db, orgId);
  assert.equal(summary.totalOrders, 1);
  assert.equal(summary.settledOrdersCount, 1);
  assert.ok(summary.advisoryInsights.every((i) => i.advisoryOnly === true));
  const mrp = buildPpMrpOverview(db, orgId);
  assert.equal(mrp.convertedPlannedOrders, 1);
  const trace = buildPpOrderTrace(db, orgId, order.orderNumber);
  assert.ok(trace && trace.confirmations.length === 7 && trace.handovers.length === 1 && trace.costing?.status === 'CLOSED');
  console.log('PASS 11: Executive summary, MRP overview, advisory AI & order trace');

  console.log('ALL_SAP_PP_PI_LIFECYCLE_TESTS_PASSED');
}

run();
