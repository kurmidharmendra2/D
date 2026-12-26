import type {
  ActionPrivilege,
  BatchRecallRecord,
  BoothLineClearance,
  DispensingBooth,
  ElectronicSignatureRecord,
  ErpDatabaseState,
  ErpUser,
  ModuleKey,
  PartialDrumRecord,
  StorageUnit,
  TempRhReading,
  WarehouseBin,
  WarehouseStorageType,
  WarehouseTask,
  WmExceptionEvent,
  WmPutawayStrategy,
  WmTaskType,
  WmWorkflowMode,
} from '../src/types/erp.ts';
import {
  appendServerAudit,
  checkUserPrivilege,
  isSuperSuperAdmin,
  makeId,
} from './erpStore.ts';
import {
  isBatchExpired,
  nextWmTaskNumber,
  suggestPutawayBin,
  validateBinCapacity,
} from './wmEngine.ts';
import { createFormalSignatureProof, type SignatureMeaning } from './esignService.ts';
import { appendP2pLink, nextMatDocNumber } from './p2pBackbone.ts';

function requireWmPriv(user: ErpUser, module: ModuleKey, action: ActionPrivilege, errorCtor: new (m: string) => Error) {
  if (isSuperSuperAdmin(user)) return;
  if (!checkUserPrivilege(user, module, action)) {
    throw new errorCtor(`Access denied: missing '${action}' privilege on module '${module.toUpperCase()}'.`);
  }
}

export interface WmMutationResult {
  db: ErpDatabaseState;
  message: string;
  result?: unknown;
}

/**
 * Handles all SAP WM / EWM + Pharmaceutical GMP server-side mutations atomically.
 * Returns null if actionName is not a WM/EWM action.
 */
export function executeWmEwmMutation(params: {
  db: ErpDatabaseState;
  user: ErpUser;
  orgId: string;
  actionName: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  payload: any;
  BadRequestError: new (m: string) => Error;
  ForbiddenError: new (m: string) => Error;
}): WmMutationResult | null {
  const { db, user, orgId, actionName, payload, BadRequestError, ForbiddenError } = params;
  const nowIso = new Date().toISOString();

  switch (actionName) {
    case 'upsertWmStorageType': {
      requireWmPriv(user, 'wm', 'edit', ForbiddenError);
      const code = String(payload.code || '').trim().toUpperCase();
      const name = String(payload.name || '').trim();
      if (!code || !name) throw new BadRequestError('Storage type code and name are required.');
      const list = db.wmStorageTypes ?? [];
      const existing = list.find((s) => s.organisation_id === orgId && s.code === code);
      const next: WarehouseStorageType = {
        id: existing?.id ?? makeId('wst'),
        organisation_id: orgId,
        warehouseCode: String(payload.warehouseCode || existing?.warehouseCode || 'WH01').trim().toUpperCase(),
        code,
        name,
        gmpClass: (payload.gmpClass || existing?.gmpClass || 'CONTROLLED') as WarehouseStorageType['gmpClass'],
        allowedQcStatuses: Array.isArray(payload.allowedQcStatuses)
          ? payload.allowedQcStatuses
          : existing?.allowedQcStatuses ?? ['UNRESTRICTED_USE'],
        tempMinC: Number.isFinite(Number(payload.tempMinC)) ? Number(payload.tempMinC) : existing?.tempMinC ?? 15,
        tempMaxC: Number.isFinite(Number(payload.tempMaxC)) ? Number(payload.tempMaxC) : existing?.tempMaxC ?? 25,
        rhMinPct: Number.isFinite(Number(payload.rhMinPct)) ? Number(payload.rhMinPct) : existing?.rhMinPct ?? 30,
        rhMaxPct: Number.isFinite(Number(payload.rhMaxPct)) ? Number(payload.rhMaxPct) : existing?.rhMaxPct ?? 65,
        hazmatAllowed: Boolean(payload.hazmatAllowed ?? existing?.hazmatAllowed ?? false),
        putawayStrategy: (payload.putawayStrategy || existing?.putawayStrategy || 'CAPACITY_BASED') as WmPutawayStrategy,
        active: payload.active !== false,
        updatedByName: user.name,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          wmStorageTypes: existing ? list.map((s) => (s.id === existing.id ? next : s)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: `ST-${code}`,
            oldValue: existing ? `${existing.name} (${existing.tempMinC}-${existing.tempMaxC}°C)` : 'None',
            newValue: `${next.name} (${next.tempMinC}-${next.tempMaxC}°C · ${next.putawayStrategy})`,
          }),
        },
        message: `Storage Type ${code} saved.`,
        result: next,
      };
    }

    case 'upsertWmBin': {
      requireWmPriv(user, 'wm', 'edit', ForbiddenError);
      const binCode = String(payload.binCode || '').trim().toUpperCase();
      const storageTypeCode = String(payload.storageTypeCode || '').trim().toUpperCase();
      if (!binCode || !storageTypeCode) {
        throw new BadRequestError('Bin code and storage type code are required.');
      }
      const list = db.wmBins ?? [];
      const existing = list.find((b) => b.organisation_id === orgId && b.binCode === binCode);
      const maxWeightKg = Number(payload.maxWeightKg ?? existing?.maxWeightKg ?? 1000);
      if (!Number.isFinite(maxWeightKg) || maxWeightKg <= 0) {
        throw new BadRequestError('Maximum bin weight capacity must be greater than zero.');
      }
      const next: WarehouseBin = {
        id: existing?.id ?? makeId('bin'),
        organisation_id: orgId,
        warehouseCode: String(payload.warehouseCode || existing?.warehouseCode || 'WH01').trim().toUpperCase(),
        storageTypeCode,
        sectionCode: String(payload.sectionCode || existing?.sectionCode || 'SEC-A').trim().toUpperCase(),
        binCode,
        aisle: String(payload.aisle || existing?.aisle || 'A').trim().toUpperCase(),
        rack: String(payload.rack || existing?.rack || '1').trim().toUpperCase(),
        level: String(payload.level || existing?.level || '1').trim().toUpperCase(),
        position: String(payload.position || existing?.position || '01').trim().toUpperCase(),
        maxWeightKg,
        maxVolumeCbm: Number(payload.maxVolumeCbm ?? existing?.maxVolumeCbm ?? 4),
        maxPallets: Number(payload.maxPallets ?? existing?.maxPallets ?? 2),
        occupiedWeightKg: existing?.occupiedWeightKg ?? 0,
        occupiedVolumeCbm: existing?.occupiedVolumeCbm ?? 0,
        occupiedPallets: existing?.occupiedPallets ?? 0,
        putawayBlocked: existing?.putawayBlocked ?? false,
        pickingBlocked: existing?.pickingBlocked ?? false,
        inventoryBlocked: existing?.inventoryBlocked ?? false,
        blockReason: existing?.blockReason,
        minStockQty: Number.isFinite(Number(payload.minStockQty)) ? Number(payload.minStockQty) : existing?.minStockQty ?? 0,
        maxStockQty: Number.isFinite(Number(payload.maxStockQty)) ? Number(payload.maxStockQty) : existing?.maxStockQty ?? 0,
        active: payload.active !== false,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          wmBins: existing ? list.map((b) => (b.id === existing.id ? next : b)) : [next, ...list],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: existing ? 'UPDATE' : 'CREATE',
            recordRef: binCode,
            oldValue: existing ? `Max ${existing.maxWeightKg} kg` : 'None',
            newValue: `${storageTypeCode}/${binCode} · Max ${next.maxWeightKg} kg`,
          }),
        },
        message: `Storage bin ${binCode} saved.`,
        result: next,
      };
    }

    case 'setWmBinBlock': {
      requireWmPriv(user, 'wm', 'edit', ForbiddenError);
      const bin = (db.wmBins ?? []).find(
        (b) => b.organisation_id === orgId && (b.id === payload.binId || b.binCode === String(payload.binCode || '').toUpperCase())
      );
      if (!bin) throw new BadRequestError('Storage bin not found.');
      const next: WarehouseBin = {
        ...bin,
        putawayBlocked: payload.putawayBlocked !== undefined ? Boolean(payload.putawayBlocked) : bin.putawayBlocked,
        pickingBlocked: payload.pickingBlocked !== undefined ? Boolean(payload.pickingBlocked) : bin.pickingBlocked,
        inventoryBlocked: payload.inventoryBlocked !== undefined ? Boolean(payload.inventoryBlocked) : bin.inventoryBlocked,
        blockReason: String(payload.blockReason ?? bin.blockReason ?? '').trim() || undefined,
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          wmBins: (db.wmBins ?? []).map((b) => (b.id === bin.id ? next : b)),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: 'UPDATE',
            recordRef: bin.binCode,
            oldValue: `Put:${bin.putawayBlocked} Pick:${bin.pickingBlocked} PI:${bin.inventoryBlocked}`,
            newValue: `Put:${next.putawayBlocked} Pick:${next.pickingBlocked} PI:${next.inventoryBlocked} ${next.blockReason || ''}`,
          }),
        },
        message: `Bin lock status updated for ${bin.binCode}.`,
        result: next,
      };
    }

    case 'createStorageUnit': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const materialCode = String(payload.materialCode || '').trim().toUpperCase();
      const batchNumber = String(payload.batchNumber || '').trim();
      const binCode = String(payload.binCode || '').trim().toUpperCase();
      const netWeightKg = Number(payload.netWeightKg);
      const tareWeightKg = Number(payload.tareWeightKg ?? 0);
      if (!materialCode || !batchNumber || !binCode || !Number.isFinite(netWeightKg) || netWeightKg <= 0) {
        throw new BadRequestError('Material code, batch number, bin code, and positive net weight are required.');
      }
      const bin = (db.wmBins ?? []).find((b) => b.organisation_id === orgId && b.binCode === binCode);
      if (bin) {
        const cap = validateBinCapacity(bin, netWeightKg, 1);
        if (!cap.ok) throw new BadRequestError(cap.reason || 'Bin capacity exceeded.');
      }
      const lenum =
        String(payload.lenum || '').trim().toUpperCase() ||
        `SU-${new Date().getFullYear()}-${String((db.storageUnits ?? []).length + 1).padStart(5, '0')}`;
      if ((db.storageUnits ?? []).some((s) => s.organisation_id === orgId && s.lenum === lenum)) {
        throw new BadRequestError(`Storage Unit barcode ${lenum} already exists.`);
      }
      const batch = db.stockBatches.find((b) => b.organisation_id === orgId && b.batchNumber === batchNumber);
      const su: StorageUnit = {
        id: makeId('su'),
        organisation_id: orgId,
        lenum,
        parentLenum: payload.parentLenum ? String(payload.parentLenum).trim().toUpperCase() : undefined,
        warehouseCode: bin?.warehouseCode || 'WH01',
        storageTypeCode: bin?.storageTypeCode || String(payload.storageTypeCode || 'RM1').toUpperCase(),
        binCode,
        materialCode,
        materialName: String(payload.materialName || batch?.materialName || materialCode),
        batchNumber,
        vendorBatch: payload.vendorBatch ? String(payload.vendorBatch).trim() : undefined,
        containerType: (payload.containerType || 'DRUM') as StorageUnit['containerType'],
        grossWeightKg: Math.round((netWeightKg + tareWeightKg) * 1000) / 1000,
        tareWeightKg,
        netWeightKg,
        uom: String(payload.uom || batch?.uom || 'KG'),
        qcStatus: batch?.qcStatus || 'QUALITY_HOLD',
        isSealed: payload.isSealed !== false,
        status: batch?.qcStatus === 'REJECTED' ? 'QUARANTINED' : 'ACTIVE',
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          storageUnits: [su, ...(db.storageUnits ?? [])],
          wmBins: bin
            ? (db.wmBins ?? []).map((b) =>
                b.id === bin.id
                  ? {
                      ...b,
                      occupiedWeightKg: Math.round((b.occupiedWeightKg + netWeightKg) * 1000) / 1000,
                      occupiedPallets: b.occupiedPallets + 1,
                      updatedAt: nowIso,
                    }
                  : b
              )
            : db.wmBins,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: 'CREATE',
            recordRef: lenum,
            oldValue: 'NONE',
            newValue: `${su.containerType} ${materialCode} Batch ${batchNumber} (${netWeightKg} ${su.uom}) in ${binCode}`,
          }),
        },
        message: `Storage Unit ${lenum} registered in ${binCode}.`,
        result: su,
      };
    }

    case 'splitOrReturnPartialDrum': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const parentLenum = String(payload.parentLenum || '').trim().toUpperCase();
      const parent = (db.storageUnits ?? []).find((s) => s.organisation_id === orgId && s.lenum === parentLenum);
      if (!parent) throw new BadRequestError(`Parent drum/SU ${parentLenum} not found.`);
      const issuedQty = Number(payload.issuedQty);
      if (!Number.isFinite(issuedQty) || issuedQty <= 0 || issuedQty >= parent.netWeightKg) {
        throw new BadRequestError(`Issued qty must be between 0 and parent net weight (${parent.netWeightKg} ${parent.uom}).`);
      }
      const remainingQty = Math.round((parent.netWeightKg - issuedQty) * 1000) / 1000;
      const returnBinCode = String(payload.returnBinCode || parent.binCode).trim().toUpperCase();
      const childLenum = `${parent.lenum}-P${String((db.partialDrumRecords ?? []).filter((d) => d.parentLenum === parent.lenum).length + 1).padStart(2, '0')}`;
      const cond = (['GOOD', 'MINOR_DENT', 'DAMAGED_HOLD'].includes(payload.containerCondition)
        ? payload.containerCondition
        : 'GOOD') as PartialDrumRecord['containerCondition'];
      const destBin = (db.wmBins ?? []).find((b) => b.organisation_id === orgId && b.binCode === returnBinCode);
      const childSu: StorageUnit = {
        ...parent,
        id: makeId('su'),
        lenum: childLenum,
        parentLenum: parent.lenum,
        containerType: 'PARTIAL_DRUM',
        netWeightKg: remainingQty,
        grossWeightKg: Math.round((remainingQty + parent.tareWeightKg) * 1000) / 1000,
        binCode: returnBinCode,
        storageTypeCode: destBin?.storageTypeCode || parent.storageTypeCode,
        isSealed: payload.resealed !== false,
        qcStatus: cond === 'DAMAGED_HOLD' ? 'BLOCKED' : parent.qcStatus,
        status: cond === 'DAMAGED_HOLD' ? 'QUARANTINED' : 'ACTIVE',
        createdAt: nowIso,
      };
      const tasks = db.warehouseTasks ?? [];
      const returnTaskNo = nextWmTaskNumber(tasks, orgId, 'WAREHOUSE_TASK');
      const returnTask: WarehouseTask = {
        id: makeId('wt'),
        organisation_id: orgId,
        taskNo: returnTaskNo,
        warehouseOrderNo: `WO-${new Date().getFullYear()}-${String(tasks.length + 1).padStart(5, '0')}`,
        docMode: 'WAREHOUSE_TASK',
        taskType: 'PARTIAL_DRUM_RETURN',
        referenceDoc: parent.lenum,
        materialCode: parent.materialCode,
        materialName: parent.materialName,
        batchNumber: parent.batchNumber,
        lenum: childLenum,
        sourceStorageType: 'DSP',
        sourceBinCode: String(payload.boothCode || 'BOOTH-API-01'),
        destStorageType: childSu.storageTypeCode,
        destBinCode: returnBinCode,
        qty: remainingQty,
        uom: parent.uom,
        weightKg: remainingQty,
        priority: 'HIGH',
        status: 'OPEN',
        createdBy: user.name,
        createdAt: nowIso,
      };
      const partialRec: PartialDrumRecord = {
        id: makeId('pdr'),
        organisation_id: orgId,
        parentLenum: parent.lenum,
        childLenum,
        materialCode: parent.materialCode,
        materialName: parent.materialName,
        batchNumber: parent.batchNumber,
        issuedQty,
        remainingQty,
        uom: parent.uom,
        resealed: payload.resealed !== false,
        containerCondition: cond,
        returnBinCode,
        returnTaskNo,
        actorName: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          storageUnits: [
            childSu,
            ...(db.storageUnits ?? []).map((s) => (s.id === parent.id ? { ...s, netWeightKg: 0, status: 'EMPTY' as const } : s)),
          ],
          partialDrumRecords: [partialRec, ...(db.partialDrumRecords ?? [])],
          warehouseTasks: [returnTask, ...tasks],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / GMP',
            action: 'CREATE',
            recordRef: childLenum,
            oldValue: `${parent.lenum} (${parent.netWeightKg} ${parent.uom})`,
            newValue: `Issued ${issuedQty}, Partial Return ${childLenum} (${remainingQty} ${parent.uom}) -> ${returnBinCode} (${returnTaskNo})`,
          }),
        },
        message: `Partial drum ${childLenum} (${remainingQty} ${parent.uom}) created with return task ${returnTaskNo}.`,
        result: { partialDrum: partialRec, returnTask, childSu },
      };
    }

    case 'createWarehouseTask': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const docMode = (payload.docMode === 'TRANSFER_ORDER' ? 'TRANSFER_ORDER' : 'WAREHOUSE_TASK') as WmWorkflowMode;
      const taskType = (payload.taskType || 'BIN_TO_BIN') as WmTaskType;
      const batchNumber = String(payload.batchNumber || '').trim();
      const qty = Number(payload.qty);
      if (!batchNumber || !Number.isFinite(qty) || qty <= 0) {
        throw new BadRequestError('Batch number and positive quantity are required.');
      }
      const batch = db.stockBatches.find((b) => b.organisation_id === orgId && b.batchNumber === batchNumber);
      if (!batch) throw new BadRequestError(`Stock batch ${batchNumber} not found.`);

      // Critical GMP Interlock: block picking/dispensing/staging for non-unrestricted or expired batches
      if (['PICKING', 'DISPENSING_STAGE'].includes(taskType)) {
        if (batch.qcStatus !== 'UNRESTRICTED_USE') {
          throw new BadRequestError(
            `GMP Interlock: Cannot create ${taskType} task for ${batchNumber} (QC status: ${batch.qcStatus}).`
          );
        }
        if (isBatchExpired(batch)) {
          throw new BadRequestError(
            `GMP Interlock: Batch ${batchNumber} expired on ${batch.expiryDate}. Picking/dispensing is blocked.`
          );
        }
      }
      if (qty > batch.qty + 0.0001) {
        throw new BadRequestError(`Requested qty ${qty} exceeds available batch qty ${batch.qty}.`);
      }

      const bins = (db.wmBins ?? []).filter((b) => b.organisation_id === orgId);
      const destStorageType = String(payload.destStorageType || 'RM1').trim().toUpperCase();
      let destBinCode = String(payload.destBinCode || '').trim().toUpperCase();
      if (!destBinCode) {
        const stType = (db.wmStorageTypes ?? []).find((s) => s.organisation_id === orgId && s.code === destStorageType);
        const suggested = suggestPutawayBin(bins, destStorageType, qty, stType?.putawayStrategy || 'CAPACITY_BASED');
        if (!suggested) {
          throw new BadRequestError(`No available destination bin in storage type ${destStorageType} for ${qty} kg.`);
        }
        destBinCode = suggested.binCode;
      } else {
        const destBin = bins.find((b) => b.binCode === destBinCode);
        if (destBin) {
          const cap = validateBinCapacity(destBin, qty, 0);
          if (!cap.ok) throw new BadRequestError(cap.reason || 'Destination bin capacity exceeded.');
        }
      }

      const tasks = db.warehouseTasks ?? [];
      const taskNo = nextWmTaskNumber(tasks, orgId, docMode);
      const srcBin = bins.find((b) => b.binCode === (payload.sourceBinCode || batch.binLocation));
      const task: WarehouseTask = {
        id: makeId('wt'),
        organisation_id: orgId,
        taskNo,
        warehouseOrderNo: docMode === 'WAREHOUSE_TASK'
          ? `WO-${new Date().getFullYear()}-${String(tasks.length + 1).padStart(5, '0')}`
          : undefined,
        docMode,
        taskType,
        referenceDoc: payload.referenceDoc ? String(payload.referenceDoc).trim() : undefined,
        materialCode: batch.materialCode,
        materialName: batch.materialName,
        batchNumber: batch.batchNumber,
        lenum: payload.lenum ? String(payload.lenum).trim().toUpperCase() : undefined,
        sourceStorageType: srcBin?.storageTypeCode || String(payload.sourceStorageType || 'Q01').toUpperCase(),
        sourceBinCode: String(payload.sourceBinCode || batch.binLocation).toUpperCase(),
        destStorageType,
        destBinCode,
        qty,
        uom: batch.uom,
        weightKg: Number.isFinite(Number(payload.weightKg)) ? Number(payload.weightKg) : qty,
        priority: (payload.priority || 'NORMAL') as WarehouseTask['priority'],
        status: 'OPEN',
        assignedTo: payload.assignedTo ? String(payload.assignedTo).trim() : undefined,
        idempotencyKey: payload.idempotencyKey ? String(payload.idempotencyKey).trim() : undefined,
        createdBy: user.name,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          warehouseTasks: [task, ...tasks],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: 'CREATE',
            recordRef: taskNo,
            oldValue: task.sourceBinCode,
            newValue: `${taskType} ${batch.batchNumber} (${qty} ${batch.uom}) -> ${destBinCode}`,
          }),
        },
        message: `${docMode === 'TRANSFER_ORDER' ? 'Transfer Order' : 'Warehouse Task'} ${taskNo} created (${task.sourceBinCode} → ${destBinCode}).`,
        result: task,
      };
    }

    case 'confirmWarehouseTask': {
      requireWmPriv(user, 'wm', 'edit', ForbiddenError);
      const task = (db.warehouseTasks ?? []).find(
        (t) => t.organisation_id === orgId && (t.id === payload.taskId || t.taskNo === payload.taskNo)
      );
      if (!task) throw new BadRequestError('Warehouse task / Transfer Order not found.');
      if (task.status === 'CONFIRMED') {
        return { db, message: `Task ${task.taskNo} already confirmed (idempotent replay).`, result: task };
      }
      if (task.status === 'CANCELLED') {
        throw new BadRequestError(`Task ${task.taskNo} is cancelled and cannot be confirmed.`);
      }

      const bins = db.wmBins ?? [];
      const srcBin = bins.find((b) => b.organisation_id === orgId && b.binCode === task.sourceBinCode);
      const destBin = bins.find((b) => b.organisation_id === orgId && b.binCode === task.destBinCode);
      if (srcBin?.pickingBlocked && task.taskType !== 'RECALL_QUARANTINE') {
        throw new BadRequestError(`Source bin ${srcBin.binCode} is blocked for picking.`);
      }
      if (destBin) {
        const cap = validateBinCapacity(destBin, task.weightKg, 0);
        if (!cap.ok) throw new BadRequestError(cap.reason || 'Destination bin capacity exceeded.');
      }

      const batch = db.stockBatches.find((b) => b.organisation_id === orgId && b.batchNumber === task.batchNumber);
      if (batch && ['PICKING', 'DISPENSING_STAGE'].includes(task.taskType)) {
        if (batch.qcStatus !== 'UNRESTRICTED_USE' || isBatchExpired(batch)) {
          throw new BadRequestError(
            `GMP Interlock: Cannot confirm ${task.taskType} for ${batch.batchNumber} (${batch.qcStatus}, Exp ${batch.expiryDate}).`
          );
        }
      }

      const { matDocNumber, matDocYear } = nextMatDocNumber(db.materialDocuments ?? [], orgId);
      const mvtCode = task.taskType === 'PICKING' ? '261' : task.taskType === 'RECALL_QUARANTINE' ? '344' : '311';
      const nextBins = bins.map((b) => {
        if (b.organisation_id !== orgId) return b;
        if (b.binCode === task.sourceBinCode) {
          return {
            ...b,
            occupiedWeightKg: Math.max(0, Math.round((b.occupiedWeightKg - task.weightKg) * 1000) / 1000),
            updatedAt: nowIso,
          };
        }
        if (b.binCode === task.destBinCode) {
          return {
            ...b,
            occupiedWeightKg: Math.round((b.occupiedWeightKg + task.weightKg) * 1000) / 1000,
            updatedAt: nowIso,
          };
        }
        return b;
      });
      const nextBatches = batch
        ? db.stockBatches.map((b) =>
            b.id === batch.id
              ? {
                  ...b,
                  binLocation: task.destBinCode,
                  rackZone: task.destStorageType,
                  qcStatus: task.taskType === 'RECALL_QUARANTINE' ? ('BLOCKED' as const) : b.qcStatus,
                }
              : b
          )
        : db.stockBatches;
      const nextSus = task.lenum
        ? (db.storageUnits ?? []).map((s) =>
            s.organisation_id === orgId && s.lenum === task.lenum
              ? { ...s, binCode: task.destBinCode, storageTypeCode: task.destStorageType }
              : s
          )
        : db.storageUnits;
      const matDoc = {
        id: makeId('mdoc'),
        organisation_id: orgId,
        matDocNumber,
        matDocYear,
        itemNo: 1,
        movementType: mvtCode,
        stockCategory: task.taskType === 'RECALL_QUARANTINE' ? ('BLOCKED' as const) : ('UNRESTRICTED' as const),
        materialCode: task.materialCode,
        materialName: task.materialName,
        batchNumber: task.batchNumber,
        qtySigned: task.qty,
        uom: task.uom,
        unitCost: batch?.unitCost ?? 0,
        amountLocal: Math.round((batch?.unitCost ?? 0) * task.qty * 100) / 100,
        postingDate: nowIso.slice(0, 10),
        reasonText: `${task.taskNo} (${task.taskType}): ${task.sourceBinCode} -> ${task.destBinCode}`,
        actorUserId: user.id,
        actorName: user.name,
        createdAt: nowIso,
      };
      const updatedTask: WarehouseTask = {
        ...task,
        status: 'CONFIRMED',
        confirmedBy: user.name,
        confirmedAt: nowIso,
      };
      const nextLinks = batch?.poNumber
        ? appendP2pLink(db.p2pDocumentLinks, orgId, {
            chainRootDoc: batch.poNumber,
            stage: 'MATDOC',
            docNumber: matDocNumber,
            parentStage: 'GRN',
            status: `${mvtCode}_${task.taskType}`,
            qty: task.qty,
            actorName: user.name,
          })
        : db.p2pDocumentLinks;

      return {
        db: {
          ...db,
          wmBins: nextBins,
          stockBatches: nextBatches,
          storageUnits: nextSus,
          warehouseTasks: (db.warehouseTasks ?? []).map((t) => (t.id === task.id ? updatedTask : t)),
          materialDocuments: [matDoc, ...(db.materialDocuments ?? [])],
          p2pDocumentLinks: nextLinks,
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / EWM',
            action: 'UPDATE',
            recordRef: task.taskNo,
            oldValue: `${task.sourceBinCode} (OPEN)`,
            newValue: `${task.destBinCode} (CONFIRMED · ${matDocNumber})`,
          }),
        },
        message: `${task.taskNo} confirmed atomically (${task.sourceBinCode} → ${task.destBinCode}, ${matDocNumber}).`,
        result: updatedTask,
      };
    }

    case 'triggerWmReplenishmentTasks': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const bins = (db.wmBins ?? []).filter((b) => b.organisation_id === orgId && (b.minStockQty ?? 0) > 0);
      const batches = db.stockBatches.filter((b) => b.organisation_id === orgId && b.qcStatus === 'UNRESTRICTED_USE');
      let tasks = db.warehouseTasks ?? [];
      const created: WarehouseTask[] = [];

      for (const destBin of bins) {
        const destQty = batches
          .filter((b) => b.binLocation === destBin.binCode)
          .reduce((s, b) => s + Number(b.qty || 0), 0);
        if (destQty >= (destBin.minStockQty ?? 0)) continue;
        const alreadyOpen = tasks.some(
          (t) =>
            t.organisation_id === orgId &&
            t.taskType === 'REPLENISHMENT' &&
            t.destBinCode === destBin.binCode &&
            (t.status === 'OPEN' || t.status === 'IN_PROGRESS')
        );
        if (alreadyOpen) continue;
        const candidate = batches
          .filter((b) => b.binLocation !== destBin.binCode && b.qty > 0 && !isBatchExpired(b))
          .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))[0];
        if (!candidate) continue;
        const targetMax = destBin.maxStockQty && destBin.maxStockQty > (destBin.minStockQty ?? 0)
          ? destBin.maxStockQty
          : (destBin.minStockQty ?? 100) * 2;
        const moveQty = Math.min(candidate.qty, Math.max(1, targetMax - destQty));
        const taskNo = nextWmTaskNumber(tasks, orgId, 'WAREHOUSE_TASK');
        const wt: WarehouseTask = {
          id: makeId('wt'),
          organisation_id: orgId,
          taskNo,
          warehouseOrderNo: `WO-${new Date().getFullYear()}-${String(tasks.length + 1).padStart(5, '0')}`,
          docMode: 'WAREHOUSE_TASK',
          taskType: 'REPLENISHMENT',
          referenceDoc: `MIN-${destBin.binCode}`,
          materialCode: candidate.materialCode,
          materialName: candidate.materialName,
          batchNumber: candidate.batchNumber,
          sourceStorageType: candidate.rackZone || 'RM1',
          sourceBinCode: candidate.binLocation,
          destStorageType: destBin.storageTypeCode,
          destBinCode: destBin.binCode,
          qty: Math.round(moveQty * 100) / 100,
          uom: candidate.uom,
          weightKg: Math.round(moveQty * 100) / 100,
          priority: 'HIGH',
          status: 'OPEN',
          createdBy: user.name,
          createdAt: nowIso,
        };
        tasks = [wt, ...tasks];
        created.push(wt);
      }

      return {
        db: {
          ...db,
          warehouseTasks: tasks,
          auditLogs: created.length
            ? appendServerAudit(db, user, orgId, {
                module: 'SAP WM / EWM',
                action: 'CREATE',
                recordRef: `REPLEN-${created.length}`,
                oldValue: 'LOW_BIN_STOCK',
                newValue: created.map((c) => c.taskNo).join(', '),
              })
            : db.auditLogs,
        },
        message:
          created.length > 0
            ? `Generated ${created.length} automatic replenishment Warehouse Task(s).`
            : 'All configured picking/staging bins are above minimum stock levels.',
        result: created,
      };
    }

    case 'upsertDispensingBooth': {
      requireWmPriv(user, 'wm', 'edit', ForbiddenError);
      const boothCode = String(payload.boothCode || '').trim().toUpperCase();
      const boothName = String(payload.boothName || '').trim();
      if (!boothCode || !boothName) throw new BadRequestError('Booth code and name are required.');
      const list = db.dispensingBooths ?? [];
      const existing = list.find((b) => b.organisation_id === orgId && b.boothCode === boothCode);
      const next: DispensingBooth = {
        id: existing?.id ?? makeId('bth'),
        organisation_id: orgId,
        boothCode,
        boothName,
        warehouseCode: String(payload.warehouseCode || existing?.warehouseCode || 'WH01'),
        tempMinC: Number(payload.tempMinC ?? existing?.tempMinC ?? 18),
        tempMaxC: Number(payload.tempMaxC ?? existing?.tempMaxC ?? 24),
        rhMinPct: Number(payload.rhMinPct ?? existing?.rhMinPct ?? 35),
        rhMaxPct: Number(payload.rhMaxPct ?? existing?.rhMaxPct ?? 55),
        rlafStatus: (payload.rlafStatus || existing?.rlafStatus || 'OK') as DispensingBooth['rlafStatus'],
        cleaningStatus: (payload.cleaningStatus || existing?.cleaningStatus || 'CLEANED') as DispensingBooth['cleaningStatus'],
        calibrationStatus: (payload.calibrationStatus || existing?.calibrationStatus || 'VALID') as DispensingBooth['calibrationStatus'],
        previousMaterial: payload.previousMaterial ?? existing?.previousMaterial,
        currentMaterial: payload.currentMaterial ?? existing?.currentMaterial,
        currentProcessOrder: payload.currentProcessOrder ?? existing?.currentProcessOrder,
        lineClearanceStatus: existing?.lineClearanceStatus ?? 'PENDING',
        status: (payload.status || existing?.status || 'AVAILABLE') as DispensingBooth['status'],
        updatedAt: nowIso,
      };
      return {
        db: {
          ...db,
          dispensingBooths: existing ? list.map((b) => (b.id === existing.id ? next : b)) : [next, ...list],
        },
        message: `Dispensing booth ${boothCode} saved.`,
        result: next,
      };
    }

    case 'recordBoothLineClearance': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const boothCode = String(payload.boothCode || '').trim().toUpperCase();
      const booth = (db.dispensingBooths ?? []).find((b) => b.organisation_id === orgId && b.boothCode === boothCode);
      if (!booth) throw new BadRequestError(`Dispensing booth ${boothCode} not found.`);
      const prevCleared = Boolean(payload.previousMaterialCleared);
      const eqCleaned = Boolean(payload.equipmentCleaned);
      const envOk = Boolean(payload.envWithinLimits);
      const balCal = Boolean(payload.balanceCalibrated);
      const allPassed =
        prevCleared &&
        eqCleaned &&
        envOk &&
        balCal &&
        booth.calibrationStatus !== 'OVERDUE' &&
        booth.cleaningStatus === 'CLEANED';
      const clearance: BoothLineClearance = {
        id: makeId('lc'),
        organisation_id: orgId,
        boothCode,
        processOrderNo: String(payload.processOrderNo || 'PRO-GENERAL').trim(),
        previousMaterialCleared: prevCleared,
        equipmentCleaned: eqCleaned,
        envWithinLimits: envOk,
        balanceCalibrated: balCal,
        tempC: Number.isFinite(Number(payload.tempC)) ? Number(payload.tempC) : undefined,
        rhPct: Number.isFinite(Number(payload.rhPct)) ? Number(payload.rhPct) : undefined,
        operatorName: user.name,
        supervisorName: payload.supervisorName ? String(payload.supervisorName) : undefined,
        status: allPassed ? 'CLEARED' : 'BLOCKED',
        remarks: payload.remarks ? String(payload.remarks).trim() : undefined,
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          boothLineClearances: [clearance, ...(db.boothLineClearances ?? [])],
          dispensingBooths: (db.dispensingBooths ?? []).map((b) =>
            b.id === booth.id
              ? {
                  ...b,
                  lineClearanceStatus: clearance.status,
                  currentProcessOrder: allPassed ? clearance.processOrderNo : b.currentProcessOrder,
                  status: allPassed ? 'IN_USE' : 'BLOCKED',
                  updatedAt: nowIso,
                }
              : b
          ),
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP WM / GMP',
            action: allPassed ? 'APPROVE' : 'REJECT',
            recordRef: boothCode,
            oldValue: booth.lineClearanceStatus,
            newValue: `${clearance.status} for ${clearance.processOrderNo}`,
          }),
        },
        message: allPassed
          ? `Line clearance CLEARED for ${boothCode} (${clearance.processOrderNo}).`
          : `Line clearance BLOCKED for ${boothCode} — complete mandatory GMP checks before dispensing.`,
        result: clearance,
      };
    }

    case 'logTempRhReading': {
      requireWmPriv(user, 'wm', 'add', ForbiddenError);
      const storageTypeCode = String(payload.storageTypeCode || '').trim().toUpperCase();
      const tempC = Number(payload.tempC);
      const rhPct = Number(payload.rhPct);
      if (!storageTypeCode || !Number.isFinite(tempC) || !Number.isFinite(rhPct)) {
        throw new BadRequestError('Storage type, temperature (°C), and relative humidity (%) are required.');
      }
      const st = (db.wmStorageTypes ?? []).find((s) => s.organisation_id === orgId && s.code === storageTypeCode);
      const isTempExc = st ? tempC < st.tempMinC || tempC > st.tempMaxC : tempC > 25 || tempC < 15;
      const isRhExc = st ? rhPct < st.rhMinPct || rhPct > st.rhMaxPct : rhPct > 65 || rhPct < 30;
      const isExcursion = isTempExc || isRhExc;
      const excursionDetail = isExcursion
        ? `Measured ${tempC}°C / ${rhPct}% RH outside limit (${st ? `${st.tempMinC}-${st.tempMaxC}°C, ${st.rhMinPct}-${st.rhMaxPct}% RH` : '15-25°C, 30-65% RH'}).`
        : undefined;
      const applyHold = isExcursion && Boolean(payload.applyHoldOnExcursion);

      const reading: TempRhReading = {
        id: makeId('trh'),
        organisation_id: orgId,
        storageTypeCode,
        tempC,
        rhPct,
        isExcursion,
        excursionDetail,
        holdApplied: applyHold,
        recordedBy: user.name,
        recordedAt: nowIso,
      };
      const newExc: WmExceptionEvent[] = isExcursion
        ? [
            {
              id: makeId('wexc'),
              organisation_id: orgId,
              exceptionType: 'TEMP_RH_EXCURSION',
              severity: 'HIGH',
              referenceDoc: storageTypeCode,
              message: `${storageTypeCode}: ${excursionDetail}`,
              status: 'OPEN',
              createdAt: nowIso,
            },
          ]
        : [];
      const nextBatches = applyHold
        ? db.stockBatches.map((b) =>
            b.organisation_id === orgId && b.rackZone === storageTypeCode && b.qcStatus === 'UNRESTRICTED_USE'
              ? { ...b, qcStatus: 'QUALITY_HOLD' as const }
              : b
          )
        : db.stockBatches;
      return {
        db: {
          ...db,
          tempRhLogs: [reading, ...(db.tempRhLogs ?? [])],
          wmExceptions: [...newExc, ...(db.wmExceptions ?? [])],
          stockBatches: nextBatches,
          auditLogs: isExcursion
            ? appendServerAudit(db, user, orgId, {
                module: 'SAP WM / EHS',
                action: 'AUTOMATION',
                recordRef: storageTypeCode,
                oldValue: 'IN_SPEC',
                newValue: `${excursionDetail}${applyHold ? ' (STOCK_HOLD_APPLIED)' : ''}`,
              })
            : db.auditLogs,
        },
        message: isExcursion
          ? `EXCURSION detected in ${storageTypeCode}: ${excursionDetail}`
          : `Environmental reading logged for ${storageTypeCode}: ${tempC}°C / ${rhPct}% RH (OK).`,
        result: reading,
      };
    }

    case 'initiateBatchRecall': {
      requireWmPriv(user, 'qm', 'approve', ForbiddenError);
      const batchNumber = String(payload.batchNumber || '').trim();
      const reason = String(payload.reason || '').trim();
      if (!batchNumber || !reason) throw new BadRequestError('Batch number and recall reason are required.');
      const severity = (['CLASS_I', 'CLASS_II', 'CLASS_III'].includes(payload.severity)
        ? payload.severity
        : 'CLASS_I') as BatchRecallRecord['severity'];

      const matching = db.stockBatches.filter(
        (b) => b.organisation_id === orgId && b.batchNumber.toLowerCase() === batchNumber.toLowerCase()
      );
      if (matching.length === 0) throw new BadRequestError(`No stock batch found for ${batchNumber}.`);
      const blockedQty = matching.reduce((s, b) => s + Number(b.qty || 0), 0);
      const recallNo = `RCL-${new Date().getFullYear()}-${String((db.batchRecalls ?? []).length + 1).padStart(4, '0')}`;

      const recallRec: BatchRecallRecord = {
        id: makeId('rcl'),
        organisation_id: orgId,
        recallNo,
        materialCode: matching[0].materialCode,
        batchNumber: matching[0].batchNumber,
        reason,
        severity,
        status: 'ACTIVE_HOLD',
        blockedBatches: matching.length,
        blockedQty: Math.round(blockedQty * 100) / 100,
        initiatedBy: user.name,
        signatureId: payload.signatureId ? String(payload.signatureId) : undefined,
        createdAt: nowIso,
      };
      const nextBatches = db.stockBatches.map((b) =>
        b.organisation_id === orgId && b.batchNumber.toLowerCase() === batchNumber.toLowerCase()
          ? { ...b, qcStatus: 'BLOCKED' as const }
          : b
      );
      const nextSus = (db.storageUnits ?? []).map((s) =>
        s.organisation_id === orgId && s.batchNumber.toLowerCase() === batchNumber.toLowerCase()
          ? { ...s, qcStatus: 'BLOCKED' as const, status: 'RECALLED' as const }
          : s
      );
      const exc: WmExceptionEvent = {
        id: makeId('wexc'),
        organisation_id: orgId,
        exceptionType: 'BATCH_RECALL',
        severity: 'HIGH',
        referenceDoc: recallNo,
        materialCode: matching[0].materialCode,
        batchNumber: matching[0].batchNumber,
        message: `${severity} Recall ${recallNo}: ${blockedQty} ${matching[0].uom} blocked across ${matching.length} record(s). ${reason}`,
        status: 'OPEN',
        createdAt: nowIso,
      };
      return {
        db: {
          ...db,
          stockBatches: nextBatches,
          storageUnits: nextSus,
          batchRecalls: [recallRec, ...(db.batchRecalls ?? [])],
          wmExceptions: [exc, ...(db.wmExceptions ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'SAP QM / WM Recall',
            action: 'APPROVE',
            recordRef: recallNo,
            oldValue: matching[0].qcStatus,
            newValue: `BLOCKED (${severity} · ${blockedQty} ${matching[0].uom}) · ${reason}`,
          }),
        },
        message: `Batch recall ${recallNo} initiated — ${blockedQty} ${matching[0].uom} blocked across warehouse.`,
        result: recallRec,
      };
    }

    case 'appendElectronicSignature': {
      // Called internally ONLY from server routes AFTER verifySecret(password, user.passwordHash)
      const meaning = (payload.meaning || 'APPROVED') as SignatureMeaning;
      const proof = createFormalSignatureProof({
        organisationId: orgId,
        userId: user.id,
        userName: user.name,
        userRole: user.roleTitle,
        recordId: String(payload.recordId),
        recordRef: String(payload.recordRef || payload.recordId),
        moduleKey: String(payload.moduleKey || 'wm'),
        documentVersion: String(payload.documentVersion || '1.0'),
        meaning,
        documentSnapshot: payload.documentSnapshot ?? { recordId: payload.recordId, recordRef: payload.recordRef },
        reasonForChange: String(payload.reason || ''),
      });
      const rec: ElectronicSignatureRecord = {
        id: makeId('esg'),
        signatureId: proof.signatureId,
        organisation_id: orgId,
        moduleKey: String(payload.moduleKey || 'wm'),
        recordId: String(payload.recordId),
        recordRef: String(payload.recordRef || payload.recordId),
        meaning,
        reason: payload.reason ? String(payload.reason) : undefined,
        signerUserId: user.id,
        signerName: user.name,
        signerRole: user.roleTitle,
        documentHashSha256: proof.documentHashSha256,
        signatureDigest: proof.signatureDigest,
        signingKeyRef: proof.signingKeyRef,
        signedAt: proof.signedAt,
      };
      return {
        db: {
          ...db,
          electronicSignatures: [rec, ...(db.electronicSignatures ?? [])],
          auditLogs: appendServerAudit(db, user, orgId, {
            module: 'GMP E-Signature',
            action: 'APPROVE',
            recordRef: rec.recordRef,
            oldValue: 'UNSIGNED',
            newValue: `SIGNED (${meaning}) · Sig ${rec.signatureId} · SHA256:${rec.documentHashSha256.slice(0, 12)}`,
            cfrPart11Meaning: meaning,
            reasonForChange: rec.reason,
          }),
        },
        message: `Cryptographic e-signature recorded (${rec.signatureId}).`,
        result: rec,
      };
    }

    default:
      return null;
  }
}
