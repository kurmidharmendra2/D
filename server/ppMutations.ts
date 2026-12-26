import type {
  ActionPrivilege,
  BmrRecord,
  BprRecord,
  ErpDatabaseState,
  ErpUser,
  GlJournalEntry,
  MaterialDocumentEntry,
  ModuleKey,
  PpDeviationRecord,
  PpFgHandoverRecord,
  PpIpqcCheckRecord,
  PpMasterRecipe,
  PpMrnItem,
  PpMrnRecord,
  PpOrderCostingRecord,
  PpPhaseConfirmation,
  PpPlannedOrder,
  PpPotencyCalcMethod,
  PpProcessOrderLifecycleStatus,
  PpProductionVersion,
  PpWorkCenter,
  ProductionOrder,
  PurchaseRequisition,
  QcInspectionLot,
  WarehouseStockBatch,
} from '../src/types/erp.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  isSuperSuperAdmin,
  makeId,
} from './erpStore.ts';
import { appendP2pLink, nextMatDocNumber, resolveObycAccount } from './p2pBackbone.ts';
import { isBatchExpired } from './wmEngine.ts';
import {
  calculateConfigurablePotencyQty,
  DEFAULT_PHARMA_PHASES,
  validatePpLifecycleTransition,
} from './ppEngine.ts';

function requirePpPriv(user: ErpUser, module: ModuleKey, action: ActionPrivilege, errorCtor: new (m: string) => Error) {
  if (isSuperSuperAdmin(user)) return;
  if (!checkUserPrivilege(user, module, action)) {
    throw new errorCtor(`Access denied: missing '${action}' privilege on module '${module.toUpperCase()}'.`);
  }
}

export interface PpMutationResult {
  db: ErpDatabaseState;
  message: string;
  result?: unknown;
}

/**
 * Handles all SAP PP / PP-PI server-side mutations atomically.
 * Returns null if actionName is not a PP-PI action.
 */
export function executePpPiMutation(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
  BadRequestError: new (m: string) => Error;
  ForbiddenError: new (m: string) => Error;
}): PpMutationResult | null {
  const { db, user, orgId, actionName, payload, BadRequestError, ForbiddenError } = params;
  const nowIso = new Date().toISOString();
  const today = nowIso.slice(0, 10);
  const year = new Date().getFullYear();

  switch (actionName) {
    // 1. Work Center / Resource (CR01 / CR02)
    case 'upsertPpWorkCenter': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const code = String(payload.code || '').trim().toUpperCase();
      const name = String(payload.name || '').trim();
      if (!code || !name) throw new BadRequestError('Work center code and name are required.');
      const list = db.ppWorkCenters ?? [];
      const existing = list.find((w) => w.organisation_id === orgId && w.code === code);
      const next: PpWorkCenter = {
        id: existing?.id ?? makeId('ppwc'),
        organisation_id: orgId,
        code,
        name,
        plantCode: String(payload.plantCode || existing?.plantCode || 'P100').toUpperCase(),
        category: (payload.category || existing?.category || 'GRANULATION') as PpWorkCenter['category'],
        equipmentId: payload.equipmentId || existing?.equipmentId,
        capacityPerShift: Math.max(0, Number(payload.capacityPerShift ?? existing?.capacityPerShift ?? 10000)),
        capacityUom: String(payload.capacityUom || existing?.capacityUom || 'Tabs'),
        shiftsPerDay: Math.min(3, Math.max(1, Number(payload.shiftsPerDay ?? existing?.shiftsPerDay ?? 2))),
        machineRatePerHr: Math.max(0, Number(payload.machineRatePerHr ?? existing?.machineRatePerHr ?? 1000)),
        laborRatePerHr: Math.max(0, Number(payload.laborRatePerHr ?? existing?.laborRatePerHr ?? 400)),
        overheadRatePerHr: Math.max(0, Number(payload.overheadRatePerHr ?? existing?.overheadRatePerHr ?? 500)),
        areaClass: (payload.areaClass || existing?.areaClass || 'GRADE_D') as PpWorkCenter['areaClass'],
        status: (payload.status || existing?.status || 'ACTIVE') as PpWorkCenter['status'],
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          ppWorkCenters: existing ? list.map((w) => (w.id === existing.id ? next : w)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP (Work Center)',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: code,
            oldValue: existing ? `${existing.status} · ${existing.capacityPerShift}/shift` : 'None',
            newValue: `${next.status} · ${next.capacityPerShift} ${next.capacityUom}/shift`,
          }),
        },
        message: `Work center ${code} saved.`,
        result: next,
      };
    }

    // 2. Master Recipe (C201 / C202)
    case 'upsertPpMasterRecipe': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const recipeCode = String(payload.recipeCode || '').trim().toUpperCase();
      const productCode = String(payload.productCode || '').trim().toUpperCase();
      const productName = String(payload.productName || '').trim();
      if (!recipeCode || !productCode || !productName) {
        throw new BadRequestError('Recipe code, product code, and product name are required.');
      }
      const list = db.ppMasterRecipes ?? [];
      const existing = list.find(
        (r) => r.organisation_id === orgId && r.recipeCode === recipeCode && r.version === String(payload.version || '1.0')
      );
      const phases =
        Array.isArray(payload.phases) && payload.phases.length > 0
          ? payload.phases
          : DEFAULT_PHARMA_PHASES.map((p) => ({ ...p }));
      const next: PpMasterRecipe = {
        id: existing?.id ?? makeId('pprc'),
        organisation_id: orgId,
        recipeCode,
        productCode,
        productName,
        version: String(payload.version || existing?.version || '1.0'),
        stdBatchSize: Math.max(1, Number(payload.stdBatchSize ?? existing?.stdBatchSize ?? 10000)),
        uom: String(payload.uom || existing?.uom || 'Tabs'),
        effectiveFrom: String(payload.effectiveFrom || existing?.effectiveFrom || today),
        effectiveTo: payload.effectiveTo || existing?.effectiveTo,
        status: existing?.status === 'APPROVED' ? 'APPROVED' : 'DRAFT',
        phases,
        approvedBy: existing?.approvedBy,
        approvedAt: existing?.approvedAt,
        createdAt: existing?.createdAt ?? nowIso,
      };
      return {
        db: {
          ...db,
          ppMasterRecipes: existing ? list.map((r) => (r.id === existing.id ? next : r)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (Master Recipe)',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `${recipeCode} v${next.version}`,
            oldValue: existing ? `${existing.phases.length} phases` : 'None',
            newValue: `${productName} · ${next.phases.length} phases`,
          }),
        },
        message: `Master Recipe ${recipeCode} v${next.version} saved with ${next.phases.length} phases.`,
        result: next,
      };
    }

    case 'approvePpMasterRecipe': {
      requirePpPriv(user, 'pp', 'approve', ForbiddenError);
      const list = db.ppMasterRecipes ?? [];
      const recipe = list.find((r) => r.id === payload.recipeId && r.organisation_id === orgId);
      if (!recipe) throw new BadRequestError('Master Recipe not found.');
      const next: PpMasterRecipe = {
        ...recipe,
        status: 'APPROVED',
        approvedBy: user.name,
        approvedAt: nowIso,
      };
      return {
        db: {
          ...db,
          ppMasterRecipes: list.map((r) => (r.id === recipe.id ? next : r)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (Master Recipe)',
            action: 'APPROVE',
            recordRef: `${recipe.recipeCode} v${recipe.version}`,
            oldValue: recipe.status,
            newValue: `APPROVED by ${user.name}`,
          }),
        },
        message: `Master Recipe ${recipe.recipeCode} v${recipe.version} approved.`,
        result: next,
      };
    }

    // 3. Production Version (C223 — links BOM + Master Recipe)
    case 'upsertPpProductionVersion': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const versionCode = String(payload.versionCode || '0001').trim().toUpperCase();
      const bom = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      const recipe = (db.ppMasterRecipes ?? []).find((r) => r.id === payload.recipeId && r.organisation_id === orgId);
      if (!bom) throw new BadRequestError('Linked BOM not found.');
      if (!recipe) throw new BadRequestError('Linked Master Recipe not found.');
      if (recipe.status !== 'APPROVED') {
        throw new BadRequestError(`Master Recipe ${recipe.recipeCode} must be APPROVED before activating Production Version.`);
      }
      const list = db.ppProductionVersions ?? [];
      const existing = list.find(
        (v) => v.organisation_id === orgId && v.productCode === bom.productCode && v.versionCode === versionCode
      );
      const next: PpProductionVersion = {
        id: existing?.id ?? makeId('pppv'),
        organisation_id: orgId,
        versionCode,
        productCode: bom.productCode,
        productName: bom.productName,
        bomId: bom.id,
        bomCode: bom.bomCode,
        bomAlternative: String(payload.bomAlternative || '01'),
        recipeId: recipe.id,
        recipeCode: recipe.recipeCode,
        minLotSize: Math.max(1, Number(payload.minLotSize ?? 1)),
        maxLotSize: Math.max(1, Number(payload.maxLotSize ?? 1000000)),
        validFrom: String(payload.validFrom || today),
        validTo: payload.validTo || undefined,
        status: (payload.status || 'ACTIVE') as PpProductionVersion['status'],
        createdAt: existing?.createdAt ?? nowIso,
      };
      return {
        db: {
          ...db,
          ppProductionVersions: existing ? list.map((v) => (v.id === existing.id ? next : v)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (Production Version)',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `${bom.productCode}/${versionCode}`,
            oldValue: existing ? `${existing.bomCode}+${existing.recipeCode}` : 'None',
            newValue: `BOM ${bom.bomCode} + Recipe ${recipe.recipeCode} (${next.status})`,
          }),
        },
        message: `Production Version ${versionCode} (${bom.bomCode} + ${recipe.recipeCode}) saved.`,
        result: next,
      };
    }

    // 4. Planned Order & MRP Engine (MD11 / MD01)
    case 'createPpPlannedOrder': {
      requirePpPriv(user, 'pp', 'add', ForbiddenError);
      const bom = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      if (!bom) throw new BadRequestError('BOM not found for planned order.');
      const plannedOrders = db.ppPlannedOrders ?? [];
      const plannedOrderNo = `PLO-${year}-${String(plannedOrders.filter((p) => p.organisation_id === orgId).length + 1).padStart(4, '0')}`;
      const next: PpPlannedOrder = {
        id: makeId('plo'),
        organisation_id: orgId,
        plannedOrderNo,
        productCode: bom.productCode,
        productName: bom.productName,
        materialType: (payload.materialType || 'FERT') as PpPlannedOrder['materialType'],
        bomId: bom.id,
        productionVersionCode: payload.productionVersionCode || undefined,
        sourceType: (payload.sourceType || 'MANUAL') as PpPlannedOrder['sourceType'],
        sourceRef: payload.sourceRef || undefined,
        plannedQty: Math.max(1, Number(payload.plannedQty || bom.batchSize)),
        uom: bom.uom,
        requiredDate: String(payload.requiredDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)),
        status: 'OPEN',
        createdBy: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          ppPlannedOrders: [next, ...plannedOrders],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP (MRP)',
            action: 'CREATE',
            recordRef: plannedOrderNo,
            oldValue: 'None',
            newValue: `${next.productName} · ${next.plannedQty} ${next.uom} (${next.sourceType})`,
          }),
        },
        message: `Planned Order ${plannedOrderNo} created.`,
        result: next,
      };
    }

    case 'runPpMrpEngine': {
      requirePpPriv(user, 'pp', 'add', ForbiddenError);
      const bom = db.boms.find((b) => b.id === payload.bomId && b.organisation_id === orgId);
      if (!bom) throw new BadRequestError('BOM not found for MRP run.');
      const batches = Math.max(1, Number(payload.targetBatches || 1));
      const plannedQty = bom.batchSize * batches;
      const createPrs = payload.generatePrs !== false;
      const requiredDate = String(payload.requiredDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

      const shortagePrs: PurchaseRequisition[] = [];
      const shortageRefs: string[] = [];
      for (const comp of bom.components) {
        const req = comp.qtyPerBatch * batches;
        const avail = db.stockBatches
          .filter(
            (s) =>
              s.organisation_id === orgId &&
              s.materialCode === comp.materialCode &&
              s.qcStatus === 'UNRESTRICTED_USE' &&
              !isBatchExpired(s)
          )
          .reduce((sum, s) => sum + s.qty, 0);
        if (avail < req && createPrs) {
          const prNumber = `PR-${year}-${Math.floor(500 + Math.random() * 480)}`;
          shortageRefs.push(prNumber);
          shortagePrs.push({
            id: makeId('pr'),
            organisation_id: orgId,
            prNumber,
            materialCode: comp.materialCode,
            materialName: comp.materialName,
            qty: Math.ceil(req - avail),
            uom: comp.uom,
            estimatedUnitCost: 450,
            requiredDate,
            department: 'Production Planning (PP-MRP)',
            sourceTrigger: 'PP_MRP_AUTO',
            status: 'DRAFT',
            createdAt: nowIso,
          });
        }
      }

      const plannedOrders = db.ppPlannedOrders ?? [];
      const plannedOrderNo = `PLO-${year}-${String(plannedOrders.filter((p) => p.organisation_id === orgId).length + 1).padStart(4, '0')}`;
      const pv = (db.ppProductionVersions ?? []).find(
        (v) => v.organisation_id === orgId && v.bomId === bom.id && v.status === 'ACTIVE'
      );
      const plo: PpPlannedOrder = {
        id: makeId('plo'),
        organisation_id: orgId,
        plannedOrderNo,
        productCode: bom.productCode,
        productName: bom.productName,
        materialType: 'FERT',
        bomId: bom.id,
        productionVersionCode: pv?.versionCode,
        sourceType: payload.sourceType === 'PIR_FORECAST' ? 'PIR_FORECAST' : 'MRP_SHORTAGE',
        sourceRef: payload.sourceRef || `MRP-${bom.bomCode}x${batches}`,
        plannedQty,
        uom: bom.uom,
        requiredDate,
        status: 'OPEN',
        shortagePrRefs: shortageRefs,
        createdBy: user.name,
        createdAt: nowIso,
      };

      return {
        db: {
          ...db,
          ppPlannedOrders: [plo, ...plannedOrders],
          purchaseRequisitions: [...shortagePrs, ...db.purchaseRequisitions],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP -> MM (MRP)',
            action: 'AUTOMATION',
            recordRef: plannedOrderNo,
            oldValue: `${batches} batch(es) MRP`,
            newValue: `Planned Order ${plannedOrderNo} created · ${shortageRefs.length} shortage PR(s)`,
          }),
        },
        message: `MRP created Planned Order ${plannedOrderNo} (${shortageRefs.length} shortage PR(s)).`,
        result: { plannedOrder: plo, shortagePrRefs: shortageRefs },
      };
    }

    // 5. Convert Planned Order -> Process Order in CRTD (COR7)
    case 'convertPlannedOrderToProcessOrder': {
      requirePpPriv(user, 'pp', 'add', ForbiddenError);
      const plannedOrders = db.ppPlannedOrders ?? [];
      const plo = plannedOrders.find((p) => p.id === payload.plannedOrderId && p.organisation_id === orgId);
      if (!plo) throw new BadRequestError('Planned Order not found.');
      if (plo.status === 'CONVERTED') {
        throw new BadRequestError(`Planned Order ${plo.plannedOrderNo} is already converted to ${plo.convertedOrderNo}.`);
      }
      const bom = db.boms.find((b) => b.id === plo.bomId && b.organisation_id === orgId);
      if (!bom) throw new BadRequestError('Linked BOM not found.');
      const eqp =
        db.equipment.find((e) => e.id === payload.equipmentId && e.organisation_id === orgId) ||
        db.equipment.find(
          (e) => e.organisation_id === orgId && e.operationalStatus !== 'BREAKDOWN' && e.calibrationStatus !== 'OVERDUE'
        ) ||
        db.equipment[0];
      if (!eqp) throw new BadRequestError('No equipment available to assign Process Order.');

      const pv = (db.ppProductionVersions ?? []).find(
        (v) =>
          v.organisation_id === orgId &&
          v.bomId === bom.id &&
          v.status === 'ACTIVE' &&
          (!plo.productionVersionCode || v.versionCode === plo.productionVersionCode)
      );
      const orderNumber = `PRO-${year}-${String(db.productionOrders.filter((o) => o.organisation_id === orgId).length + 101).padStart(3, '0')}`;
      const bmrNumber = `BMR-${year}-${String(db.bmrs.filter((b) => b.organisation_id === orgId).length + 101).padStart(3, '0')}`;
      const batchNumber = String(payload.batchNumber || `FG-B-${year}-${Math.floor(100 + Math.random() * 890)}`);
      const method: PpPotencyCalcMethod = (payload.potencyMethod || 'STANDARD_BOTH') as PpPotencyCalcMethod;
      const scale = plo.plannedQty / Math.max(1, bom.batchSize);

      const newOrder: ProductionOrder = {
        id: makeId('pro'),
        organisation_id: orgId,
        orderNumber,
        productCode: bom.productCode,
        productName: bom.productName,
        bomCode: bom.bomCode,
        mfrCode: bom.mfrCode,
        plannedQty: plo.plannedQty,
        uom: bom.uom,
        batchNumber,
        equipmentId: eqp.id,
        equipmentName: eqp.name,
        sourceTrigger: 'MANUAL',
        status: 'PLANNED',
        yieldPct: 0,
        scheduledDate: plo.requiredDate,
        lifecycleStatus: 'CRTD',
        productionVersionCode: pv?.versionCode,
        recipeCode: pv?.recipeCode || payload.recipeCode,
        workCenterCode: String(payload.workCenterCode || 'WC-GRAN-01'),
        plannedOrderNo: plo.plannedOrderNo,
        ingredientDispensing: bom.components.map((c) => {
          const stdQty = Number((c.qtyPerBatch * scale).toFixed(4));
          const pot = c.isApi ? c.defaultPotencyPct ?? 99 : 100;
          const lod = c.isApi ? c.defaultLodPct ?? 0.5 : 0;
          return {
            materialCode: c.materialCode,
            materialName: c.materialName,
            materialType: c.materialType,
            isApi: Boolean(c.isApi),
            standardQty: stdQty,
            uom: c.uom,
            potencyPct: pot,
            lodPct: lod,
            actualDispensedQty: c.isApi ? calculateConfigurablePotencyQty(stdQty, pot, lod, method) : stdQty,
          };
        }),
      };

      const bmr: BmrRecord = {
        id: makeId('bmr'),
        organisation_id: orgId,
        bmrNumber,
        productionOrderNo: orderNumber,
        productName: bom.productName,
        batchNumber,
        equipmentId: eqp.id,
        lineCleared: false,
        lineClearanceBy: '',
        theoreticalYield: plo.plannedQty,
        actualYield: 0,
        yieldPct: 0,
        status: 'IN_PROGRESS',
      };

      return {
        db: {
          ...db,
          ppPlannedOrders: plannedOrders.map((p) =>
            p.id === plo.id ? { ...p, status: 'CONVERTED', convertedOrderNo: orderNumber } : p
          ),
          productionOrders: [newOrder, ...db.productionOrders],
          bmrs: [bmr, ...db.bmrs],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (COR7)',
            action: 'CREATE',
            recordRef: orderNumber,
            oldValue: `Planned Order ${plo.plannedOrderNo}`,
            newValue: `Converted to Process Order ${orderNumber} (CRTD) · BMR ${bmrNumber}`,
          }),
        },
        message: `Planned Order ${plo.plannedOrderNo} converted to Process Order ${orderNumber} (CRTD).`,
        result: { order: newOrder, bmr },
      };
    }

    // 6. Enforced Process Order Lifecycle Transitions (CRTD -> PREL -> REL -> PCNF -> CNF -> DLV -> TECO -> CLSD)
    case 'advanceProcessOrderStatus': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const order = db.productionOrders.find((o) => o.id === payload.orderId && o.organisation_id === orgId);
      if (!order) throw new BadRequestError('Process Order not found.');
      const targetStatus = String(payload.targetStatus || '').toUpperCase() as PpProcessOrderLifecycleStatus;
      const currentStatus: PpProcessOrderLifecycleStatus =
        order.lifecycleStatus || (order.status === 'COMPLETED_FG_HOLD' || order.status === 'QC_RELEASED' ? 'DLV' : 'REL');
      const check = validatePpLifecycleTransition(currentStatus, targetStatus);
      if (!check.allowed) throw new BadRequestError(check.reason || 'Lifecycle transition blocked.');

      // Strict release interlock checks when moving to REL
      if (targetStatus === 'REL') {
        if (order.qualityHoldActive) {
          throw new BadRequestError(`Release blocked: Quality Hold active on ${order.orderNumber} (${order.qualityHoldReason || 'IPQC Hold'}).`);
        }
        const eqp = db.equipment.find((e) => e.id === order.equipmentId && e.organisation_id === orgId);
        if (eqp && (eqp.operationalStatus === 'BREAKDOWN' || eqp.calibrationStatus === 'OVERDUE')) {
          throw new BadRequestError(`Release blocked: Equipment ${eqp.equipmentCode} is unavailable (${eqp.operationalStatus} / Cal: ${eqp.calibrationStatus}).`);
        }
        const wc = order.workCenterCode
          ? (db.ppWorkCenters ?? []).find((w) => w.organisation_id === orgId && w.code === order.workCenterCode)
          : null;
        if (wc && wc.status !== 'ACTIVE') {
          throw new BadRequestError(`Release blocked: Work Center ${wc.code} status is ${wc.status}.`);
        }
        if (order.recipeCode) {
          const rec = (db.ppMasterRecipes ?? []).find(
            (r) => r.organisation_id === orgId && r.recipeCode === order.recipeCode
          );
          if (rec && rec.status !== 'APPROVED') {
            throw new BadRequestError(`Release blocked: Master Recipe ${rec.recipeCode} is ${rec.status} (must be APPROVED).`);
          }
        }
        const bom = db.boms.find((b) => b.organisation_id === orgId && b.bomCode === order.bomCode);
        if (bom && bom.status === 'SUPERSEDED') {
          throw new BadRequestError(`Release blocked: BOM ${bom.bomCode} is SUPERSEDED.`);
        }
        if (bom && !payload.skipAvailabilityCheck) {
          const scale = order.plannedQty / Math.max(1, bom.batchSize);
          for (const c of bom.components) {
            const need = c.qtyPerBatch * scale;
            const validQty = db.stockBatches
              .filter(
                (s) =>
                  s.organisation_id === orgId &&
                  s.materialCode === c.materialCode &&
                  s.qcStatus === 'UNRESTRICTED_USE' &&
                  !isBatchExpired(s)
              )
              .reduce((sum, s) => sum + s.qty, 0);
            if (validQty < need) {
              throw new BadRequestError(
                `Release blocked (material availability): ${c.materialCode} requires ${need.toFixed(2)} ${c.uom}, valid non-expired unrestricted stock is ${validQty.toFixed(2)} ${c.uom}.`
              );
            }
          }
        }
      }

      if (targetStatus === 'CLSD') {
        const costing = (db.ppOrderCostings ?? []).find(
          (c) => c.organisation_id === orgId && c.productionOrderNo === order.orderNumber
        );
        if (!costing || (costing.status !== 'SETTLED' && costing.status !== 'CLOSED')) {
          throw new BadRequestError(`Cannot close (CLSD) ${order.orderNumber}: Production costing & FI/CO settlement must be completed first.`);
        }
      }

      const legacyStatus: ProductionOrder['status'] =
        targetStatus === 'CRTD' || targetStatus === 'PREL'
          ? 'PLANNED'
          : targetStatus === 'REL' || targetStatus === 'PCNF' || targetStatus === 'CNF'
            ? 'IN_PRODUCTION'
            : order.status === 'QC_RELEASED'
              ? 'QC_RELEASED'
              : 'COMPLETED_FG_HOLD';

      const updated: ProductionOrder = {
        ...order,
        lifecycleStatus: targetStatus,
        status: legacyStatus,
        tecoAt: targetStatus === 'TECO' ? nowIso : order.tecoAt,
        closedAt: targetStatus === 'CLSD' ? nowIso : order.closedAt,
      };

      const updatedCostings =
        targetStatus === 'CLSD'
          ? (db.ppOrderCostings ?? []).map((c) =>
              c.organisation_id === orgId && c.productionOrderNo === order.orderNumber
                ? { ...c, status: 'CLOSED' as const }
                : c
            )
          : db.ppOrderCostings;

      return {
        db: {
          ...db,
          productionOrders: db.productionOrders.map((o) => (o.id === order.id ? updated : o)),
          ppOrderCostings: updatedCostings,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (Lifecycle)',
            action: 'UPDATE',
            recordRef: order.orderNumber,
            oldValue: currentStatus,
            newValue: targetStatus,
          }),
        },
        message: `Process Order ${order.orderNumber} transitioned ${currentStatus} → ${targetStatus}.`,
        result: updated,
      };
    }

    // 7. Production MRN Creation & Issue (Movement Types 311 / 261 / 262)
    case 'createPpMrn': {
      requirePpPriv(user, 'pp', 'add', ForbiddenError);
      const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === payload.productionOrderNo);
      if (!order) throw new BadRequestError('Process Order not found.');
      const lc = order.lifecycleStatus || 'REL';
      if (lc === 'CRTD' || lc === 'PREL') {
        throw new BadRequestError(`MRN blocked: Process Order ${order.orderNumber} is ${lc} (must be Released before MRN).`);
      }
      const method: PpPotencyCalcMethod = (payload.potencyMethod || 'STANDARD_BOTH') as PpPotencyCalcMethod;
      const movementType = (['311', '261', '262'].includes(String(payload.movementType))
        ? String(payload.movementType)
        : '261') as '311' | '261' | '262';
      const mrns = db.ppMrns ?? [];
      const mrnNumber = `MRN-${year}-${String(mrns.filter((m) => m.organisation_id === orgId).length + 1).padStart(4, '0')}`;

      const rawItems: Array<Partial<PpMrnItem>> = Array.isArray(payload.items) && payload.items.length > 0
        ? payload.items
        : (order.ingredientDispensing ?? []).map((l) => ({
            materialCode: l.materialCode,
            materialName: l.materialName,
            batchNumber: l.batchNumber || '',
            isApi: l.isApi,
            standardQty: l.standardQty,
            potencyPct: l.potencyPct,
            lodPct: l.lodPct,
            uom: l.uom,
          }));

      const items: PpMrnItem[] = rawItems.map((it) => {
        const stdQty = Math.max(0, Number(it.standardQty || 0));
        const isApi = Boolean(it.isApi);
        const pot = isApi ? Number(it.potencyPct ?? 99) : 100;
        const lod = isApi ? Number(it.lodPct ?? 0) : 0;
        const adjQty = isApi ? calculateConfigurablePotencyQty(stdQty, pot, lod, method) : stdQty;
        const batch = db.stockBatches.find(
          (s) =>
            s.organisation_id === orgId &&
            s.materialCode === it.materialCode &&
            (it.batchNumber ? s.batchNumber === it.batchNumber : s.qcStatus === 'UNRESTRICTED_USE' && !isBatchExpired(s))
        );
        return {
          materialCode: String(it.materialCode || ''),
          materialName: String(it.materialName || it.materialCode || ''),
          batchNumber: String(it.batchNumber || batch?.batchNumber || ''),
          isApi,
          standardQty: stdQty,
          potencyPct: pot,
          lodPct: lod,
          adjustedQty: adjQty,
          issuedQty: 0,
          uom: String(it.uom || batch?.uom || 'Kg'),
          unitCost: Number(it.unitCost ?? batch?.unitCost ?? 0),
        };
      });

      const mrn: PpMrnRecord = {
        id: makeId('mrn'),
        organisation_id: orgId,
        mrnNumber,
        productionOrderNo: order.orderNumber,
        batchNumber: order.batchNumber,
        movementType,
        potencyMethod: method,
        items,
        status: 'DRAFT',
        requestedBy: user.name,
        idempotencyKey: payload.idempotencyKey ? String(payload.idempotencyKey) : undefined,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          ppMrns: [mrn, ...mrns],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (MRN)',
            action: 'CREATE',
            recordRef: mrnNumber,
            oldValue: 'None',
            newValue: `Mvt ${movementType} · ${order.orderNumber} · ${items.length} item(s) · ${method}`,
          }),
        },
        message: `MRN ${mrnNumber} created (${movementType}) for ${order.orderNumber}.`,
        result: mrn,
      };
    }

    case 'issuePpMrn': {
      requirePpPriv(user, 'wm', 'edit', ForbiddenError);
      const mrns = db.ppMrns ?? [];
      const mrn = mrns.find((m) => m.id === payload.mrnId && m.organisation_id === orgId);
      if (!mrn) throw new BadRequestError('MRN not found.');
      if (mrn.status === 'ISSUED') {
        throw new BadRequestError(`Duplicate issue blocked: MRN ${mrn.mrnNumber} is already ISSUED (${mrn.matDocNumber}).`);
      }
      if (payload.idempotencyKey && mrns.some((m) => m.organisation_id === orgId && m.idempotencyKey === payload.idempotencyKey && m.status === 'ISSUED')) {
        throw new BadRequestError('Duplicate MRN issue blocked by idempotency key.');
      }

      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      let nextStock = [...db.stockBatches];
      const newMatDocs: MaterialDocumentEntry[] = [];
      const newGl: GlJournalEntry[] = [];
      const updatedItems: PpMrnItem[] = [];
      const gbb = resolveObycAccount(db, orgId, 'GBB', '201');
      const bsx = resolveObycAccount(db, orgId, 'BSX', '101');

      for (const item of mrn.items) {
        const idx = nextStock.findIndex(
          (s) => s.organisation_id === orgId && s.materialCode === item.materialCode && s.batchNumber === item.batchNumber
        );
        if (idx === -1) {
          throw new BadRequestError(`Stock batch ${item.materialCode}/${item.batchNumber} not found in Warehouse.`);
        }
        const batch = nextStock[idx];
        if (isBatchExpired(batch)) {
          throw new BadRequestError(`Blocked: batch ${batch.batchNumber} (${batch.materialCode}) expired on ${batch.expiryDate}.`);
        }
        if (batch.qcStatus !== 'UNRESTRICTED_USE' && mrn.movementType !== '262') {
          throw new BadRequestError(`Blocked: batch ${batch.batchNumber} status is ${batch.qcStatus} (must be UNRESTRICTED_USE).`);
        }
        const qty = item.adjustedQty;
        if (mrn.movementType === '261') {
          if (batch.qty < qty) {
            throw new BadRequestError(`Over-issue blocked: ${batch.materialCode}/${batch.batchNumber} has ${batch.qty}, requested ${qty}.`);
          }
          nextStock[idx] = { ...batch, qty: Number((batch.qty - qty).toFixed(4)) };
        } else if (mrn.movementType === '262') {
          nextStock[idx] = { ...batch, qty: Number((batch.qty + qty).toFixed(4)) };
        }
        const unitCostVal = batch.unitCost || item.unitCost || 0;
        const val = Number((qty * unitCostVal).toFixed(2));
        newMatDocs.push({
          id: makeId('md'),
          organisation_id: orgId,
          matDocNumber,
          matDocYear,
          itemNo: newMatDocs.length + 1,
          movementType: mrn.movementType,
          postingDate: today,
          poNumber: mrn.productionOrderNo,
          materialCode: item.materialCode,
          materialName: item.materialName,
          batchNumber: item.batchNumber,
          stockCategory: 'UNRESTRICTED',
          qtySigned: mrn.movementType === '261' ? -qty : qty,
          uom: item.uom,
          unitCost: unitCostVal,
          amountLocal: val,
          reasonText: `PP MRN ${mrn.mrnNumber} Mvt ${mrn.movementType}`,
          actorUserId: user.id,
          actorName: user.name,
          createdAt: nowIso,
        });
        if (val > 0 && mrn.movementType === '261') {
          const je = `JE-PP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
          newGl.push(
            {
              id: makeId('gl'),
              organisation_id: orgId,
              entryNumber: je,
              postingDate: today,
              accountCode: gbb.accountCode,
              accountName: gbb.accountName,
              costCenterCode: 'CC-PROD',
              debit: val,
              credit: 0,
              narration: `Mvt 261 GI to Order ${mrn.productionOrderNo} (${item.materialCode})`,
              sourceModule: 'PP',
            },
            {
              id: makeId('gl'),
              organisation_id: orgId,
              entryNumber: je,
              postingDate: today,
              accountCode: bsx.accountCode,
              accountName: bsx.accountName,
              costCenterCode: 'CC-PROD',
              debit: 0,
              credit: val,
              narration: `Mvt 261 Inventory Reduction ${item.materialCode}/${item.batchNumber}`,
              sourceModule: 'PP',
            }
          );
        }
        updatedItems.push({ ...item, issuedQty: qty, unitCost: batch.unitCost || item.unitCost });
      }

      const issuedMrn: PpMrnRecord = {
        ...mrn,
        items: updatedItems,
        status: 'ISSUED',
        matDocNumber,
        issuedBy: user.name,
        issuedAt: nowIso,
        idempotencyKey: payload.idempotencyKey || mrn.idempotencyKey,
      };

      const links = appendP2pLink(db.p2pDocumentLinks, orgId, {
        chainRootDoc: mrn.productionOrderNo,
        stage: 'MATDOC',
        docNumber: matDocNumber,
        parentStage: 'GRN',
        parentDocNumber: mrn.mrnNumber,
        status: 'ISSUED',
        qty: updatedItems.reduce((s, i) => s + i.issuedQty, 0),
        amount: newMatDocs.reduce((s, m) => s + m.amountLocal, 0),
        actorName: user.name,
      });

      return {
        db: {
          ...db,
          stockBatches: nextStock,
          ppMrns: mrns.map((m) => (m.id === mrn.id ? issuedMrn : m)),
          materialDocuments: [...newMatDocs, ...(db.materialDocuments ?? [])],
          glEntries: [...newGl, ...db.glEntries],
          p2pDocumentLinks: links,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP -> WM (MRN Issue)',
            action: 'AUTOMATION',
            recordRef: mrn.mrnNumber,
            oldValue: 'DRAFT',
            newValue: `ISSUED · Mvt ${mrn.movementType} · ${matDocNumber}`,
          }),
        },
        message: `MRN ${mrn.mrnNumber} issued (${mrn.movementType}) · MATDOC ${matDocNumber}.`,
        result: issuedMrn,
      };
    }

    // 8. Sequential Shop-Floor Phase Confirmation (COR6N / CORK)
    case 'confirmPpPhase': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === payload.productionOrderNo);
      if (!order) throw new BadRequestError('Process Order not found.');
      if (order.qualityHoldActive) {
        throw new BadRequestError(`Phase confirmation blocked: Quality Hold active on ${order.orderNumber} (${order.qualityHoldReason || 'IPQC OOS'}).`);
      }
      const lc = order.lifecycleStatus || 'REL';
      if (lc === 'CRTD' || lc === 'PREL' || lc === 'CLSD') {
        throw new BadRequestError(`Cannot confirm phase while Process Order is in ${lc} status.`);
      }

      const recipe = order.recipeCode
        ? (db.ppMasterRecipes ?? []).find((r) => r.organisation_id === orgId && r.recipeCode === order.recipeCode)
        : null;
      const phases = recipe?.phases?.length ? recipe.phases : DEFAULT_PHARMA_PHASES;
      const phaseNo = String(payload.phaseNo || '').trim().padStart(4, '0');
      const phaseIdx = phases.findIndex((p) => p.phaseNo === phaseNo);
      if (phaseIdx === -1) throw new BadRequestError(`Phase ${phaseNo} not found in recipe phases.`);

      const existingConfs = db.ppPhaseConfirmations ?? [];
      const orderConfs = existingConfs.filter((c) => c.organisation_id === orgId && c.productionOrderNo === order.orderNumber);
      const exceptionOverride = Boolean(payload.exceptionOverride);
      const exceptionReason = String(payload.exceptionReason || '').trim();

      if (phaseIdx > 0) {
        const prevPhase = phases[phaseIdx - 1];
        const prevDone = orderConfs.some((c) => c.phaseNo === prevPhase.phaseNo);
        if (!prevDone) {
          if (!exceptionOverride || !exceptionReason) {
            throw new BadRequestError(
              `Sequential interlock: Phase ${phaseNo} cannot be confirmed until Phase ${prevPhase.phaseNo} (${prevPhase.phaseName}) is completed.`
            );
          }
        }
      }

      const confirmationNo = `CNF-${year}-${String(existingConfs.length + 1).padStart(5, '0')}`;
      const phase = phases[phaseIdx];
      const conf: PpPhaseConfirmation = {
        id: makeId('pconf'),
        organisation_id: orgId,
        confirmationNo,
        productionOrderNo: order.orderNumber,
        batchNumber: order.batchNumber,
        phaseNo,
        phaseName: phase.phaseName,
        workCenterCode: String(payload.workCenterCode || phase.workCenterCode),
        yieldQty: Math.max(0, Number(payload.yieldQty ?? order.plannedQty)),
        scrapQty: Math.max(0, Number(payload.scrapQty ?? 0)),
        machineMin: Math.max(0, Number(payload.machineMin ?? phase.stdDurationMin)),
        laborMin: Math.max(0, Number(payload.laborMin ?? phase.stdLaborMin)),
        utilityKwh: Math.max(0, Number(payload.utilityKwh ?? 18)),
        observedParams: String(payload.observedParams || 'Within specification').trim(),
        exceptionOverride,
        exceptionReason: exceptionOverride ? exceptionReason : undefined,
        confirmedBy: user.name,
        confirmedAt: nowIso,
        esignRef: payload.esignRef || undefined,
      };

      const doneSet = new Set([...orderConfs.map((c) => c.phaseNo), phaseNo]);
      const allDone = phases.every((p) => doneSet.has(p.phaseNo));
      const nextLifecycle: PpProcessOrderLifecycleStatus = allDone ? 'CNF' : 'PCNF';

      return {
        db: {
          ...db,
          ppPhaseConfirmations: [conf, ...existingConfs],
          productionOrders: db.productionOrders.map((o) =>
            o.id === order.id ? { ...o, lifecycleStatus: nextLifecycle, status: 'IN_PRODUCTION' } : o
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-PI (Phase Confirm)',
            action: exceptionOverride ? 'UPDATE' : 'CREATE',
            recordRef: `${order.orderNumber}/${phaseNo}`,
            oldValue: lc,
            newValue: `${nextLifecycle} · ${confirmationNo}${exceptionOverride ? ` · EXCEPTION: ${exceptionReason}` : ''}`,
          }),
        },
        message: `Phase ${phaseNo} (${phase.phaseName}) confirmed (${confirmationNo}). Order status: ${nextLifecycle}.`,
        result: conf,
      };
    }

    // 9. IPQC Check with Auto Quality Hold & Deviation on Critical Failure
    case 'recordPpIpqcCheck': {
      requirePpPriv(user, 'qm', 'add', ForbiddenError);
      const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === payload.productionOrderNo);
      if (!order) throw new BadRequestError('Process Order not found.');
      const specMin = Number(payload.specMin ?? 0);
      const specMax = Number(payload.specMax ?? 100);
      const observedValue = Number(payload.observedValue);
      if (!Number.isFinite(observedValue)) throw new BadRequestError('Numeric observedValue is required.');
      const isCritical = Boolean(payload.isCritical);
      const passed = observedValue >= specMin && observedValue <= specMax;
      const result: PpIpqcCheckRecord['result'] = passed ? 'PASS' : isCritical ? 'OOS_HOLD' : 'FAIL';
      const triggeredHold = !passed && isCritical;

      const checks = db.ppIpqcChecks ?? [];
      const checkNo = `IPQC-${year}-${String(checks.length + 1).padStart(4, '0')}`;
      let deviationNo: string | undefined;
      let nextDeviations = db.ppDeviations ?? [];

      if (triggeredHold) {
        deviationNo = `DEV-PP-${year}-${String(nextDeviations.length + 1).padStart(4, '0')}`;
        const dev: PpDeviationRecord = {
          id: makeId('ppdev'),
          organisation_id: orgId,
          deviationNo,
          productionOrderNo: order.orderNumber,
          batchNumber: order.batchNumber,
          phaseNo: String(payload.phaseNo || '0050'),
          severity: 'CRITICAL',
          title: `Critical IPQC OOS: ${payload.parameterName}`,
          description: `Observed ${observedValue} ${payload.uom || ''} outside [${specMin}, ${specMax}] during ${checkNo}. Auto quality hold placed.`,
          status: 'OPEN',
          reportedBy: user.name,
          createdAt: nowIso,
        };
        nextDeviations = [dev, ...nextDeviations];
      }

      const check: PpIpqcCheckRecord = {
        id: makeId('ipqc'),
        organisation_id: orgId,
        checkNo,
        productionOrderNo: order.orderNumber,
        batchNumber: order.batchNumber,
        phaseNo: String(payload.phaseNo || '0050').padStart(4, '0'),
        parameterName: String(payload.parameterName || 'In-Process Check'),
        specMin,
        specMax,
        observedValue,
        uom: String(payload.uom || ''),
        isCritical,
        result,
        triggeredHold,
        deviationNo,
        inspectedBy: user.name,
        inspectedAt: nowIso,
      };

      return {
        db: {
          ...db,
          ppIpqcChecks: [check, ...checks],
          ppDeviations: nextDeviations,
          productionOrders: triggeredHold
            ? db.productionOrders.map((o) =>
                o.id === order.id
                  ? {
                      ...o,
                      qualityHoldActive: true,
                      qualityHoldReason: `Critical IPQC OOS on ${check.parameterName} (${observedValue} vs ${specMin}-${specMax})`,
                    }
                  : o
              )
            : db.productionOrders,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-QM (IPQC)',
            action: triggeredHold ? 'REJECT' : 'CREATE',
            recordRef: checkNo,
            oldValue: order.orderNumber,
            newValue: `${result}${triggeredHold ? ` · HOLD ACTIVE · Deviation ${deviationNo}` : ''}`,
          }),
        },
        message: triggeredHold
          ? `CRITICAL IPQC FAILURE (${checkNo}): Quality Hold placed on ${order.orderNumber} & Deviation ${deviationNo} opened.`
          : `IPQC Check ${checkNo} recorded: ${result}.`,
        result: check,
      };
    }

    // 10. FG Goods Receipt (Mvt 101) & Digital FG Handover to Warehouse
    case 'postFgGoodsReceiptAndHandover': {
      requirePpPriv(user, 'pp', 'edit', ForbiddenError);
      const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === payload.productionOrderNo);
      if (!order) throw new BadRequestError('Process Order not found.');
      if (order.qualityHoldActive) {
        throw new BadRequestError(`FG Handover blocked: Active Quality Hold on ${order.orderNumber}.`);
      }
      const openCriticalDev = (db.ppDeviations ?? []).some(
        (d) =>
          d.organisation_id === orgId &&
          d.productionOrderNo === order.orderNumber &&
          d.severity === 'CRITICAL' &&
          d.status !== 'CLOSED'
      );
      if (openCriticalDev) {
        throw new BadRequestError(`FG Handover blocked: Close CRITICAL deviation(s) with QA approval first.`);
      }

      const qty = Math.max(1, Number(payload.actualQty || order.plannedQty));
      const yieldPct = Number(((qty / Math.max(1, order.plannedQty)) * 100).toFixed(2));
      const expDate = String(payload.expDate || new Date(Date.now() + 730 * 86400000).toISOString().slice(0, 10));
      const packSize = String(payload.packSize || '10 x 10 Blister');
      const destinationBin = String(payload.destinationBin || 'BIN-FG-HOLD');
      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const handovers = db.ppFgHandovers ?? [];
      const handoverNo = `FGH-${year}-${String(handovers.length + 1).padStart(4, '0')}`;
      const existingBpr = db.bprs.find((b) => b.organisation_id === orgId && b.productionOrderNo === order.orderNumber);
      const bprNumber = existingBpr?.bprNumber || `BPR-${year}-${Math.floor(200 + Math.random() * 790)}`;
      const bmr = db.bmrs.find((b) => b.organisation_id === orgId && b.productionOrderNo === order.orderNumber);

      const newBpr: BprRecord | null = existingBpr
        ? null
        : {
            id: makeId('bpr'),
            organisation_id: orgId,
            bprNumber,
            productionOrderNo: order.orderNumber,
            productName: order.productName,
            batchNumber: order.batchNumber,
            packSize,
            packedUnits: qty,
            qrPayload: `ORG=${orgId}|PROD=${order.productCode}|BATCH=${order.batchNumber}|EXP=${expDate}`,
            mfgDate: today,
            expDate,
            status: 'COMPLETED_FG_HOLD',
          };

      const existingBatch = db.stockBatches.find(
        (s) => s.organisation_id === orgId && s.batchNumber === order.batchNumber && s.materialCode === order.productCode
      );
      const newFgBatch: WarehouseStockBatch | null = existingBatch
        ? null
        : {
            id: makeId('stk'),
            organisation_id: orgId,
            batchNumber: order.batchNumber,
            materialCode: order.productCode,
            materialName: order.productName,
            materialType: 'FG',
            binLocation: destinationBin,
            rackZone: 'FG-QUARANTINE',
            qty,
            uom: order.uom,
            reorderLevel: 500,
            unitCost: 110,
            receivedDate: today,
            mfgDate: today,
            expiryDate: expDate,
            qcStatus: 'QUALITY_HOLD',
          };

      const existingQc = db.qcLots.find(
        (q) => q.organisation_id === orgId && q.sourceRef === order.orderNumber && q.batchNumber === order.batchNumber
      );
      const newQcLot: QcInspectionLot | null = existingQc
        ? null
        : {
            id: makeId('qc'),
            organisation_id: orgId,
            lotNumber: `QC-FG-${year}-${Math.floor(200 + Math.random() * 790)}`,
            sourceType: 'PP_FG_BMR',
            sourceRef: order.orderNumber,
            materialCode: order.productCode,
            materialName: order.productName,
            batchNumber: order.batchNumber,
            sampleQty: `20 ${order.uom}`,
            status: 'IN_TESTING',
            parameters: [
              { name: 'Assay / Potency', specMin: 95, specMax: 105, unit: '%', observed: 99.6, passed: true },
              { name: 'Uniformity', specMin: 90, specMax: 110, unit: '%', observed: 99.1, passed: true },
            ],
          };

      const matDoc: MaterialDocumentEntry = {
        id: makeId('md'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: '101',
        postingDate: today,
        poNumber: order.orderNumber,
        materialCode: order.productCode,
        materialName: order.productName,
        batchNumber: order.batchNumber,
        stockCategory: 'QUALITY_INSPECTION',
        qtySigned: qty,
        uom: order.uom,
        unitCost: 110,
        amountLocal: Number((qty * 110).toFixed(2)),
        reasonText: `FG Goods Receipt from ${order.orderNumber} (Handover ${handoverNo})`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };

      const handover: PpFgHandoverRecord = {
        id: makeId('fgh'),
        organisation_id: orgId,
        handoverNo,
        productionOrderNo: order.orderNumber,
        productCode: order.productCode,
        productName: order.productName,
        batchNumber: order.batchNumber,
        bprNumber,
        bmrNumber: bmr?.bmrNumber,
        packSize,
        qtyHandedOver: qty,
        uom: order.uom,
        storageUnitId: payload.storageUnitId || undefined,
        destinationBin,
        mfgDate: today,
        expDate,
        matDoc101: matDocNumber,
        productionSignBy: user.name,
        warehouseSignBy: payload.warehouseSignBy || undefined,
        status: payload.warehouseSignBy ? 'RECEIVED_QI' : 'PENDING_WM',
        createdAt: nowIso,
      };

      return {
        db: {
          ...db,
          productionOrders: db.productionOrders.map((o) =>
            o.id === order.id ? { ...o, lifecycleStatus: 'DLV', status: 'COMPLETED_FG_HOLD', yieldPct } : o
          ),
          bprs: newBpr ? [newBpr, ...db.bprs] : db.bprs,
          bmrs: bmr
            ? db.bmrs.map((b) =>
                b.id === bmr.id ? { ...b, actualYield: qty, yieldPct, status: 'COMPLETED', completedAt: nowIso } : b
              )
            : db.bmrs,
          stockBatches: newFgBatch ? [newFgBatch, ...db.stockBatches] : db.stockBatches,
          qcLots: newQcLot ? [newQcLot, ...db.qcLots] : db.qcLots,
          materialDocuments: [matDoc, ...(db.materialDocuments ?? [])],
          ppFgHandovers: [handover, ...handovers],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP -> WM (FG Handover)',
            action: 'AUTOMATION',
            recordRef: handoverNo,
            oldValue: order.orderNumber,
            newValue: `Mvt 101 ${matDocNumber} · ${qty} ${order.uom} to ${destinationBin} (QI)`,
          }),
        },
        message: `FG GR (${matDocNumber}) & Handover ${handoverNo} posted (${yieldPct}% yield).`,
        result: handover,
      };
    }

    // 11. Production Costing, WIP, Variance & Balanced FI/CO Settlement (KGI2 / KKAX / KKS2 / KO88)
    case 'calculateAndSettlePpOrderCost': {
      requirePpPriv(user, 'co', 'approve', ForbiddenError);
      const order = db.productionOrders.find((o) => o.organisation_id === orgId && o.orderNumber === payload.productionOrderNo);
      if (!order) throw new BadRequestError('Process Order not found.');

      const mrns = (db.ppMrns ?? []).filter(
        (m) => m.organisation_id === orgId && m.productionOrderNo === order.orderNumber && m.status === 'ISSUED'
      );
      const confs = (db.ppPhaseConfirmations ?? []).filter(
        (c) => c.organisation_id === orgId && c.productionOrderNo === order.orderNumber
      );
      const wcs = db.ppWorkCenters ?? [];

      const plannedMaterialCost = Number(
        (order.ingredientDispensing ?? [])
          .reduce((sum, l) => sum + l.standardQty * 120, 0)
          .toFixed(2)
      );
      const actualMaterialCost = Number(
        mrns
          .flatMap((m) => m.items.map((it) => (m.movementType === '262' ? -1 : 1) * it.issuedQty * (it.unitCost || 120)))
          .reduce((a, b) => a + b, 0)
          .toFixed(2)
      );

      let actualMachineCost = 0;
      let actualLaborCost = 0;
      let actualOverheadCost = 0;
      let actualUtilityCost = 0;
      for (const c of confs) {
        const wc = wcs.find((w) => w.organisation_id === orgId && w.code === c.workCenterCode);
        const mRate = wc?.machineRatePerHr ?? 1000;
        const lRate = wc?.laborRatePerHr ?? 400;
        const oRate = wc?.overheadRatePerHr ?? 500;
        actualMachineCost += (c.machineMin / 60) * mRate;
        actualLaborCost += (c.laborMin / 60) * lRate;
        actualOverheadCost += (c.machineMin / 60) * oRate;
        actualUtilityCost += c.utilityKwh * 9.5;
      }
      actualMachineCost = Number(actualMachineCost.toFixed(2));
      actualLaborCost = Number(actualLaborCost.toFixed(2));
      actualUtilityCost = Number(actualUtilityCost.toFixed(2));
      actualOverheadCost = Number(actualOverheadCost.toFixed(2));

      const plannedConversionCost = Number(Math.max(1000, order.plannedQty * 0.45).toFixed(2));
      const totalPlannedCost = Number((plannedMaterialCost + plannedConversionCost).toFixed(2));
      const totalActualCost = Number(
        (actualMaterialCost + actualMachineCost + actualLaborCost + actualUtilityCost + actualOverheadCost).toFixed(2)
      );
      const varianceAmount = Number((totalActualCost - totalPlannedCost).toFixed(2));
      const variancePct =
        totalPlannedCost > 0 ? Number(((varianceAmount / totalPlannedCost) * 100).toFixed(2)) : 0;
      const isDelivered = order.lifecycleStatus === 'DLV' || order.lifecycleStatus === 'TECO';
      const wipAmount = isDelivered ? 0 : totalActualCost;

      const bsx = resolveObycAccount(db, orgId, 'BSX', '101');
      const gbb = resolveObycAccount(db, orgId, 'GBB', '201');
      const prd = resolveObycAccount(db, orgId, 'PRD', '*');

      const settlementDocNo = `KO88-${year}-${String((db.ppOrderCostings ?? []).length + 1).padStart(4, '0')}`;
      const absVar = Math.abs(varianceAmount);
      const settleBase = Math.max(0, totalActualCost - (varianceAmount > 0 ? absVar : 0));

      const glRows: GlJournalEntry[] = [];
      if (settleBase > 0) {
        glRows.push(
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: settlementDocNo,
            postingDate: today,
            accountCode: bsx.accountCode,
            accountName: bsx.accountName,
            costCenterCode: 'CC-PROD',
            debit: settleBase,
            credit: 0,
            narration: `KO88 Settlement FG Absorption ${order.orderNumber}`,
            sourceModule: 'PP',
          },
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: settlementDocNo,
            postingDate: today,
            accountCode: gbb.accountCode,
            accountName: gbb.accountName,
            costCenterCode: 'CC-PROD',
            debit: 0,
            credit: settleBase,
            narration: `KO88 Order Credit ${order.orderNumber}`,
            sourceModule: 'PP',
          }
        );
      }
      if (absVar > 0) {
        glRows.push(
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: settlementDocNo,
            postingDate: today,
            accountCode: varianceAmount > 0 ? prd.accountCode : gbb.accountCode,
            accountName: varianceAmount > 0 ? prd.accountName : gbb.accountName,
            costCenterCode: 'CC-PROD',
            debit: absVar,
            credit: 0,
            narration: `KKS2 Production Variance ${order.orderNumber} (${variancePct}%)`,
            sourceModule: 'PP',
          },
          {
            id: makeId('gl'),
            organisation_id: orgId,
            entryNumber: settlementDocNo,
            postingDate: today,
            accountCode: varianceAmount > 0 ? gbb.accountCode : prd.accountCode,
            accountName: varianceAmount > 0 ? gbb.accountName : prd.accountName,
            costCenterCode: 'CC-PROD',
            debit: 0,
            credit: absVar,
            narration: `KKS2 Variance Offset ${order.orderNumber}`,
            sourceModule: 'PP',
          }
        );
      }

      const glDebitTotal = Number(glRows.reduce((s, r) => s + r.debit, 0).toFixed(2));
      const glCreditTotal = Number(glRows.reduce((s, r) => s + r.credit, 0).toFixed(2));
      const existingList = db.ppOrderCostings ?? [];
      const existing = existingList.find((c) => c.organisation_id === orgId && c.productionOrderNo === order.orderNumber);

      const costing: PpOrderCostingRecord = {
        id: existing?.id ?? makeId('ppcost'),
        organisation_id: orgId,
        costingNo: existing?.costingNo ?? `CST-${year}-${String(existingList.length + 1).padStart(4, '0')}`,
        productionOrderNo: order.orderNumber,
        plannedMaterialCost,
        actualMaterialCost,
        plannedConversionCost,
        actualMachineCost,
        actualLaborCost,
        actualUtilityCost,
        actualOverheadCost,
        wipAmount,
        totalPlannedCost,
        totalActualCost,
        varianceAmount,
        variancePct,
        settlementDocNo,
        glDebitTotal,
        glCreditTotal,
        status: 'SETTLED',
        settledBy: user.name,
        settledAt: nowIso,
        createdAt: existing?.createdAt ?? nowIso,
      };

      return {
        db: {
          ...db,
          ppOrderCostings: existing
            ? existingList.map((c) => (c.id === existing.id ? costing : c))
            : [costing, ...existingList],
          glEntries: [...glRows, ...db.glEntries],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-CO (KO88 Settlement)',
            action: 'AUTOMATION',
            recordRef: settlementDocNo,
            oldValue: order.orderNumber,
            newValue: `Actual ${totalActualCost} vs Planned ${totalPlannedCost} (Var ${variancePct}%) · Dr ${glDebitTotal} == Cr ${glCreditTotal}`,
          }),
        },
        message: `Costing & Settlement ${settlementDocNo} posted (Dr ${glDebitTotal} = Cr ${glCreditTotal}, Var ${variancePct}%).`,
        result: costing,
      };
    }

    // 12. Production Deviations & CAPA Closure
    case 'recordPpDeviation': {
      requirePpPriv(user, 'pp', 'add', ForbiddenError);
      const list = db.ppDeviations ?? [];
      const deviationNo = `DEV-PP-${year}-${String(list.length + 1).padStart(4, '0')}`;
      const dev: PpDeviationRecord = {
        id: makeId('ppdev'),
        organisation_id: orgId,
        deviationNo,
        productionOrderNo: String(payload.productionOrderNo || '').trim(),
        batchNumber: String(payload.batchNumber || '').trim(),
        phaseNo: payload.phaseNo ? String(payload.phaseNo) : undefined,
        severity: (payload.severity || 'MINOR') as PpDeviationRecord['severity'],
        title: String(payload.title || 'Production Deviation').trim(),
        description: String(payload.description || '').trim(),
        rootCause: payload.rootCause ? String(payload.rootCause) : undefined,
        capaRef: payload.capaRef ? String(payload.capaRef) : undefined,
        status: 'OPEN',
        reportedBy: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          ppDeviations: [dev, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-QM (Deviation)',
            action: 'CREATE',
            recordRef: deviationNo,
            oldValue: 'None',
            newValue: `${dev.severity}: ${dev.title}`,
          }),
        },
        message: `Deviation ${deviationNo} logged (${dev.severity}).`,
        result: dev,
      };
    }

    case 'closePpDeviation': {
      requirePpPriv(user, 'qm', 'approve', ForbiddenError);
      const list = db.ppDeviations ?? [];
      const dev = list.find((d) => d.id === payload.deviationId && d.organisation_id === orgId);
      if (!dev) throw new BadRequestError('Deviation record not found.');
      if (dev.severity === 'CRITICAL' && !String(payload.rootCause || dev.rootCause || '').trim()) {
        throw new BadRequestError('Root cause analysis is mandatory before closing a CRITICAL deviation.');
      }
      const updated: PpDeviationRecord = {
        ...dev,
        rootCause: String(payload.rootCause || dev.rootCause || 'Investigation completed'),
        capaRef: String(payload.capaRef || dev.capaRef || 'CAPA-LINKED'),
        status: 'CLOSED',
        qaApprovedBy: user.name,
        qaApprovedAt: nowIso,
      };

      // Release quality hold on the Process Order if no other open CRITICAL deviation remains
      const remainingCrit = list.some(
        (d) =>
          d.organisation_id === orgId &&
          d.productionOrderNo === dev.productionOrderNo &&
          d.id !== dev.id &&
          d.severity === 'CRITICAL' &&
          d.status !== 'CLOSED'
      );
      const nextOrders = remainingCrit
        ? db.productionOrders
        : db.productionOrders.map((o) =>
            o.organisation_id === orgId && o.orderNumber === dev.productionOrderNo && o.qualityHoldActive
              ? { ...o, qualityHoldActive: false, qualityHoldReason: undefined }
              : o
          );

      return {
        db: {
          ...db,
          ppDeviations: list.map((d) => (d.id === dev.id ? updated : d)),
          productionOrders: nextOrders,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP PP-QM (Deviation)',
            action: 'APPROVE',
            recordRef: dev.deviationNo,
            oldValue: dev.status,
            newValue: `CLOSED by ${user.name}${remainingCrit ? '' : ' · Quality Hold cleared'}`,
          }),
        },
        message: `Deviation ${dev.deviationNo} closed with QA approval.${remainingCrit ? '' : ' Process Order Quality Hold cleared.'}`,
        result: updated,
      };
    }

    default:
      return null;
  }
}
