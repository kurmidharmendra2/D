import type {
  ComputedApiSlot,
  ComputedBomRow,
  FormulaDoc,
  MaterialLotDoc,
  ShortageSummaryRow,
} from '../types/inventory';

export function computeMfrMrp(
  formula: FormulaDoc,
  materials: MaterialLotDoc[]
): {
  computedSlots: ComputedApiSlot[];
  computedRows: ComputedBomRow[];
  partASolidsTotal: {
    stdQty: number;
    actualBatch: number;
    grossOrder: number;
    released: number;
    quarantineOnOrder: number;
    shortExcess: number;
    netPo: number;
  };
  partBSolidsTotal: {
    stdQty: number;
    actualBatch: number;
    grossOrder: number;
    released: number;
    quarantineOnOrder: number;
    shortExcess: number;
    netPo: number;
  };
  grandSolidsTotal: {
    stdQty: number;
    actualBatch: number;
    grossOrder: number;
    released: number;
    quarantineOnOrder: number;
    shortExcess: number;
    netPo: number;
  };
} {
  const scaleFactor =
    formula.standardBatchSize > 0
      ? formula.targetBatchSize / formula.standardBatchSize
      : 1;

  // Aggregate stock by itemCode (plus alternateCode matching)
  const stockMap = new Map<string, { released: number; quarantine: number }>();
  for (const lot of materials) {
    const keys = [lot.itemCode];
    if (lot.alternateCode) keys.push(lot.alternateCode);
    for (const key of keys) {
      const prev = stockMap.get(key) ?? { released: 0, quarantine: 0 };
      stockMap.set(key, {
        released: prev.released + lot.approvedQty,
        quarantine: prev.quarantine + lot.quarantineQty + lot.undertestQty,
      });
    }
  }

  // Build BOM lookup
  const bomByCode = new Map(formula.bomItems.map((b) => [b.rmCode, b]));

  // Compute Multi-API Potency & LOD + Compensating Diluent Adjustments (supports shared diluent across multiple APIs)
  const actualOverrideByCode = new Map<string, number>();
  const diluentAdjTotals = new Map<string, number>();

  const rawSlotCalcs = formula.apiSlots.map((slot) => {
    const apiItem = bomByCode.get(slot.apiRmCode);
    const stdApiQty = (apiItem?.qtyPerStandardBatch ?? 0) * scaleFactor;

    const assay = Math.max(1, Math.min(120, slot.coaAssayPct || 100));
    const lod = Math.max(0, Math.min(50, slot.coaLodPct || 0));
    const effectivePotencyPct = (assay * (100 - lod)) / 100;

    const actualApiQtyToDispense =
      stdApiQty > 0 && effectivePotencyPct > 0
        ? stdApiQty * (100 / effectivePotencyPct)
        : 0;

    const netDiluentAdj = stdApiQty - actualApiQtyToDispense;

    if (apiItem) actualOverrideByCode.set(apiItem.rmCode, actualApiQtyToDispense);
    if (slot.linkedDiluentCode) {
      diluentAdjTotals.set(
        slot.linkedDiluentCode,
        (diluentAdjTotals.get(slot.linkedDiluentCode) ?? 0) + netDiluentAdj
      );
    }

    return {
      slot,
      apiItem,
      effectivePotencyPct,
      stdApiQty,
      actualApiQtyToDispense,
      netDiluentAdj,
    };
  });

  const computedSlots: ComputedApiSlot[] = rawSlotCalcs.map((calc) => {
    const dilItem = bomByCode.get(calc.slot.linkedDiluentCode);
    const stdDilQty = (dilItem?.qtyPerStandardBatch ?? 0) * scaleFactor;
    const totalAdjForDiluent = diluentAdjTotals.get(calc.slot.linkedDiluentCode) ?? 0;
    const adjustedDiluentQtyToDispense = Math.max(0, stdDilQty + totalAdjForDiluent);

    if (dilItem) {
      actualOverrideByCode.set(dilItem.rmCode, adjustedDiluentQtyToDispense);
    }

    return {
      ...calc.slot,
      apiName: calc.apiItem?.description ?? calc.slot.apiRmCode,
      diluentName: dilItem?.description ?? calc.slot.linkedDiluentCode,
      effectivePotencyPct: calc.effectivePotencyPct,
      standardApiQty: calc.stdApiQty,
      actualApiQtyToDispense: calc.actualApiQtyToDispense,
      netDiluentAdj: calc.netDiluentAdj,
      adjustedDiluentQtyToDispense,
    };
  });

  const computedRows: ComputedBomRow[] = formula.bomItems.map((item) => {
    const scaledBase = item.qtyPerStandardBatch * scaleFactor;
    const actualBatchQty = actualOverrideByCode.has(item.rmCode)
      ? (actualOverrideByCode.get(item.rmCode) ?? scaledBase)
      : scaledBase;

    const grossOrderQty = actualBatchQty * (1 + formula.excessMarginPct / 100);
    const stock = stockMap.get(item.rmCode) ?? { released: 0, quarantine: 0 };

    const shortOrExcess = grossOrderQty - stock.released;
    const netPurchaseOrderQty = Math.max(
      0,
      grossOrderQty - stock.released - stock.quarantine
    );

    const qtyPerTabMg = item.qtyPerStandardBatch; // 10 Lac tabs -> 1 KG = 1 mg/tab
    const qtyPer1000TabsG = item.qtyPerStandardBatch; // 10 Lac tabs -> 1 KG = 1 g/1,000 tabs

    return {
      ...item,
      qtyPerTabMg,
      qtyPer1000TabsG,
      actualBatchQty,
      grossOrderQty,
      releasedStockInHand: stock.released,
      quarantineOnOrderStock: stock.quarantine,
      shortOrExcess,
      netPurchaseOrderQty,
    };
  });

  const sumSolids = (rows: ComputedBomRow[]) =>
    rows
      .filter((r) => r.isSolid)
      .reduce(
        (acc, r) => ({
          stdQty: acc.stdQty + r.qtyPerStandardBatch,
          actualBatch: acc.actualBatch + r.actualBatchQty,
          grossOrder: acc.grossOrder + r.grossOrderQty,
          released: acc.released + r.releasedStockInHand,
          quarantineOnOrder: acc.quarantineOnOrder + r.quarantineOnOrderStock,
          shortExcess: acc.shortExcess + r.shortOrExcess,
          netPo: acc.netPo + r.netPurchaseOrderQty,
        }),
        {
          stdQty: 0,
          actualBatch: 0,
          grossOrder: 0,
          released: 0,
          quarantineOnOrder: 0,
          shortExcess: 0,
          netPo: 0,
        }
      );

  const partASolidsTotal = sumSolids(computedRows.filter((r) => r.part === 'A'));
  const partBSolidsTotal = sumSolids(computedRows.filter((r) => r.part === 'B'));
  const grandSolidsTotal = sumSolids(computedRows);

  return {
    computedSlots,
    computedRows,
    partASolidsTotal,
    partBSolidsTotal,
    grandSolidsTotal,
  };
}

export function computeGlobalShortages(
  formulas: FormulaDoc[],
  materials: MaterialLotDoc[],
  monthlyBatchMultiplier: number = 1
): ShortageSummaryRow[] {
  const requirementMap = new Map<
    string,
    {
      itemCode: string;
      name: string;
      uom: 'KG' | 'Ltr' | 'Unit';
      products: Set<string>;
      requiredQty: number;
    }
  >();

  for (const formula of formulas) {
    const { computedRows } = computeMfrMrp(formula, materials);
    for (const row of computedRows) {
      if (row.grossOrderQty <= 0) continue;
      const existing = requirementMap.get(row.rmCode);
      const addedQty = row.grossOrderQty * monthlyBatchMultiplier;
      if (existing) {
        existing.requiredQty += addedQty;
        existing.products.add(formula.productName);
      } else {
        requirementMap.set(row.rmCode, {
          itemCode: row.rmCode,
          name: row.description,
          uom: row.uom,
          products: new Set([formula.productName]),
          requiredQty: addedQty,
        });
      }
    }
  }

  // Also include low-stock materials below reorder level even if not in active formula
  for (const mat of materials) {
    if (!requirementMap.has(mat.itemCode) && mat.approvedQty < mat.reorderLevel) {
      requirementMap.set(mat.itemCode, {
        itemCode: mat.itemCode,
        name: mat.name,
        uom: mat.uom,
        products: new Set(['Safety Stock Replenishment']),
        requiredQty: mat.reorderLevel,
      });
    }
  }

  const results: ShortageSummaryRow[] = [];
  for (const req of requirementMap.values()) {
    const matchingLots = materials.filter(
      (m) => m.itemCode === req.itemCode || m.alternateCode === req.itemCode
    );
    const availableReleasedQty = matchingLots.reduce((s, m) => s + m.approvedQty, 0);
    const quarantineOnOrderQty = matchingLots.reduce(
      (s, m) => s + m.quarantineQty + m.undertestQty,
      0
    );
    const alternateCode = matchingLots.find((m) => m.alternateCode)?.alternateCode ?? '';
    const shortageOrExcess = req.requiredQty - availableReleasedQty;
    const dailyBurn = req.requiredQty / 30;
    const daysOfCover =
      dailyBurn > 0 ? Math.min(365, Math.round(availableReleasedQty / dailyBurn)) : 99;

    results.push({
      itemCode: req.itemCode,
      name: req.name,
      uom: req.uom,
      plannedProducts: Array.from(req.products),
      requiredQty: req.requiredQty,
      availableReleasedQty,
      quarantineOnOrderQty,
      shortageOrExcess,
      alternateCode,
      daysOfCover,
    });
  }

  return results.sort((a, b) => b.shortageOrExcess - a.shortageOrExcess);
}

export function getDaysUntilDate(dateStr: string): number {
  if (!dateStr) return 999;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return 999;
  const diffMs = parsed.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}
