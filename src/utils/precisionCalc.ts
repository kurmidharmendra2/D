import Decimal from 'decimal.js';

/**
 * Deterministic fixed-decimal precision calculation engine for Dharmendra ERP.
 * Eliminates IEEE-754 floating-point drift across Manufacturing (MFR/BOM),
 * QC (API potency & LOD moisture compensation), Warehouse valuation,
 * Finance (GST/tax breakdowns), and Payroll deductions.
 */
const PrecisionDecimal = Decimal.clone({
  precision: 24,
  rounding: Decimal.ROUND_HALF_UP,
});

export type NumericInput = number | string | Decimal | null | undefined;

function toDec(value: NumericInput): Decimal {
  if (value instanceof Decimal) return value.isFinite() ? value : new PrecisionDecimal(0);
  if (value === null || value === undefined || value === '') return new PrecisionDecimal(0);
  try {
    const cleaned = typeof value === 'string' ? value.trim() : value;
    if (cleaned === '') return new PrecisionDecimal(0);
    const d = new PrecisionDecimal(cleaned);
    return d.isFinite() ? d : new PrecisionDecimal(0);
  } catch {
    return new PrecisionDecimal(0);
  }
}

/** Round deterministically to 4 decimal places (ROUND_HALF_UP). */
export function round4(value: NumericInput): number {
  return Number(toDec(value).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
}

/** Round deterministically to 2 decimal places (ROUND_HALF_UP). */
export function round2(value: NumericInput): number {
  return Number(toDec(value).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2));
}

/** Safe decimal multiplication rounded to 4 decimals. */
export function mul4(a: NumericInput, b: NumericInput): number {
  return round4(toDec(a).mul(toDec(b)));
}

/** Safe decimal division rounded to 4 decimals (returns 0 on divide-by-zero). */
export function div4(a: NumericInput, b: NumericInput): number {
  const denom = toDec(b);
  if (denom.isZero()) return 0;
  return round4(toDec(a).div(denom));
}

/** Safe decimal sum rounded to 4 decimals. */
export function sum4(values: NumericInput[]): number {
  return round4(values.reduce<Decimal>((acc, v) => acc.plus(toDec(v)), new PrecisionDecimal(0)));
}

/** Safe decimal difference (a - b) rounded to 4 decimals. */
export function sub4(a: NumericInput, b: NumericInput): number {
  return round4(toDec(a).minus(toDec(b)));
}

/**
 * Scale an MFR/BOM line quantity from standard batch size to target batch size,
 * optionally applying an explicit overage percentage.
 */
export function scaleMfrQty(
  stdQty: NumericInput,
  stdBatchSize: NumericInput,
  targetBatchSize: NumericInput,
  overagePct: NumericInput = 0,
): number {
  const stdBatch = toDec(stdBatchSize);
  if (stdBatch.isZero()) return 0;
  const base = toDec(stdQty).mul(toDec(targetBatchSize)).div(stdBatch);
  const factor = new PrecisionDecimal(1).plus(toDec(overagePct).div(100));
  return round4(base.mul(factor));
}

/**
 * Pharmaceutical API Potency & Loss-on-Drying (LOD) compensation formula:
 *   Adjusted Qty = (Theoretical Qty * 100 / Assay%) * (100 / (100 - LOD%))
 * Returns exact 4-decimal adjusted quantity plus variance vs theoretical.
 */
export function calcApiPotencyLodQty(
  theoreticalQty: NumericInput,
  assayPercent: NumericInput,
  lodPercent: NumericInput = 0,
): {
  theoreticalQty: number;
  adjustedQty: number;
  potencyFactor: number;
  lodFactor: number;
  varianceQty: number;
  isValid: boolean;
} {
  const theo = toDec(theoreticalQty);
  const assay = toDec(assayPercent);
  const lod = toDec(lodPercent);

  if (assay.lte(0) || lod.gte(100) || lod.lt(0)) {
    return {
      theoreticalQty: round4(theo),
      adjustedQty: round4(theo),
      potencyFactor: 1,
      lodFactor: 1,
      varianceQty: 0,
      isValid: false,
    };
  }

  const hundred = new PrecisionDecimal(100);
  const potencyFactor = hundred.div(assay);
  const lodFactor = hundred.div(hundred.minus(lod));
  const adjusted = theo.mul(potencyFactor).mul(lodFactor);
  const variance = adjusted.minus(theo);

  return {
    theoreticalQty: round4(theo),
    adjustedQty: round4(adjusted),
    potencyFactor: round4(potencyFactor),
    lodFactor: round4(lodFactor),
    varianceQty: round4(variance),
    isValid: true,
  };
}

/**
 * Deterministic GST / Tax breakdown (intra-state CGST+SGST or inter-state IGST).
 * Ensures taxableAmount + taxAmount === totalAmount down to exact precision.
 */
export function calcGstBreakdown(
  qty: NumericInput,
  unitPrice: NumericInput,
  gstRatePercent: NumericInput,
  isInterState = false,
): {
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  totalAmount: number;
  gstRatePercent: number;
} {
  const taxable = toDec(qty).mul(toDec(unitPrice)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const rate = toDec(gstRatePercent);
  const totalTax = taxable.mul(rate).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);

  let cgst = new PrecisionDecimal(0);
  let sgst = new PrecisionDecimal(0);
  let igst = new PrecisionDecimal(0);

  if (isInterState) {
    igst = totalTax;
  } else {
    cgst = totalTax.div(2).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
    // Assign any 0.0001 rounding residual to SGST so cgst + sgst === totalTax strictly
    sgst = totalTax.minus(cgst);
  }

  const total = taxable.plus(totalTax);

  return {
    taxableAmount: round4(taxable),
    cgstAmount: round4(cgst),
    sgstAmount: round4(sgst),
    igstAmount: round4(igst),
    taxAmount: round4(totalTax),
    totalAmount: round4(total),
    gstRatePercent: round4(rate),
  };
}

/**
 * Aggregate an array of line items with exact decimal summation.
 */
export function calcLineTotals(
  items: Array<{ qty: NumericInput; unitPrice: NumericInput; taxRatePercent?: NumericInput }>,
  defaultTaxRate = 18,
  isInterState = false,
): {
  subtotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  taxTotal: number;
  grandTotal: number;
} {
  let subtotal = new PrecisionDecimal(0);
  let cgstTotal = new PrecisionDecimal(0);
  let sgstTotal = new PrecisionDecimal(0);
  let igstTotal = new PrecisionDecimal(0);
  let taxTotal = new PrecisionDecimal(0);

  for (const item of items) {
    const line = calcGstBreakdown(
      item.qty,
      item.unitPrice,
      item.taxRatePercent ?? defaultTaxRate,
      isInterState,
    );
    subtotal = subtotal.plus(line.taxableAmount);
    cgstTotal = cgstTotal.plus(line.cgstAmount);
    sgstTotal = sgstTotal.plus(line.sgstAmount);
    igstTotal = igstTotal.plus(line.igstAmount);
    taxTotal = taxTotal.plus(line.taxAmount);
  }

  return {
    subtotal: round4(subtotal),
    cgstTotal: round4(cgstTotal),
    sgstTotal: round4(sgstTotal),
    igstTotal: round4(igstTotal),
    taxTotal: round4(taxTotal),
    grandTotal: round4(subtotal.plus(taxTotal)),
  };
}

/**
 * Deterministic payroll row calculation with PF, ESI, PT, and TDS deductions.
 */
export function calcPayrollRow(params: {
  baseSalary: NumericInput;
  bonus?: NumericInput;
  overtime?: NumericInput;
  otherDeductions?: NumericInput;
  pfRatePct?: NumericInput;
  esiRatePct?: NumericInput;
  professionalTax?: NumericInput;
  tdsRatePct?: NumericInput;
}): {
  grossPay: number;
  pfDeduction: number;
  esiDeduction: number;
  professionalTax: number;
  tdsDeduction: number;
  totalDeductions: number;
  netPay: number;
} {
  const base = toDec(params.baseSalary);
  const bonus = toDec(params.bonus ?? 0);
  const overtime = toDec(params.overtime ?? 0);
  const otherDed = toDec(params.otherDeductions ?? 0);
  const gross = base.plus(bonus).plus(overtime);

  const pf = base.mul(toDec(params.pfRatePct ?? 12)).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const esi = gross.lte(21000)
    ? gross.mul(toDec(params.esiRatePct ?? 0.75)).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP)
    : new PrecisionDecimal(0);
  const pt = toDec(params.professionalTax ?? (gross.gt(15000) ? 200 : 0)).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const tds = gross.mul(toDec(params.tdsRatePct ?? 0)).div(100).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  const totalDed = pf.plus(esi).plus(pt).plus(tds).plus(otherDed);
  const net = Decimal.max(new PrecisionDecimal(0), gross.minus(totalDed));

  return {
    grossPay: round4(gross),
    pfDeduction: round4(pf),
    esiDeduction: round4(esi),
    professionalTax: round4(pt),
    tdsDeduction: round4(tds),
    totalDeductions: round4(totalDed),
    netPay: round4(net),
  };
}

/** Deterministic inventory valuation (qty * unitCost). */
export function calcStockValue(qty: NumericInput, unitCost: NumericInput): number {
  return round4(toDec(qty).mul(toDec(unitCost)));
}

/** Deterministic numeric variance (actual - expected). */
export function calcVariance(actual: NumericInput, expected: NumericInput): number {
  return round4(toDec(actual).minus(toDec(expected)));
}

/** Check if two numeric values differ beyond an acceptable tolerance (default 0.01). */
export function hasPrecisionDrift(
  recorded: NumericInput,
  expected: NumericInput,
  tolerance = 0.01,
): boolean {
  return toDec(recorded).minus(toDec(expected)).abs().gt(toDec(tolerance));
}
