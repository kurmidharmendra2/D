import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import type {
  BmrRecord,
  CalibrationRecord,
  CapaRecord,
  DeviationRecord,
  ModuleKey,
  ProductionOrder,
  QcInspectionLot,
  SopDocument,
  WarehouseStockBatch,
} from '../../types/erp';

/* ============================================================================
 * Dharmendra.ai Studio — Executive Visual Intelligence Deck
 * Semicircle radial health gauge, comparison bars, risk heatmap, alert stack,
 * segmented coverage ring, and multi-batch trend chart.
 * Strictly computed from live ERP records — zero fabricated telemetry.
 * ============================================================================ */

interface ExecutiveAnalyticsDeckProps {
  qcLots: QcInspectionLot[];
  stockBatches: WarehouseStockBatch[];
  deviations: DeviationRecord[];
  capas: CapaRecord[];
  calibrationRecords: CalibrationRecord[];
  sops: SopDocument[];
  bmrs: BmrRecord[];
  productionOrders: ProductionOrder[];
  overdueTrainingCount: number;
  isPharmaOrChem: boolean;
  onNavigateModule: (mod: ModuleKey) => void;
}

function pct(num: number, den: number): number | null {
  if (den <= 0) return null;
  return Math.round((num / den) * 100);
}

/** Polar point on a semicircle centered at (cx, cy) with angle in degrees (180 = left, 0 = right). */
function arcPoint(cx: number, cy: number, r: number, angleDeg: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180;
  return [cx + r * Math.cos(rad), cy - r * Math.sin(rad)];
}

export const ExecutiveAnalyticsDeck: React.FC<ExecutiveAnalyticsDeckProps> = ({
  qcLots,
  stockBatches,
  deviations,
  capas,
  calibrationRecords,
  sops,
  bmrs,
  productionOrders,
  overdueTrainingCount,
  isPharmaOrChem,
  onNavigateModule,
}) => {
  const metrics = useMemo(() => {
    const decidedQc = qcLots.filter((l) => l.status === 'RELEASED' || l.status === 'REJECTED');
    const releasedQc = qcLots.filter((l) => l.status === 'RELEASED').length;
    const pendingQc = qcLots.filter(
      (l) => l.status === 'PENDING_SAMPLING' || l.status === 'IN_TESTING'
    ).length;
    const rejectedQc = qcLots.filter((l) => l.status === 'REJECTED').length;
    const qcReleaseRate = pct(releasedQc, decidedQc.length);

    const paramTotals = { pass: 0, fail: 0, pending: 0 };
    for (const lot of qcLots) {
      for (const p of lot.parameters || []) {
        if (p.passed === true) paramTotals.pass += 1;
        else if (p.passed === false) paramTotals.fail += 1;
        else paramTotals.pending += 1;
      }
    }
    const testedParams = paramTotals.pass + paramTotals.fail;
    const paramPassRate = pct(paramTotals.pass, testedParams);

    const openDevs = deviations.filter((d) => d.status !== 'CLOSED');
    const criticalMajorDevs = openDevs.filter(
      (d) => d.severity === 'CRITICAL' || d.severity === 'MAJOR'
    );
    const minorDevs = openDevs.filter((d) => d.severity === 'MINOR');

    const nowMs = Date.now();
    const openCapas = capas.filter((c) => c.status !== 'VERIFIED_CLOSED');
    const closedCapas = capas.filter((c) => c.status === 'VERIFIED_CLOSED').length;
    const overdueCapas = openCapas.filter(
      (c) => c.dueDate && new Date(c.dueDate).getTime() < nowMs
    );
    const capaClosureRate = pct(closedCapas, capas.length);

    const calPassed = calibrationRecords.filter((c) => c.overallResult === 'PASS').length;
    const calDue = calibrationRecords.filter(
      (c) => c.overallResult === 'FAIL' || (c.nextDueDate && new Date(c.nextDueDate).getTime() <= nowMs)
    ).length;
    const calPassRate = pct(calPassed, calibrationRecords.length);

    const activeSops = sops.filter((s) => s.status !== 'SUPERSEDED' && s.status !== 'OBSOLETE' && s.status !== 'WITHDRAWN');
    const effectiveSops = sops.filter((s) => s.status === 'EFFECTIVE').length;
    const sopEffectiveRate = pct(effectiveSops, activeSops.length);

    const qcHoldBatches = stockBatches.filter((b) => b.qcStatus === 'QUALITY_HOLD');
    const releasedBatches = stockBatches.filter((b) => b.qcStatus === 'UNRESTRICTED_USE').length;
    const rejectedBatches = stockBatches.filter(
      (b) => b.qcStatus === 'REJECTED' || b.qcStatus === 'BLOCKED'
    ).length;
    const batchReleaseRate = pct(releasedBatches, stockBatches.length);

    // Composite Operational Health Index from ONLY available non-null percentages
    const availableScores = [qcReleaseRate, calPassRate, sopEffectiveRate, capaClosureRate].filter(
      (v): v is number => v !== null
    );
    const healthIndex =
      availableScores.length > 0
        ? Math.round(availableScores.reduce((sum, v) => sum + v, 0) / availableScores.length)
        : null;

    // Right-First-Time (RFT) derived from decided QC lots & open critical deviations
    const rftRate = decidedQc.length > 0 ? Math.round((releasedQc / decidedQc.length) * 100) : null;

    // Coverage ring: share of active controlled items in ready/monitored state
    const controlledTotal =
      qcLots.length + sops.length + calibrationRecords.length;
    const controlledGood =
      releasedQc + effectiveSops + calPassed;
    const coveragePct = pct(controlledGood, controlledTotal);

    // Real risk watch list (max 3 entries: critical/major deviations first, then QC hold batches)
    const riskItems: Array<{ id: string; ref: string; detail: string; severity: 'HIGH' | 'MED'; module: ModuleKey }> = [];
    for (const d of criticalMajorDevs.slice(0, 3)) {
      riskItems.push({
        id: `dev-${d.id}`,
        ref: d.devNumber,
        detail: `${d.severity} · ${d.department}`,
        severity: d.severity === 'CRITICAL' ? 'HIGH' : 'MED',
        module: 'qm',
      });
    }
    if (riskItems.length < 3) {
      for (const b of qcHoldBatches.slice(0, 3 - riskItems.length)) {
        riskItems.push({
          id: `batch-${b.id}`,
          ref: b.batchNumber,
          detail: `QC Hold · ${b.materialCode}`,
          severity: 'MED',
          module: 'wm',
        });
      }
    }

    // Batch yield trend from real BMRs / production orders
    const trendPoints: Array<{ label: string; yieldPct: number }> = [];
    const seenBatch = new Set<string>();
    for (const b of bmrs) {
      if (b.yieldPct > 0 && !seenBatch.has(b.batchNumber)) {
        seenBatch.add(b.batchNumber);
        trendPoints.push({ label: b.batchNumber, yieldPct: b.yieldPct });
      }
    }
    for (const p of productionOrders) {
      if (p.yieldPct > 0 && !seenBatch.has(p.batchNumber)) {
        seenBatch.add(p.batchNumber);
        trendPoints.push({ label: p.batchNumber, yieldPct: p.yieldPct });
      }
    }

    const avgYield =
      trendPoints.length > 0
        ? (trendPoints.reduce((s, t) => s + t.yieldPct, 0) / trendPoints.length).toFixed(1)
        : null;

    // 4-row real distribution matrix (High / Med / Low counts)
    const matrixRows = [
      {
        label: 'QC Specs',
        high: paramTotals.fail,
        med: paramTotals.pending,
        low: paramTotals.pass,
        module: 'qm' as ModuleKey,
      },
      {
        label: 'Deviations',
        high: openDevs.filter((d) => d.severity === 'CRITICAL').length,
        med: openDevs.filter((d) => d.severity === 'MAJOR').length,
        low: minorDevs.length,
        module: 'qm' as ModuleKey,
      },
      {
        label: 'CAPA',
        high: overdueCapas.length,
        med: Math.max(0, openCapas.length - overdueCapas.length),
        low: closedCapas,
        module: 'qm' as ModuleKey,
      },
      {
        label: isPharmaOrChem ? 'Batches' : 'Stock Lots',
        high: rejectedBatches,
        med: qcHoldBatches.length,
        low: releasedBatches,
        module: 'wm' as ModuleKey,
      },
    ];

    return {
      releasedQc,
      pendingQc,
      rejectedQc,
      qcReleaseRate,
      paramTotals,
      testedParams,
      paramPassRate,
      openDevs: openDevs.length,
      criticalMajorDevs: criticalMajorDevs.length,
      openCapas: openCapas.length,
      overdueCapas: overdueCapas.length,
      capaClosureRate,
      calDue,
      calPassRate,
      effectiveSops,
      activeSops: activeSops.length,
      sopEffectiveRate,
      qcHoldCount: qcHoldBatches.length,
      batchReleaseRate,
      healthIndex,
      rftRate,
      coveragePct,
      riskItems,
      trendPoints: trendPoints.slice(0, 7),
      avgYield,
      matrixRows,
    };
  }, [
    qcLots,
    stockBatches,
    deviations,
    capas,
    calibrationRecords,
    sops,
    bmrs,
    productionOrders,
    isPharmaOrChem,
  ]);

  // Gauge geometry (viewBox 0 0 220 128, semicircle radius 80 centered at 110, 104)
  const gaugeAngle = metrics.healthIndex !== null ? 180 - (metrics.healthIndex / 100) * 180 : 180;
  const [needleX, needleY] = arcPoint(110, 104, 70, gaugeAngle);
  const [endX, endY] = arcPoint(110, 104, 80, gaugeAngle);
  const gaugeColor =
    metrics.healthIndex === null
      ? '#94a3b8'
      : metrics.healthIndex >= 85
      ? '#10b981'
      : metrics.healthIndex >= 65
      ? '#f59e0b'
      : '#ef4444';

  // Comparison bar heights for QC Release Status
  const maxBarCount = Math.max(1, metrics.releasedQc, metrics.pendingQc + metrics.rejectedQc);
  const passBarPct = Math.round((metrics.releasedQc / maxBarCount) * 100);
  const holdBarPct = Math.round(((metrics.pendingQc + metrics.rejectedQc) / maxBarCount) * 100);

  // Coverage ring math (radius 38, circumference ~238.76)
  const ringR = 38;
  const ringCirc = 2 * Math.PI * ringR;
  const ringDash =
    metrics.coveragePct !== null ? (metrics.coveragePct / 100) * ringCirc : 0;

  // Trend line SVG geometry (viewBox 0 0 320 110)
  const trendMin = 80;
  const trendMax = 102;
  const trendPolyline = metrics.trendPoints
    .map((pt, idx) => {
      const denom = Math.max(1, metrics.trendPoints.length - 1);
      const x = metrics.trendPoints.length === 1 ? 160 : 28 + (idx / denom) * 268;
      const clamped = Math.max(trendMin, Math.min(trendMax, pt.yieldPct));
      const y = 86 - ((clamped - trendMin) / (trendMax - trendMin)) * 68;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <section aria-label="Operational Intelligence Dashboard" className="space-y-4">
      {/* Row 1: Process Health Gauge | QC Lot Status Bars | Risk Matrix & Watchlist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Card 1: Operational Health Index (Semicircle Gauge) */}
        <button
          type="button"
          onClick={() => onNavigateModule('qm')}
          className="lg:col-span-4 erp-intel-card p-5 text-left flex flex-col justify-between group"
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <div>
              <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                Operational Health Index
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-sky-200/70">
                Live composite across quality &amp; compliance
              </p>
            </div>
            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-md border border-blue-200 bg-blue-50 text-blue-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-200 whitespace-nowrap">
              Target ≥ 90%
            </span>
          </div>

          <div className="flex flex-col items-center my-1">
            <svg viewBox="0 0 220 124" className="w-full max-w-[240px] h-auto" role="img" aria-label={`Operational Health Index ${metrics.healthIndex ?? 'not available'}`}>
              <defs>
                <linearGradient id="erpHealthGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#0a58ca" />
                  <stop offset="52%" stopColor="#06b6d4" />
                  <stop offset="100%" stopColor="#10b981" />
                </linearGradient>
              </defs>
              {/* Background arc */}
              <path
                d="M 30 104 A 80 80 0 0 1 190 104"
                fill="none"
                stroke="currentColor"
                strokeWidth="16"
                strokeLinecap="round"
                className="text-slate-200 dark:text-slate-800"
              />
              {/* Active arc */}
              {metrics.healthIndex !== null && metrics.healthIndex > 0 && (
                <path
                  d={`M 30 104 A 80 80 0 0 1 ${endX.toFixed(1)} ${endY.toFixed(1)}`}
                  fill="none"
                  stroke="url(#erpHealthGrad)"
                  strokeWidth="16"
                  strokeLinecap="round"
                />
              )}
              {/* Needle marker */}
              {metrics.healthIndex !== null && (
                <g>
                  <circle cx={needleX} cy={needleY} r="4.5" fill={gaugeColor} stroke="#ffffff" strokeWidth="2" />
                </g>
              )}
              {/* Value */}
              <text
                x="110"
                y="92"
                textAnchor="middle"
                className="fill-slate-900 dark:fill-white font-mono font-bold text-[30px]"
              >
                {metrics.healthIndex !== null ? `${metrics.healthIndex}%` : '—'}
              </text>
              <text
                x="110"
                y="112"
                textAnchor="middle"
                className="fill-slate-500 dark:fill-sky-200/70 text-[10px] font-medium"
              >
                {metrics.healthIndex === null
                  ? 'Awaiting compliance records'
                  : metrics.healthIndex >= 90
                  ? 'Optimal standing'
                  : metrics.healthIndex >= 75
                  ? 'Monitor open items'
                  : 'Action required'}
              </text>
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 w-full pt-2.5 border-t border-slate-200/80 dark:border-sky-400/15 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                QC Release
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {metrics.qcReleaseRate !== null ? `${metrics.qcReleaseRate}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                Calibration
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {metrics.calPassRate !== null ? `${metrics.calPassRate}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                SOP Effective
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {metrics.sopEffectiveRate !== null ? `${metrics.sopEffectiveRate}%` : '—'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                CAPA Closed
              </span>
              <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-white">
                {metrics.capaClosureRate !== null ? `${metrics.capaClosureRate}%` : '—'}
              </span>
            </div>
          </div>
        </button>

        {/* Card 2: QC Release & Inspection Comparison */}
        <button
          type="button"
          onClick={() => onNavigateModule('qm')}
          className="lg:col-span-4 erp-intel-card p-5 text-left flex flex-col justify-between group"
        >
          <div className="flex items-start justify-between gap-2 w-full">
            <div>
              <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                {isPharmaOrChem ? 'Real-Time QC Release Status' : 'Quality Inspection Status'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-sky-200/70">
                Live disposition across {qcLots.length} inspection lots
              </p>
            </div>
            <ArrowUpRight className="w-4 h-4 text-slate-400 group-hover:text-blue-600 dark:group-hover:text-sky-300 transition-colors shrink-0" />
          </div>

          <div className="grid grid-cols-12 items-end gap-4 pt-4">
            <div className="col-span-5 space-y-2 pb-1">
              <div className="text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
                Right-First-Time Rate
              </div>
              <div className="text-3xl font-bold font-mono tabular-nums tracking-tight text-emerald-600 dark:text-emerald-400">
                {metrics.rftRate !== null ? `${metrics.rftRate}%` : '—'}
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 dark:text-sky-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{metrics.releasedQc} released</span>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 tabular-nums font-mono">
                {metrics.testedParams > 0
                  ? `${metrics.paramTotals.pass}/${metrics.testedParams} specs passed`
                  : 'No numeric specs scored'}
              </div>
            </div>

            <div className="col-span-7 flex items-end justify-center gap-5 h-32 px-2 pb-1 border-b border-slate-200 dark:border-slate-700/80">
              <div className="flex flex-col items-center gap-1.5 flex-1 h-full justify-end">
                <span className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.releasedQc}
                </span>
                <div
                  className="w-full max-w-[52px] rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400 shadow-sm transition-all duration-300"
                  style={{ height: `${Math.max(metrics.releasedQc > 0 ? 12 : 4, Math.round(passBarPct * 0.78))}%` }}
                />
              </div>
              <div className="flex flex-col items-center gap-1.5 flex-1 h-full justify-end">
                <span className="text-xs font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                  {metrics.pendingQc + metrics.rejectedQc}
                </span>
                <div
                  className="w-full max-w-[52px] rounded-t-md bg-gradient-to-t from-rose-600 to-amber-400 shadow-sm transition-all duration-300"
                  style={{
                    height: `${Math.max(
                      metrics.pendingQc + metrics.rejectedQc > 0 ? 12 : 4,
                      Math.round(holdBarPct * 0.78)
                    )}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-12 pt-2 text-[10px] font-medium text-slate-500 dark:text-slate-400">
            <div className="col-span-5" />
            <div className="col-span-7 flex justify-center gap-5 text-center">
              <span className="flex-1">Released</span>
              <span className="flex-1">Pending / Hold</span>
            </div>
          </div>
        </button>

        {/* Card 3: Batch & Deviation Risk Matrix */}
        <div className="lg:col-span-4 erp-intel-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                Batch &amp; Risk Indicator
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-sky-200/70">
                Open critical items &amp; quality holds
              </p>
            </div>
            <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          </div>

          <div className="flex items-center gap-4">
            {/* Compact 3x3 Severity Matrix */}
            <div
              className="grid grid-cols-3 gap-1 shrink-0"
              aria-hidden="true"
            >
              {[
                'bg-rose-500', 'bg-amber-400', 'bg-emerald-500',
                'bg-rose-400', 'bg-amber-500', 'bg-emerald-500',
                'bg-amber-500', 'bg-amber-400', 'bg-emerald-600',
              ].map((cls, i) => (
                <span key={i} className={`w-6 h-4 rounded-[3px] ${cls} opacity-90`} />
              ))}
            </div>
            <div className="flex-1 min-w-0">
              <div className="text-[11px] font-medium text-slate-500 dark:text-sky-200/70">
                High-Priority Items
              </div>
              <div
                className={`text-2xl font-bold font-mono tabular-nums mt-0.5 ${
                  metrics.criticalMajorDevs + metrics.qcHoldCount > 0
                    ? 'text-amber-600 dark:text-amber-400'
                    : 'text-emerald-600 dark:text-emerald-400'
                }`}
              >
                {metrics.criticalMajorDevs + metrics.qcHoldCount}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-200/80 dark:border-sky-400/15">
            {metrics.riskItems.length === 0 ? (
              <div className="text-[11px] text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5 py-1">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>No open critical deviations or QC holds.</span>
              </div>
            ) : (
              metrics.riskItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigateModule(item.module)}
                  className="w-full flex items-center justify-between gap-2 text-[11px] py-1 px-2 rounded-md hover:bg-blue-50/80 dark:hover:bg-sky-500/10 transition-colors text-left"
                >
                  <span className="flex items-center gap-1.5 font-mono font-semibold text-slate-900 dark:text-white truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        item.severity === 'HIGH' ? 'bg-rose-500' : 'bg-amber-500'
                      }`}
                    />
                    {item.ref}
                  </span>
                  <span className="text-slate-500 dark:text-slate-300 truncate">{item.detail}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Row 2: Compliance & Stability | Active Risk Alerts | Controlled Coverage | Batch Trend & Matrix */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-12 gap-4">
        {/* Compliance & Stability Split */}
        <div className="xl:col-span-3 erp-intel-card p-5 flex flex-col justify-between gap-3">
          <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
            Compliance &amp; Stability
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => onNavigateModule('qm')}
              className="rounded-lg border border-slate-200/80 dark:border-sky-400/20 bg-white/70 dark:bg-slate-900/50 p-3 text-left hover:border-blue-500 transition-colors"
            >
              <div className="text-[10px] font-medium text-slate-500 dark:text-sky-200/70">
                Spec Pass Rate
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-blue-700 dark:text-sky-300 mt-1">
                {metrics.paramPassRate !== null ? `${metrics.paramPassRate}%` : '—'}
              </div>
              <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-gradient-to-r from-blue-600 to-cyan-400"
                  style={{ width: `${metrics.paramPassRate ?? 0}%` }}
                />
              </div>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('wm')}
              className="rounded-lg border border-slate-200/80 dark:border-sky-400/20 bg-white/70 dark:bg-slate-900/50 p-3 text-left hover:border-blue-500 transition-colors"
            >
              <div className="text-[10px] font-medium text-slate-500 dark:text-sky-200/70">
                Batch Release
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-1">
                {metrics.batchReleaseRate !== null ? `${metrics.batchReleaseRate}%` : '—'}
              </div>
              <div className="h-1.5 bg-slate-200 dark:bg-slate-800 rounded-full overflow-hidden mt-2">
                <div
                  className="h-full bg-gradient-to-r from-emerald-600 to-teal-400"
                  style={{ width: `${metrics.batchReleaseRate ?? 0}%` }}
                />
              </div>
            </button>
          </div>
          <div className="text-[10px] text-slate-500 dark:text-slate-400 flex items-center justify-between font-mono tabular-nums">
            <span>{metrics.effectiveSops}/{metrics.activeSops} Effective SOPs</span>
            <span>{overdueTrainingCount} Overdue LMS</span>
          </div>
        </div>

        {/* Active Process & Quality Alerts Stack */}
        <div className="xl:col-span-3 erp-intel-card p-5 flex flex-col justify-between gap-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
              Active Process Alerts
            </h3>
            <AlertTriangle className="w-4 h-4 text-rose-500 dark:text-rose-400 shrink-0" />
          </div>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => onNavigateModule('qm')}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-rose-200 dark:border-rose-500/40 bg-rose-50/80 dark:bg-rose-950/40 hover:border-rose-400 transition-colors"
            >
              <span className="text-xs font-medium text-rose-800 dark:text-rose-200">Open Deviations</span>
              <span className="text-base font-bold font-mono tabular-nums text-rose-700 dark:text-rose-300">
                {metrics.openDevs}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('qm')}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-amber-200 dark:border-amber-500/40 bg-amber-50/80 dark:bg-amber-950/40 hover:border-amber-400 transition-colors"
            >
              <span className="text-xs font-medium text-amber-800 dark:text-amber-200">Overdue CAPAs</span>
              <span className="text-base font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                {metrics.overdueCapas}
              </span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateModule('pm')}
              className="w-full flex items-center justify-between px-3 py-2 rounded-lg border border-blue-200 dark:border-sky-500/40 bg-blue-50/80 dark:bg-sky-950/40 hover:border-blue-400 transition-colors"
            >
              <span className="text-xs font-medium text-blue-800 dark:text-sky-200">Calibration Due</span>
              <span className="text-base font-bold font-mono tabular-nums text-blue-700 dark:text-sky-300">
                {metrics.calDue}
              </span>
            </button>
          </div>
        </div>

        {/* Segmented Coverage Ring */}
        <button
          type="button"
          onClick={() => onNavigateModule('suite_komrisk')}
          className="xl:col-span-2 erp-intel-card p-5 flex flex-col items-center justify-between text-center gap-2"
        >
          <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
            Control Coverage
          </h3>
          <svg viewBox="0 0 100 100" className="w-24 h-24" role="img" aria-label={`Control Coverage ${metrics.coveragePct ?? 'unavailable'}`}>
            <circle
              cx="50"
              cy="50"
              r={ringR}
              fill="none"
              stroke="currentColor"
              strokeWidth="9"
              className="text-slate-200 dark:text-slate-800"
            />
            <circle
              cx="50"
              cy="50"
              r={ringR}
              fill="none"
              stroke="#0ea5e9"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={`${ringDash.toFixed(1)} ${ringCirc.toFixed(1)}`}
              transform="rotate(-90 50 50)"
            />
            <text
              x="50"
              y="54"
              textAnchor="middle"
              className="fill-slate-900 dark:fill-white font-mono font-bold text-[18px]"
            >
              {metrics.coveragePct !== null ? `${metrics.coveragePct}%` : '—'}
            </text>
          </svg>
          <p className="text-[10px] text-slate-500 dark:text-sky-200/70 leading-snug">
            QC lots, SOPs &amp; calibrations in verified state
          </p>
        </button>

        {/* Parameter & Status Variability Heatmap + Yield Trend */}
        <div className="xl:col-span-4 erp-intel-card p-5 flex flex-col justify-between gap-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold font-display text-slate-900 dark:text-white">
                Control Matrix &amp; Yield Trend
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-sky-200/70">
                {metrics.avgYield ? `Avg batch yield ${metrics.avgYield}%` : 'Live High / Med / Low distribution'}
              </p>
            </div>
            <TrendingUp className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
          </div>

          {/* 4-row Heatmap */}
          <div className="space-y-1.5 text-[10px]">
            <div className="grid grid-cols-12 gap-1.5 text-center font-semibold text-slate-500 dark:text-slate-400 pb-0.5">
              <div className="col-span-4 text-left">Domain</div>
              <div className="col-span-8 grid grid-cols-3 gap-1">
                <span>High</span>
                <span>Med</span>
                <span>Low</span>
              </div>
            </div>
            {metrics.matrixRows.map((row) => (
              <button
                key={row.label}
                type="button"
                onClick={() => onNavigateModule(row.module)}
                className="w-full grid grid-cols-12 gap-1.5 items-center text-left hover:opacity-90 transition-opacity"
              >
                <span className="col-span-4 font-medium text-slate-700 dark:text-slate-200 truncate">
                  {row.label}
                </span>
                <span className="col-span-8 grid grid-cols-3 gap-1 text-center font-mono font-bold tabular-nums">
                  <span
                    className={`rounded-[4px] py-1 ${
                      row.high > 0
                        ? 'bg-rose-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-400'
                    }`}
                  >
                    {row.high}
                  </span>
                  <span
                    className={`rounded-[4px] py-1 ${
                      row.med > 0
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-400'
                    }`}
                  >
                    {row.med}
                  </span>
                  <span
                    className={`rounded-[4px] py-1 ${
                      row.low > 0
                        ? 'bg-emerald-500 text-white'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-400'
                    }`}
                  >
                    {row.low}
                  </span>
                </span>
              </button>
            ))}
          </div>

          {/* Mini Yield Sparkline when real production yield exists */}
          {metrics.trendPoints.length >= 2 && (
            <div className="pt-2 border-t border-slate-200/80 dark:border-sky-400/15">
              <svg viewBox="0 0 320 96" className="w-full h-16 overflow-visible" role="img" aria-label="Batch yield trend line">
                <line x1="20" y1="20" x2="300" y2="20" stroke="currentColor" strokeDasharray="3 3" className="text-slate-200 dark:text-slate-800" />
                <line x1="20" y1="86" x2="300" y2="86" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
                <polyline
                  points={trendPolyline}
                  fill="none"
                  stroke="#10b981"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {metrics.trendPoints.map((pt, idx) => {
                  const denom = Math.max(1, metrics.trendPoints.length - 1);
                  const x = 28 + (idx / denom) * 268;
                  const clamped = Math.max(trendMin, Math.min(trendMax, pt.yieldPct));
                  const y = 86 - ((clamped - trendMin) / (trendMax - trendMin)) * 68;
                  return (
                    <circle key={pt.label} cx={x} cy={y} r="3.5" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
                  );
                })}
              </svg>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
