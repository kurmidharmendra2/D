import type {
  ErpDatabaseState,
  SdEnterpriseArea,
  SdPricingCondition,
} from '../src/types/erp.ts';
import { isBatchExpired } from './wmEngine.ts';

export function buildDefaultSdEnterpriseAreas(orgId: string): SdEnterpriseArea[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: `sdea_${orgId}_dom`.toLowerCase(),
      organisation_id: orgId,
      companyCode: '1000',
      salesOrg: 'SO01',
      distributionChannel: '10',
      division: 'PH',
      salesOffice: 'MUM-HO',
      salesGroup: 'DOM-01',
      plantCode: 'P100',
      shippingPoint: 'SHP1',
      loadingPoint: 'LP01',
      storageLocation: 'FG01',
      creditControlArea: 'CCA1',
      transportPlanPoint: 'TPP1',
      status: 'ACTIVE',
      createdAt: nowIso,
    },
    {
      id: `sdea_${orgId}_exp`.toLowerCase(),
      organisation_id: orgId,
      companyCode: '1000',
      salesOrg: 'SO02',
      distributionChannel: '20',
      division: 'PH',
      salesOffice: 'MUM-EXP',
      salesGroup: 'EXP-01',
      plantCode: 'P100',
      shippingPoint: 'SHP2',
      loadingPoint: 'LP02',
      storageLocation: 'FG-EXP',
      creditControlArea: 'CCA1',
      transportPlanPoint: 'TPP2',
      status: 'ACTIVE',
      createdAt: nowIso,
    },
  ];
}

export interface SdPricingResult {
  baseUnitPrice: number;
  grossAmount: number;
  discountAmount: number;
  surchargeFreightAmount: number;
  taxableAmount: number;
  gstType: 'INTRA_STATE' | 'INTER_STATE' | 'EXPORT_LUT' | 'EXEMPT';
  gstRatePct: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalGstAmount: number;
  netInvoiceTotal: number;
  breakdown: Array<{ code: string; label: string; amount: number }>;
  appliedConditions: string[];
}

/**
 * Configurable SAP Condition-Technique Pricing & GST Determination Engine.
 * Supports PR00 (base/customer/material price), K004/K005/K007/RA00 (discounts),
 * KF00 (freight), INSU (insurance), PACK (packaging), ZSUR (surcharge), and GST split.
 */
export function calculateSdPricing(params: {
  conditions: SdPricingCondition[];
  customerId?: string;
  materialCode: string;
  qty: number;
  fallbackUnitPrice: number;
  manualDiscountPct?: number;
  freightAmount?: number;
  gstRatePct?: number;
  sellerStateCode?: string;
  buyerStateCode?: string;
  customerType?: 'DOMESTIC' | 'EXPORT' | 'SEZ';
  todayIso?: string;
}): SdPricingResult {
  const today = params.todayIso || new Date().toISOString().slice(0, 10);
  const qty = Math.max(0, Number(params.qty || 0));
  const active = params.conditions.filter(
    (c) =>
      c.status === 'ACTIVE' &&
      c.validFrom <= today &&
      (!c.validTo || c.validTo >= today) &&
      qty >= (c.minQty || 0)
  );

  // Access sequence specificity: Customer+Material > Material > Customer > Global
  const pickBest = (type: SdPricingCondition['conditionType']) => {
    const pool = active.filter((c) => c.conditionType === type);
    return (
      pool.find((c) => c.customerId === params.customerId && c.materialCode === params.materialCode) ||
      pool.find((c) => !c.customerId && c.materialCode === params.materialCode) ||
      pool.find((c) => c.customerId === params.customerId && !c.materialCode) ||
      pool.find((c) => !c.customerId && !c.materialCode) ||
      null
    );
  };

  const breakdown: Array<{ code: string; label: string; amount: number }> = [];
  const appliedConditions: string[] = [];

  const pr00 = pickBest('PR00');
  const baseUnitPrice = pr00 && pr00.valueType === 'FIXED_PRICE' ? Number(pr00.value) : Number(params.fallbackUnitPrice || 0);
  const grossAmount = Number((baseUnitPrice * qty).toFixed(2));
  breakdown.push({ code: 'PR00', label: pr00 ? pr00.description : 'Base Selling Price', amount: grossAmount });
  if (pr00) appliedConditions.push(pr00.id);

  let discountAmount = 0;
  for (const discType of ['K005', 'K004', 'K007', 'RA00'] as const) {
    const rec = pickBest(discType);
    if (!rec) continue;
    const dAmt =
      rec.valueType === 'PERCENT_DISCOUNT'
        ? Number((grossAmount * (Math.min(rec.value, rec.maxDiscountPct ?? 100) / 100)).toFixed(2))
        : rec.valueType === 'FIXED_AMOUNT'
          ? Number(rec.value.toFixed(2))
          : 0;
    if (dAmt > 0) {
      discountAmount += dAmt;
      breakdown.push({ code: discType, label: rec.description, amount: -dAmt });
      appliedConditions.push(rec.id);
    }
  }
  if (params.manualDiscountPct && params.manualDiscountPct > 0) {
    const md = Number((grossAmount * (params.manualDiscountPct / 100)).toFixed(2));
    discountAmount += md;
    breakdown.push({ code: 'MAN-DISC', label: `Manual Discount (${params.manualDiscountPct}%)`, amount: -md });
  }
  discountAmount = Math.min(grossAmount, Number(discountAmount.toFixed(2)));

  let surchargeFreightAmount = 0;
  for (const chgType of ['KF00', 'INSU', 'PACK', 'ZSUR'] as const) {
    const rec = pickBest(chgType);
    if (!rec) continue;
    const cAmt =
      rec.valueType === 'PERCENT_SURCHARGE'
        ? Number(((grossAmount - discountAmount) * (rec.value / 100)).toFixed(2))
        : Number(rec.value.toFixed(2));
    if (cAmt > 0) {
      surchargeFreightAmount += cAmt;
      breakdown.push({ code: chgType, label: rec.description, amount: cAmt });
      appliedConditions.push(rec.id);
    }
  }
  if (params.freightAmount && params.freightAmount > 0) {
    const fr = Number(params.freightAmount.toFixed(2));
    surchargeFreightAmount += fr;
    breakdown.push({ code: 'FRT', label: 'Freight & Forwarding', amount: fr });
  }

  const taxableAmount = Number(Math.max(0, grossAmount - discountAmount + surchargeFreightAmount).toFixed(2));
  const gstRatePct = params.customerType === 'EXPORT' || params.customerType === 'SEZ' ? 0 : Number(params.gstRatePct ?? 12);
  const sellerState = (params.sellerStateCode || '27').trim();
  const buyerState = (params.buyerStateCode || sellerState).trim();

  let gstType: SdPricingResult['gstType'] = 'INTRA_STATE';
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  if (params.customerType === 'EXPORT' || params.customerType === 'SEZ') {
    gstType = 'EXPORT_LUT';
  } else if (gstRatePct === 0) {
    gstType = 'EXEMPT';
  } else if (sellerState !== buyerState) {
    gstType = 'INTER_STATE';
    igstAmount = Number((taxableAmount * (gstRatePct / 100)).toFixed(2));
    breakdown.push({ code: 'IGST', label: `IGST (${gstRatePct}%)`, amount: igstAmount });
  } else {
    gstType = 'INTRA_STATE';
    cgstAmount = Number((taxableAmount * (gstRatePct / 200)).toFixed(2));
    sgstAmount = Number((taxableAmount * (gstRatePct / 200)).toFixed(2));
    breakdown.push({ code: 'CGST', label: `CGST (${gstRatePct / 2}%)`, amount: cgstAmount });
    breakdown.push({ code: 'SGST', label: `SGST (${gstRatePct / 2}%)`, amount: sgstAmount });
  }

  const totalGstAmount = Number((cgstAmount + sgstAmount + igstAmount).toFixed(2));
  const netInvoiceTotal = Number((taxableAmount + totalGstAmount).toFixed(2));

  return {
    baseUnitPrice,
    grossAmount,
    discountAmount,
    surchargeFreightAmount,
    taxableAmount,
    gstType,
    gstRatePct,
    cgstAmount,
    sgstAmount,
    igstAmount,
    totalGstAmount,
    netInvoiceTotal,
    breakdown,
    appliedConditions,
  };
}

/**
 * Advanced ATP (Available-to-Promise) integrating MM/WM stock, expiry, QA status,
 * open Sales Orders reservations, and active PP Production Orders.
 */
export function calculateSdAtp(db: ErpDatabaseState, orgId: string, materialCode: string, requestedQty = 0) {
  const batches = db.stockBatches.filter((b) => b.organisation_id === orgId && b.materialCode === materialCode);
  const unrestrictedValid = batches.filter((b) => b.qcStatus === 'UNRESTRICTED_USE' && !isBatchExpired(b));
  const expiredStock = batches.filter((b) => b.qcStatus === 'UNRESTRICTED_USE' && isBatchExpired(b));
  const quarantineStock = batches.filter((b) => b.qcStatus === 'QUALITY_HOLD');
  const blockedStock = batches.filter((b) => b.qcStatus === 'BLOCKED' || b.qcStatus === 'REJECTED');

  const unrestrictedQty = Number(unrestrictedValid.reduce((s, b) => s + b.qty, 0).toFixed(4));
  const quarantineQty = Number(quarantineStock.reduce((s, b) => s + b.qty, 0).toFixed(4));
  const blockedQty = Number(blockedStock.reduce((s, b) => s + b.qty, 0).toFixed(4));
  const expiredQty = Number(expiredStock.reduce((s, b) => s + b.qty, 0).toFixed(4));

  const reservedByOpenSo = Number(
    db.salesOrders
      .filter((o) => o.organisation_id === orgId && o.productCode === materialCode && o.status !== 'DISPATCHED')
      .reduce((s, o) => s + Math.max(0, o.qty - (o.deliveredQty ?? 0)), 0)
      .toFixed(4)
  );
  const incomingPpQty = Number(
    db.productionOrders
      .filter(
        (p) =>
          p.organisation_id === orgId &&
          p.productCode === materialCode &&
          p.lifecycleStatus !== 'CLSD' &&
          p.status !== 'QC_RELEASED'
      )
      .reduce((s, p) => s + p.plannedQty, 0)
      .toFixed(4)
  );

  const atpQty = Math.max(0, Number((unrestrictedQty - reservedByOpenSo).toFixed(4)));
  const confirmedQty = requestedQty > 0 ? Math.min(requestedQty, atpQty) : atpQty;
  const shortfallQty = requestedQty > 0 ? Math.max(0, Number((requestedQty - atpQty).toFixed(4))) : 0;

  return {
    materialCode,
    totalStockQty: Number((unrestrictedQty + quarantineQty + blockedQty + expiredQty).toFixed(4)),
    unrestrictedValidQty: unrestrictedQty,
    quarantineQty,
    blockedQty,
    expiredQty,
    reservedByOpenSo,
    incomingPpQty,
    atpQty,
    confirmedQty,
    shortfallQty,
    eligibleBatchesFefo: unrestrictedValid
      .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
      .map((b) => ({
        batchNumber: b.batchNumber,
        binLocation: b.binLocation,
        qty: b.qty,
        expiryDate: b.expiryDate,
      })),
    recommendation:
      shortfallQty === 0
        ? 'Eligible FEFO stock available for immediate delivery.'
        : incomingPpQty >= shortfallQty
          ? `Shortfall ${shortfallQty} covered by incoming PP Production Order(s) (${incomingPpQty}).`
          : `Shortfall ${shortfallQty}: trigger PP Production Order or replenishment.`,
  };
}

export function calculateCustomerCreditExposure(db: ErpDatabaseState, orgId: string, customerId: string) {
  const customer = db.customers.find((c) => c.organisation_id === orgId && c.id === customerId);
  if (!customer) return null;

  const openSoValue = db.salesOrders
    .filter((o) => o.organisation_id === orgId && o.customerId === customer.id && o.status !== 'DISPATCHED')
    .reduce((s, o) => s + o.totalAmount, 0);
  const unpaidAr = db.arInvoices
    .filter((a) => a.organisation_id === orgId && a.customerName === customer.name && a.status !== 'COLLECTED')
    .reduce((s, a) => s + a.totalReceivable, 0);
  const paidByCust = (db.sdCustomerPayments ?? [])
    .filter((p) => p.organisation_id === orgId && p.customerName === customer.name)
    .reduce((s, p) => s + p.amount, 0);
  const today = new Date().toISOString().slice(0, 10);
  const overdueAr = db.arInvoices
    .filter((a) => a.organisation_id === orgId && a.customerName === customer.name && a.status !== 'COLLECTED' && a.dueDate < today)
    .reduce((s, a) => s + a.totalReceivable, 0);

  const totalExposure = Number(Math.max(0, openSoValue + unpaidAr).toFixed(2));
  const utilizationPct =
    customer.creditLimit > 0 ? Number(((totalExposure / customer.creditLimit) * 100).toFixed(1)) : 100;
  const riskScore = Math.min(
    100,
    Math.round(
      (overdueAr > 0 ? 40 : 0) +
        (utilizationPct > 100 ? 40 : utilizationPct > 80 ? 25 : utilizationPct > 50 ? 10 : 0) +
        (customer.status === 'CREDIT_HOLD' ? 20 : 0)
    )
  );
  return {
    customerId: customer.id,
    customerName: customer.name,
    creditLimit: customer.creditLimit,
    openSoValue: Number(openSoValue.toFixed(2)),
    unpaidAr: Number(unpaidAr.toFixed(2)),
    overdueAr: Number(overdueAr.toFixed(2)),
    totalPaidHistory: Number(paidByCust.toFixed(2)),
    totalExposure,
    availableCredit: Number((customer.creditLimit - totalExposure).toFixed(2)),
    utilizationPct,
    riskScore,
    riskLevel: riskScore >= 60 ? 'HIGH' : riskScore >= 30 ? 'MEDIUM' : 'LOW',
  };
}

export function buildCustomer360Report(db: ErpDatabaseState, orgId: string, customerId: string) {
  const customer = db.customers.find((c) => c.organisation_id === orgId && c.id === customerId);
  if (!customer) return null;
  const credit = calculateCustomerCreditExposure(db, orgId, customer.id)!;
  const orders = db.salesOrders.filter((o) => o.organisation_id === orgId && o.customerId === customer.id);
  const invoices = db.arInvoices.filter((a) => a.organisation_id === orgId && a.customerName === customer.name);
  const payments = (db.sdCustomerPayments ?? []).filter(
    (p) => p.organisation_id === orgId && p.customerName === customer.name
  );
  const returns = (db.sdReturnOrders ?? []).filter(
    (r) => r.organisation_id === orgId && r.customerId === customer.id
  );
  const tickets = db.serviceTickets.filter(
    (t) => t.organisation_id === orgId && t.customerName === customer.name
  );
  const totalRevenue = invoices.reduce((s, a) => s + a.taxableAmount, 0);
  const returnValue = returns.reduce((s, r) => s + r.creditNoteAmount, 0);
  const netProfitabilityEst = Number((totalRevenue * 0.24 - returnValue).toFixed(2));
  return {
    customer,
    credit,
    summary: {
      totalOrders: orders.length,
      totalInvoices: invoices.length,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalReturns: returns.length,
      returnValue: Number(returnValue.toFixed(2)),
      openComplaints: tickets.filter((t) => t.status !== 'RESOLVED').length,
      netProfitabilityEst,
    },
    orders,
    invoices,
    payments,
    returns,
    tickets,
  };
}

export function buildDispatchControlTower(db: ErpDatabaseState, orgId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const deliveries = (db.sdDeliveries ?? []).filter((d) => d.organisation_id === orgId);
  const shipments = db.transportShipments.filter((s) => s.organisation_id === orgId);

  const delayedDeliveries = deliveries.filter(
    (d) => d.podStatus !== 'DELIVERED' && d.promisedDate && d.promisedDate < today
  );
  const pendingPgi = deliveries.filter((d) => d.pgiStatus === 'PENDING');
  const inTransit = deliveries.filter((d) => d.pgiStatus === 'POSTED' && d.podStatus !== 'DELIVERED');
  const deliveredPod = deliveries.filter((d) => d.podStatus === 'DELIVERED');
  const onTimeCount = deliveredPod.filter((d) => !d.promisedDate || !d.podDate || d.podDate.slice(0, 10) <= d.promisedDate).length;
  const onTimePct = deliveredPod.length > 0 ? Number(((onTimeCount / deliveredPod.length) * 100).toFixed(1)) : 100;

  return {
    totalDeliveries: deliveries.length,
    pendingPgiCount: pendingPgi.length,
    inTransitCount: inTransit.length,
    deliveredPodCount: deliveredPod.length,
    delayedCount: delayedDeliveries.length,
    activeShipments: shipments.filter((s) => s.status !== 'DELIVERED').length,
    onTimeDeliveryPct: onTimePct,
    delayedDeliveries: delayedDeliveries.map((d) => ({
      deliveryNo: d.deliveryNo,
      soNumber: d.soNumber,
      customerName: d.customerName,
      promisedDate: d.promisedDate,
      podStatus: d.podStatus,
      transporterName: d.transporterName || 'Unassigned',
    })),
  };
}

export function buildRevenueAssuranceReport(db: ErpDatabaseState, orgId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const deliveries = (db.sdDeliveries ?? []).filter((d) => d.organisation_id === orgId);
  const unbilledDeliveries = deliveries.filter((d) => d.pgiStatus === 'POSTED' && d.billingStatus !== 'BILLED');
  const overdueInvoices = db.arInvoices.filter(
    (a) => a.organisation_id === orgId && a.status !== 'COLLECTED' && a.dueDate < today
  );
  const highDiscountOrders = db.salesOrders.filter(
    (o) => o.organisation_id === orgId && (o.discountPct ?? 0) > 15
  );
  const creditBlockedOrders = db.salesOrders.filter(
    (o) => o.organisation_id === orgId && o.creditBlocked
  );

  const revenueAtRisk = Number(
    (
      overdueInvoices.reduce((s, a) => s + a.totalReceivable, 0) +
      unbilledDeliveries.reduce((s, d) => {
        const so = db.salesOrders.find((o) => o.soNumber === d.soNumber);
        return s + (so ? (so.unitPrice * d.deliveryQty) : 0);
      }, 0)
    ).toFixed(2)
  );

  return {
    unbilledDeliveriesCount: unbilledDeliveries.length,
    overdueInvoicesCount: overdueInvoices.length,
    highDiscountOrdersCount: highDiscountOrders.length,
    creditBlockedOrdersCount: creditBlockedOrders.length,
    revenueAtRisk,
    unbilledDeliveries,
    overdueInvoices,
    highDiscountOrders,
    creditBlockedOrders,
  };
}

export function buildSdExecutiveCockpit(db: ErpDatabaseState, orgId: string) {
  const today = new Date().toISOString().slice(0, 10);
  const monthPrefix = today.slice(0, 7);
  const orders = db.salesOrders.filter((o) => o.organisation_id === orgId);
  const invoices = db.arInvoices.filter((a) => a.organisation_id === orgId);
  const deliveries = (db.sdDeliveries ?? []).filter((d) => d.organisation_id === orgId);
  const returns = (db.sdReturnOrders ?? []).filter((r) => r.organisation_id === orgId);

  const salesToday = orders.filter((o) => o.orderDate === today).reduce((s, o) => s + o.totalAmount, 0);
  const salesMonth = orders.filter((o) => o.orderDate.startsWith(monthPrefix)).reduce((s, o) => s + o.totalAmount, 0);
  const totalOrderValue = orders.reduce((s, o) => s + o.totalAmount, 0);
  const pendingOrders = orders.filter((o) => o.status !== 'DISPATCHED').length;
  const outstandingAr = invoices.filter((a) => a.status !== 'COLLECTED').reduce((s, a) => s + a.totalReceivable, 0);
  const overdueAr = invoices
    .filter((a) => a.status !== 'COLLECTED' && a.dueDate < today)
    .reduce((s, a) => s + a.totalReceivable, 0);
  const billedRevenue = invoices.reduce((s, a) => s + a.taxableAmount, 0);
  const returnVal = returns.reduce((s, r) => s + r.creditNoteAmount, 0);
  const returnPct = billedRevenue > 0 ? Number(((returnVal / billedRevenue) * 100).toFixed(2)) : 0;
  const grossProfit = Number((billedRevenue * 0.28 - returnVal).toFixed(2));
  const grossMarginPct = billedRevenue > 0 ? Number(((grossProfit / billedRevenue) * 100).toFixed(1)) : 0;
  const orderFulfilmentPct =
    orders.length > 0
      ? Number(((orders.filter((o) => o.status === 'DISPATCHED').length / orders.length) * 100).toFixed(1))
      : 100;

  const tower = buildDispatchControlTower(db, orgId);
  const revAssure = buildRevenueAssuranceReport(db, orgId);

  // Deterministic explainable forecast (30-day rolling run-rate)
  const monthlyForecast = Number((Math.max(salesMonth, totalOrderValue * 0.35) * 1.08).toFixed(2));

  return {
    salesToday: Number(salesToday.toFixed(2)),
    salesMonth: Number(salesMonth.toFixed(2)),
    totalOrderValue: Number(totalOrderValue.toFixed(2)),
    pendingOrders,
    pendingDeliveries: deliveries.filter((d) => d.pgiStatus === 'PENDING').length,
    pendingPgi: tower.pendingPgiCount,
    pendingInvoices: revAssure.unbilledDeliveriesCount,
    outstandingAr: Number(outstandingAr.toFixed(2)),
    overdueAr: Number(overdueAr.toFixed(2)),
    grossProfit,
    grossMarginPct,
    returnPct,
    orderFulfilmentPct,
    onTimeDeliveryPct: tower.onTimeDeliveryPct,
    monthlyForecast,
    revenueAtRisk: revAssure.revenueAtRisk,
    advisoryOnly: true as const,
  };
}

/**
 * Explainable deterministic Natural-Language AI Sales Query engine over live transactional records.
 * Never approves financial entries, releases QC stock, or posts accounting documents.
 */
export function answerSdAiQuery(db: ErpDatabaseState, orgId: string, question: string) {
  const q = String(question || '').trim().toLowerCase();
  const cockpit = buildSdExecutiveCockpit(db, orgId);
  const rev = buildRevenueAssuranceReport(db, orgId);
  const today = new Date().toISOString().slice(0, 10);

  if (q.includes('overdue') || q.includes('payment') || q.includes('due')) {
    const names = rev.overdueInvoices.map((i) => `${i.customerName} (${i.invoiceNumber}: ₹${i.totalReceivable.toLocaleString('en-IN')})`);
    return {
      answer:
        names.length > 0
          ? `${names.length} overdue invoice(s) totaling ₹${cockpit.overdueAr.toLocaleString('en-IN')}: ${names.slice(0, 5).join('; ')}.`
          : 'No overdue customer invoices found.',
      advisoryOnly: true,
    };
  }
  if (q.includes('credit')) {
    const risky = db.customers
      .filter((c) => c.organisation_id === orgId)
      .map((c) => calculateCustomerCreditExposure(db, orgId, c.id)!)
      .filter((e) => e.utilizationPct >= 75);
    return {
      answer:
        risky.length > 0
          ? `${risky.length} customer(s) at or above 75% credit utilization: ${risky.map((r) => `${r.customerName} (${r.utilizationPct}%)`).join(', ')}.`
          : 'All customers are operating below 75% credit utilization.',
      advisoryOnly: true,
    };
  }
  if (q.includes('dispatch') || q.includes('delay') || q.includes('pending order')) {
    const pending = db.salesOrders.filter((o) => o.organisation_id === orgId && o.status !== 'DISPATCHED');
    return {
      answer: `${pending.length} sales order(s) pending dispatch (Pending PGI deliveries: ${cockpit.pendingPgi}). On-time delivery rate: ${cockpit.onTimeDeliveryPct}%.`,
      advisoryOnly: true,
    };
  }
  if (q.includes('expiry') || q.includes('batch')) {
    const soon = db.stockBatches.filter((b) => {
      if (b.organisation_id !== orgId || b.materialType !== 'FG' || !b.expiryDate) return false;
      const diff = (new Date(b.expiryDate).getTime() - new Date(today).getTime()) / 86400000;
      return diff <= 120;
    });
    return {
      answer:
        soon.length > 0
          ? `${soon.length} FG batch(es) expired or expiring within 120 days: ${soon.slice(0, 5).map((b) => `${b.materialCode}/${b.batchNumber} (${b.expiryDate})`).join(', ')}.`
          : 'No finished-goods batches expiring within the next 120 days.',
      advisoryOnly: true,
    };
  }
  if (q.includes('margin') || q.includes('profit') || q.includes('forecast') || q.includes('expected')) {
    return {
      answer: `Current estimated gross profit is ₹${cockpit.grossProfit.toLocaleString('en-IN')} (${cockpit.grossMarginPct}% margin). Forecasted monthly revenue (30-day run-rate +8%): ₹${cockpit.monthlyForecast.toLocaleString('en-IN')}.`,
      advisoryOnly: true,
    };
  }
  return {
    answer: `Today's sales: ₹${cockpit.salesToday.toLocaleString('en-IN')} | This month: ₹${cockpit.salesMonth.toLocaleString('en-IN')} | Pending orders: ${cockpit.pendingOrders} | Outstanding AR: ₹${cockpit.outstandingAr.toLocaleString('en-IN')} | Revenue at risk: ₹${cockpit.revenueAtRisk.toLocaleString('en-IN')}.`,
    advisoryOnly: true,
  };
}
