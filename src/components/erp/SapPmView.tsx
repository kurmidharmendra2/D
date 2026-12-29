import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Gauge,
  History,
  Lock,
  Plus,
  Printer,
  QrCode,
  Scale,
  ShieldCheck,
  Wrench,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { DEPARTMENTS } from '../../data/erpConstants';
import { buildDefaultQualificationStages } from '../../utils/erpGovernance';
import { mul4, round4 } from '../../utils/precisionCalc';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { PrintableStatusLabelModal } from './PrintDocuments';
import { UniversalScanButton } from './UniversalScannerModal';
import { UniversalLabelPrintModal, type PrintableLabelData } from './UniversalLabelPrintModal';
import {
  QUALIFICATION_STAGE_ORDER,
  type BreakdownTicket,
  type CalibrationRecord,
  type EquipmentAsset,
  type PmMaintenanceSchedule,
  type QualificationStageKey,
} from '../../types/erp';

type PmTab = 'equipment' | 'pm_scheduler' | 'calibration' | 'breakdowns' | 'utilities';

export const SapPmView: React.FC = () => {
  const {
    activeOrganisation,
    activeUser,
    can,
    equipment,
    pmSchedules,
    calibrationRecords,
    utilityLogs,
    breakdownTickets,
    createEquipment,
    updateEquipmentQualification,
    updateEquipmentQualificationStage,
    createPmSchedule,
    completePmSchedule,
    createCalibrationRecord,
    checkCalibrationRecord,
    qaVerifyCalibration,
    logUtility,
    createBreakdownTicket,
    resolveBreakdownTicket,
  } = useErp();

  const isSuperDev = Boolean(activeUser?.isSuperDeveloper && activeUser?.roleTemplate === 'SUPER_SUPER_DEVELOPER');

  const [tab, setTab] = useState<PmTab>('equipment');
  const [showEqModal, setShowEqModal] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [showUtilModal, setShowUtilModal] = useState(false);
  const [resolveTarget, setResolveTarget] = useState<BreakdownTicket | null>(null);
  const [resolutionNote, setResolutionNote] = useState('Replaced sensor / verified calibration within tolerance.');

  // Sequential Qualification Modal
  const [qualEqId, setQualEqId] = useState<string | null>(null);
  const [qualStageDraft, setQualStageDraft] = useState<{
    stage: QualificationStageKey;
    protocolNo: string;
    executionDate: string;
    remarks: string;
  }>({ stage: 'URS', protocolNo: '', executionDate: new Date().toISOString().slice(0, 10), remarks: '' });

  // PM Scheduler state
  const [showPmModal, setShowPmModal] = useState(false);
  const [pmForm, setPmForm] = useState<{
    equipmentId: string;
    frequency: PmMaintenanceSchedule['frequency'];
    nextDueDate: string;
    checklistText: string;
    remarks: string;
  }>({
    equipmentId: equipment[0]?.id ?? '',
    frequency: 'MONTHLY',
    nextDueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    checklistText: 'Inspect bearings & lubrication\nCheck safety interlocks & emergency stop\nClean sensors & verify readout',
    remarks: '',
  });
  const [execPmTarget, setExecPmTarget] = useState<PmMaintenanceSchedule | null>(null);
  const [execPmChecks, setExecPmChecks] = useState<Array<{ label: string; done: boolean }>>([]);
  const [execPmRemarks, setExecPmRemarks] = useState('');

  // Calibration state (USP / WHO / FDA 21 CFR Part 11)
  const [showCalModal, setShowCalModal] = useState(false);
  const [auditTrailTarget, setAuditTrailTarget] = useState<CalibrationRecord | null>(null);
  const buildCalPreset = (category: NonNullable<CalibrationRecord['category']>) => {
    if (category === 'MACHINE_EQUIPMENT') {
      return [
        { parameter: 'RPM / Speed Accuracy', standardWeightOrRef: 'Laser Tachometer', nominalValue: 1500, toleranceMin: 1470, toleranceMax: 1530, actualReading: 1502, unit: 'RPM' },
        { parameter: 'Temp / Pressure Mapping', standardWeightOrRef: 'NIST RTD Probe', nominalValue: 60, toleranceMin: 58.5, toleranceMax: 61.5, actualReading: 60.1, unit: '°C' },
        { parameter: 'Timer Accuracy', standardWeightOrRef: 'Calibrated Stopwatch', nominalValue: 60, toleranceMin: 59.5, toleranceMax: 60.5, actualReading: 60.0, unit: 's' },
        { parameter: 'Interlock / Safety Sensor', standardWeightOrRef: 'Functional Check (1=OK)', nominalValue: 1, toleranceMin: 1, toleranceMax: 1, actualReading: 1, unit: 'bool' },
      ];
    }
    if (category === 'MATERIAL_PRODUCT') {
      return [
        { parameter: 'Assay / Potency', standardWeightOrRef: 'USP Ref Std', nominalValue: 100, toleranceMin: 98, toleranceMax: 102, actualReading: 99.6, unit: '%' },
        { parameter: 'LOD / KF Moisture', standardWeightOrRef: 'Karl Fischer', nominalValue: 0.3, toleranceMin: 0, toleranceMax: 0.5, actualReading: 0.28, unit: '%' },
        { parameter: 'Dissolution / Disintegration', standardWeightOrRef: 'USP <711>', nominalValue: 85, toleranceMin: 80, toleranceMax: 105, actualReading: 91.2, unit: '%' },
        { parameter: 'Friability', standardWeightOrRef: 'USP <1216>', nominalValue: 0.2, toleranceMin: 0, toleranceMax: 1.0, actualReading: 0.18, unit: '%' },
        { parameter: 'Hardness', standardWeightOrRef: 'Hardness Tester', nominalValue: 8.5, toleranceMin: 6.0, toleranceMax: 11.0, actualReading: 8.4, unit: 'kp' },
        { parameter: 'pH Check', standardWeightOrRef: 'NIST Buffer pH 7.0', nominalValue: 7.0, toleranceMin: 6.8, toleranceMax: 7.2, actualReading: 7.01, unit: 'pH' },
        { parameter: 'Viscosity', standardWeightOrRef: 'Brookfield Std', nominalValue: 45, toleranceMin: 40, toleranceMax: 50, actualReading: 44.8, unit: 'cP' },
        { parameter: 'MLT / Appearance (1=Pass)', standardWeightOrRef: 'USP <61>', nominalValue: 1, toleranceMin: 1, toleranceMax: 1, actualReading: 1, unit: 'bool' },
      ];
    }
    return [
      { parameter: 'Sensitivity', standardWeightOrRef: 'Std Weight 200g (E2)', nominalValue: 200, toleranceMin: 199.98, toleranceMax: 200.02, actualReading: 200.001, unit: 'g' },
      { parameter: 'Linearity (Mid)', standardWeightOrRef: 'Std Weight 100g (E2)', nominalValue: 100, toleranceMin: 99.98, toleranceMax: 100.02, actualReading: 100.002, unit: 'g' },
      { parameter: 'Eccentricity / Corner Load', standardWeightOrRef: 'Std Weight 50g (E2)', nominalValue: 50, toleranceMin: 49.98, toleranceMax: 50.02, actualReading: 49.998, unit: 'g' },
      { parameter: 'Zero / Tare Drift', standardWeightOrRef: 'Tare Reset', nominalValue: 0, toleranceMin: -0.002, toleranceMax: 0.002, actualReading: 0, unit: 'g' },
    ];
  };
  const [calForm, setCalForm] = useState<{
    equipmentId: string;
    category: NonNullable<CalibrationRecord['category']>;
    standardTag: NonNullable<CalibrationRecord['standardTag']>;
    recordType: CalibrationRecord['recordType'];
    iqOqPqStatus: string;
    repeatabilitySd: number;
    reasonForEntry: string;
    calibrationDate: string;
    nextDueDate: string;
    certificateRef: string;
    remarks: string;
    testPoints: Array<{
      parameter: string;
      standardWeightOrRef: string;
      nominalValue: number;
      toleranceMin: number;
      toleranceMax: number;
      actualReading: number;
      unit: string;
    }>;
  }>({
    equipmentId: equipment[0]?.id ?? '',
    category: 'WEIGHING_BALANCE',
    standardTag: 'USP_41_1251',
    recordType: 'DAILY_VERIFICATION',
    iqOqPqStatus: 'IQ/OQ/PQ Verified',
    repeatabilitySd: 0.0004,
    reasonForEntry: 'Scheduled USP/WHO/FDA verification',
    calibrationDate: new Date().toISOString().slice(0, 10),
    nextDueDate: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    certificateRef: `CERT-CAL-${Math.floor(100 + Math.random() * 899)}`,
    remarks: '',
    testPoints: buildCalPreset('WEIGHING_BALANCE'),
  });

  // Status Label Print state
  const [qrLabelData, setQrLabelData] = useState<PrintableLabelData | null>(null);
  const [statusLabel, setStatusLabel] = useState<{
    kind: 'MAINTENANCE' | 'CALIBRATION';
    code: string;
    name: string;
    dateLabel: string;
    dateValue: string;
    nextDueDate: string;
    doneBy: string;
    qaVerifiedBy?: string;
    status: string;
  } | null>(null);

  const overduePmCount = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    return pmSchedules.filter((s) => s.status !== 'COMPLETED' && s.nextDueDate < today).length;
  }, [pmSchedules]);

  const qualEquipment = equipment.find((e) => e.id === qualEqId) ?? null;

  const [eqForm, setEqForm] = useState<Omit<EquipmentAsset, 'id' | 'organisation_id'>>({
    equipmentCode: `EQP-${Math.floor(210 + Math.random() * 780)}`,
    name: '',
    department: DEPARTMENTS[2],
    location: 'Granulation Block B',
    dqStatus: 'PASSED',
    iqStatus: 'PASSED',
    oqStatus: 'PASSED',
    pqStatus: 'PENDING',
    qualificationDue: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    calibrationDue: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
    calibrationStatus: 'VALID',
    pmFrequencyDays: 90,
    nextPmDate: new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10),
    operationalStatus: 'AVAILABLE',
  });

  const [ticketForm, setTicketForm] = useState({
    equipmentId: equipment[0]?.id ?? '',
    issueSummary: '',
    priority: 'HIGH' as BreakdownTicket['priority'],
  });

  const [utilForm, setUtilForm] = useState({
    areaName: 'Tablet Compression Suite-1',
    hvacDpPa: 18,
    tempCelsius: 22.4,
    humidityPct: 44,
    waterConductivityUs: 0.9,
    recordedBy: activeUser?.name ?? 'Utility Engineer',
    status: 'WITHIN_LIMIT' as 'WITHIN_LIMIT' | 'ALERT',
  });

  const canAdd = can('pm', 'add');
  const canEdit = can('pm', 'edit');
  const canApprove = can('pm', 'approve');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Plant Maintenance — Plant Maintenance, Qualification & Utilities
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            DQ/IQ/OQ/PQ lifecycle, Calibration schedules, Utilities & Breakdowns · Overdue Calibration or active Breakdowns automatically block PP batch assignment
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <UniversalScanButton preferredType="EQUIPMENT" />
          <DocumentAttachmentsButton module="pm" recordRef="PM-EQUIPMENT" />
          {canAdd && (
            <>
              <button type="button" onClick={() => setShowUtilModal(true)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
                + Log Utility Reading
              </button>
              <button type="button" onClick={() => { setTicketForm({ ...ticketForm, equipmentId: equipment[0]?.id ?? '' }); setShowTicketModal(true); }} className="px-3 py-1.5 text-xs font-semibold border border-rose-500 text-rose-600 dark:text-rose-400 rounded hover:bg-rose-50 dark:hover:bg-rose-950/30 whitespace-nowrap shrink-0">
                + Report Breakdown
              </button>
              <button type="button" onClick={() => setShowEqModal(true)} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
                + Add Equipment
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'equipment' as const, label: `Equipment & URS→PQ (${equipment.length})`, icon: Wrench },
          { id: 'pm_scheduler' as const, label: `PM Scheduler (${pmSchedules.length})`, icon: CalendarClock },
          { id: 'calibration' as const, label: `Calibration & Verification (${calibrationRecords.length})`, icon: Scale },
          { id: 'breakdowns' as const, label: `Breakdown Tickets (${breakdownTickets.length})`, icon: AlertOctagon },
          { id: 'utilities' as const, label: `Utility Logs (${utilityLogs.length})`, icon: Gauge },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 whitespace-nowrap shrink-0 ${
                tab === item.id
                  ? 'border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400'
                  : 'border-transparent text-slate-600 dark:text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* Equipment */}
      {tab === 'equipment' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Code & Asset</th>
                <th className="py-2.5 px-3">Location</th>
                <th className="py-2.5 px-3">URS → DQ → FAT → SAT → IQ → OQ → PQ</th>
                <th className="py-2.5 px-3">Calibration</th>
                <th className="py-2.5 px-3">Next PM</th>
                <th className="py-2.5 px-3">PP Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {equipment.map((eq) => {
                const blocked = eq.operationalStatus === 'BREAKDOWN' || eq.calibrationStatus === 'OVERDUE';
                const stages = eq.qualificationStages && eq.qualificationStages.length === 7 ? eq.qualificationStages : buildDefaultQualificationStages(eq);
                return (
                  <tr key={eq.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-slate-900 dark:text-white">{eq.equipmentCode}</div>
                      <div className="font-medium text-slate-700 dark:text-slate-300">{eq.name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-400">
                      <div>{eq.location}</div>
                      <div className="text-[11px]">{eq.department}</div>
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[10px]">
                      <div className="flex flex-wrap gap-1">
                        {stages.map((st) => (
                          <span
                            key={st.stage}
                            className={`rounded px-1.5 py-0.5 font-bold ${
                              st.status === 'PASSED'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                                : st.status === 'FAILED'
                                  ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-400'
                                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                            }`}
                          >
                            {st.stage}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 tabular-data">
                      <div className={`font-semibold ${eq.calibrationStatus === 'OVERDUE' ? 'text-rose-600 dark:text-rose-400' : eq.calibrationStatus === 'DUE_SOON' ? 'text-amber-600' : 'text-emerald-600'}`}>
                        {eq.calibrationStatus}
                      </div>
                      <div className="text-[11px] text-slate-500">Due: {eq.calibrationDue}</div>
                    </td>
                    <td className="py-2.5 px-3 tabular-data text-slate-600 dark:text-slate-400">{eq.nextPmDate}</td>
                    <td className="py-2.5 px-3 font-semibold">
                      {blocked ? (
                        <span className="text-rose-600 dark:text-rose-400">PP LOCKED ({eq.operationalStatus === 'BREAKDOWN' ? 'BREAKDOWN' : 'CAL OVERDUE'})</span>
                      ) : (
                        <span className="text-emerald-600 dark:text-emerald-400">AVAILABLE</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => {
                            const nextPending = stages.find((s) => s.status !== 'PASSED') ?? stages[0];
                            setQualStageDraft({
                              stage: nextPending.stage,
                              protocolNo: nextPending.protocolNo || `${nextPending.stage}-${eq.equipmentCode}-001`,
                              executionDate: new Date().toISOString().slice(0, 10),
                              remarks: nextPending.remarks || '',
                            });
                            setQualEqId(eq.id);
                          }}
                          className="px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap"
                        >
                          URS→PQ
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setStatusLabel({
                              kind: 'MAINTENANCE',
                              code: eq.equipmentCode,
                              name: eq.name,
                              dateLabel: 'Last PM Done',
                              dateValue: eq.lastPmDate || 'Not Recorded',
                              nextDueDate: eq.nextPmDate,
                              doneBy: eq.lastPmDoneBy || 'Maintenance Team',
                              status: eq.operationalStatus === 'BREAKDOWN' ? 'OVERDUE' : 'VALID',
                            })
                          }
                          title="Print Maintenance Status Label"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <Printer className="w-3 h-3" /> Tag
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setQrLabelData({
                              entityType: eq.assetCategory === 'MACHINE' ? 'MACHINE' : 'EQUIPMENT',
                              code: eq.equipmentCode,
                              title: eq.name,
                              batchOrAssetId: eq.equipmentCode,
                              status: eq.operationalStatus === 'BREAKDOWN' ? 'BREAKDOWN' : eq.calibrationStatus,
                              location: `${eq.location} (${eq.department})`,
                              dates: [
                                { label: 'Next PM', value: eq.nextPmDate },
                                { label: 'Cal Due', value: eq.calibrationDue },
                              ],
                            })
                          }
                          title="Print QR/Barcode Label"
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          <QrCode className="w-3 h-3" /> QR
                        </button>
                        {canEdit && eq.calibrationStatus !== 'VALID' && (
                          <button
                            type="button"
                            onClick={() =>
                              updateEquipmentQualification(eq.id, {
                                calibrationStatus: 'VALID',
                                calibrationDue: new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
                              })
                            }
                            className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                          >
                            Renew Cal
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Preventive Maintenance Scheduler */}
      {tab === 'pm_scheduler' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300">
              {overduePmCount > 0 ? (
                <span className="font-bold text-rose-600 dark:text-rose-400">
                  Alert: {overduePmCount} scheduled PM task(s) overdue!
                </span>
              ) : (
                <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                  All scheduled PM tasks are on track.
                </span>
              )}
            </div>
            {canAdd && (
              <button
                type="button"
                onClick={() => {
                  setPmForm((f) => ({ ...f, equipmentId: equipment[0]?.id ?? f.equipmentId }));
                  setShowPmModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                <Plus className="w-3.5 h-3.5" /> New PM Schedule
              </button>
            )}
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Schedule Code</th>
                  <th className="py-2.5 px-3">Equipment</th>
                  <th className="py-2.5 px-3">Frequency</th>
                  <th className="py-2.5 px-3">Last Done</th>
                  <th className="py-2.5 px-3">Next Due</th>
                  <th className="py-2.5 px-3">Checklist</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pmSchedules.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No preventive maintenance schedules configured yet.
                    </td>
                  </tr>
                ) : (
                  pmSchedules.map((sch) => (
                    <tr key={sch.id}>
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-900 dark:text-white">{sch.scheduleCode}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{sch.equipmentName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{sch.equipmentCode}</div>
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-[#0A6ED1] dark:text-sky-400">{sch.frequency}</td>
                      <td className="py-2.5 px-3 tabular-data text-slate-600 dark:text-slate-400">
                        {sch.lastDoneDate || 'Pending'}
                        {sch.doneBy && <div className="text-[10px]">{sch.doneBy}</div>}
                      </td>
                      <td className="py-2.5 px-3 tabular-data font-semibold">{sch.nextDueDate}</td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 dark:text-slate-300">
                        {sch.checklistItems.filter((c) => c.done).length}/{sch.checklistItems.length} Done
                      </td>
                      <td className="py-2.5 px-3 font-semibold">
                        <span className={sch.status === 'COMPLETED' ? 'text-emerald-600' : sch.status === 'OVERDUE' ? 'text-rose-600' : 'text-amber-600'}>
                          {sch.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              setStatusLabel({
                                kind: 'MAINTENANCE',
                                code: sch.equipmentCode,
                                name: sch.equipmentName,
                                dateLabel: 'Last Done Date',
                                dateValue: sch.lastDoneDate || 'Pending',
                                nextDueDate: sch.nextDueDate,
                                doneBy: sch.doneBy || 'Maintenance Desk',
                                status: sch.status,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3" /> Status Label
                          </button>
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => {
                                setExecPmTarget(sch);
                                setExecPmChecks(sch.checklistItems.map((c) => ({ ...c })));
                                setExecPmRemarks(sch.remarks || '');
                              }}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap"
                            >
                              Execute PM
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Calibration & Daily Verification */}
      {tab === 'calibration' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Weighing balances, instruments &amp; machine calibration with tolerance auto pass/fail, certificate attachment &amp; QA sign-off.
            </p>
            {canAdd && (
              <button
                type="button"
                onClick={() => {
                  setCalForm((f) => ({ ...f, equipmentId: equipment[0]?.id ?? f.equipmentId }));
                  setShowCalModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                <Plus className="w-3.5 h-3.5" /> Log Calibration / Verification
              </button>
            )}
          </div>
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                  <th className="py-2.5 px-3">Cal No. &amp; Type</th>
                  <th className="py-2.5 px-3">Instrument / Asset</th>
                  <th className="py-2.5 px-3">Cal Date → Next Due</th>
                  <th className="py-2.5 px-3">Test Points</th>
                  <th className="py-2.5 px-3">Result</th>
                  <th className="py-2.5 px-3">Calibrated / QA</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {calibrationRecords.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No calibration or daily verification records logged yet.
                    </td>
                  </tr>
                ) : (
                  calibrationRecords.map((rec) => (
                    <tr key={rec.id} className={rec.autoLocked ? 'bg-rose-50/40 dark:bg-rose-950/20' : undefined}>
                      <td className="py-2.5 px-3">
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{rec.calibrationNo}</div>
                        <div className="text-[10px] text-slate-500">{rec.recordType.replace(/_/g, ' ')}</div>
                        {rec.category && (
                          <div className="text-[10px] font-mono text-[#0A6ED1] dark:text-sky-400">
                            {rec.category.replace(/_/g, ' ')} {rec.standardTag ? `· ${rec.standardTag.replace(/_/g, ' ')}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold">{rec.equipmentName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{rec.equipmentCode}</div>
                        {rec.iqOqPqStatus && <div className="text-[10px] text-slate-400">{rec.iqOqPqStatus}</div>}
                        {rec.minWeightUsp41 !== undefined && (
                          <div className="text-[10px] font-mono text-emerald-700 dark:text-emerald-400">
                            USP &lt;41&gt; Min Wt: {rec.minWeightUsp41} g (SD {rec.repeatabilitySd})
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 tabular-data">
                        {rec.calibrationDate} → <strong className="text-rose-700 dark:text-rose-400">{rec.nextDueDate}</strong>
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        {rec.testPoints.map((tp, i) => (
                          <div key={i} className="font-mono">
                            {tp.parameter}: {tp.actualReading}{tp.unit}{' '}
                            <span className={tp.passed ? 'text-emerald-600' : 'text-rose-600'}>
                              ({tp.passed ? 'OK' : 'OOT'})
                            </span>
                          </div>
                        ))}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`font-bold ${rec.overallResult === 'PASS' ? 'text-emerald-600' : 'text-rose-600'}`}>
                          {rec.overallResult}
                        </span>
                        {rec.autoLocked && (
                          <div className="mt-0.5 inline-flex items-center gap-1 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                            <Lock className="w-3 h-3" /> AUTO-LOCKED
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-[11px]">
                        <div>1. Perf: {rec.calibratedBy}</div>
                        <div className={rec.checkedBy ? 'text-sky-700 dark:text-sky-400 font-semibold' : 'text-slate-400'}>
                          2. Chk: {rec.checkedBy || 'Pending'}
                        </div>
                        <div className={rec.qaVerifiedBy ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-amber-600'}>
                          3. QA: {rec.qaVerifiedBy || 'Pending'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                          <DocumentAttachmentsButton module="pm" recordRef={rec.calibrationNo} compact />
                          <button
                            type="button"
                            onClick={() => setAuditTrailTarget(rec)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <History className="w-3 h-3" /> Trail ({rec.part11AuditTrail?.length ?? 1})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setStatusLabel({
                                kind: 'CALIBRATION',
                                code: rec.equipmentCode,
                                name: rec.equipmentName,
                                dateLabel: 'Calibration Date',
                                dateValue: rec.calibrationDate,
                                nextDueDate: rec.nextDueDate,
                                doneBy: rec.calibratedBy,
                                qaVerifiedBy: rec.qaVerifiedBy,
                                status: rec.overallResult,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                          >
                            <Printer className="w-3 h-3" /> Cal Label
                          </button>
                          {canEdit && !rec.checkedBy && (
                            <button
                              type="button"
                              onClick={() => void checkCalibrationRecord(rec.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-sky-600 text-white rounded whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3 h-3" /> Check Sign
                            </button>
                          )}
                          {canApprove && !rec.qaVerifiedBy && (
                            <button
                              type="button"
                              onClick={() => void qaVerifyCalibration(rec.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap"
                            >
                              <ShieldCheck className="w-3 h-3" /> QA Approve
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Breakdowns */}
      {tab === 'breakdowns' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Ticket No.</th>
                <th className="py-2.5 px-3">Equipment</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Issue Summary</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {breakdownTickets.map((t) => (
                <tr key={t.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{t.ticketNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold">{t.equipmentName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{t.equipmentCode}</div>
                  </td>
                  <td className="py-2.5 px-3 font-bold">
                    <span className={t.priority === 'CRITICAL' ? 'text-rose-600' : 'text-amber-600'}>{t.priority}</span>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{t.issueSummary}</div>
                    {t.resolutionNote && <div className="text-[11px] text-emerald-600">Resolution: {t.resolutionNote}</div>}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={t.status === 'RESOLVED' ? 'text-emerald-600' : 'text-rose-600'}>{t.status}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canApprove && t.status !== 'RESOLVED' && (
                      <button
                        type="button"
                        onClick={() => setResolveTarget(t)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Resolve & Unlock PP
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Utilities */}
      {tab === 'utilities' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Timestamp</th>
                <th className="py-2.5 px-3">Area / Cleanroom</th>
                <th className="py-2.5 px-3 text-right">HVAC dP (Pa)</th>
                <th className="py-2.5 px-3 text-right">Temp (°C)</th>
                <th className="py-2.5 px-3 text-right">RH (%)</th>
                <th className="py-2.5 px-3 text-right">PW Cond (µS/cm)</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {utilityLogs.map((u) => (
                <tr key={u.id}>
                  <td className="py-2.5 px-3 tabular-data text-slate-500">{new Date(u.timestamp).toLocaleString()}</td>
                  <td className="py-2.5 px-3 font-medium"><Activity className="w-3.5 h-3.5 inline mr-1.5 text-[#0A6ED1]" />{u.areaName}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">{u.hvacDpPa}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">{u.tempCelsius}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">{u.humidityPct}%</td>
                  <td className="py-2.5 px-3 text-right tabular-data">{u.waterConductivityUs}</td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={u.status === 'WITHIN_LIMIT' ? 'text-emerald-600' : 'text-rose-600'}>{u.status.replace(/_/g, ' ')}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {showEqModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Register Equipment Asset</h3>
              <button type="button" onClick={() => setShowEqModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Code</label><input value={eqForm.equipmentCode} onChange={(e) => setEqForm({ ...eqForm, equipmentCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Location</label><input value={eqForm.location} onChange={(e) => setEqForm({ ...eqForm, location: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Equipment Name</label><input value={eqForm.name} onChange={(e) => setEqForm({ ...eqForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowEqModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!eqForm.name.trim()) return; createEquipment(eqForm); setShowEqModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Equipment</button>
            </div>
          </div>
        </div>
      )}

      {showTicketModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Report Equipment Breakdown (Locks PP)</h3>
              <button type="button" onClick={() => setShowTicketModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Equipment</label>
                <select value={ticketForm.equipmentId} onChange={(e) => setTicketForm({ ...ticketForm, equipmentId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {equipment.map((e) => <option key={e.id} value={e.id}>{e.equipmentCode} — {e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Priority</label>
                <select value={ticketForm.priority} onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value as BreakdownTicket['priority'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="CRITICAL">CRITICAL</option><option value="HIGH">HIGH</option><option value="MEDIUM">MEDIUM</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Issue Summary</label>
                <textarea rows={2} value={ticketForm.issueSummary} onChange={(e) => setTicketForm({ ...ticketForm, issueSummary: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTicketModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!ticketForm.issueSummary.trim()) return; createBreakdownTicket(ticketForm.equipmentId, ticketForm.issueSummary, ticketForm.priority); setShowTicketModal(false); setTab('breakdowns'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-rose-600 text-white rounded">Raise Breakdown</button>
            </div>
          </div>
        </div>
      )}

      {resolveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Resolve Breakdown — {resolveTarget.ticketNumber}</h3>
              <button type="button" onClick={() => setResolveTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="text-xs">
              <label className="block font-semibold mb-1">Engineering Resolution Note</label>
              <textarea rows={3} value={resolutionNote} onChange={(e) => setResolutionNote(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setResolveTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { resolveBreakdownTicket(resolveTarget.id, resolutionNote); setResolveTarget(null); }} className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded">Resolve & Unlock</button>
            </div>
          </div>
        </div>
      )}

      {showUtilModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Log Cleanroom Utility Telemetry</h3>
              <button type="button" onClick={() => setShowUtilModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2"><label className="block font-semibold mb-1">Area Name</label><input value={utilForm.areaName} onChange={(e) => setUtilForm({ ...utilForm, areaName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">HVAC dP (Pa)</label><input type="number" value={utilForm.hvacDpPa} onChange={(e) => setUtilForm({ ...utilForm, hvacDpPa: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Temp (°C)</label><input type="number" step="0.1" value={utilForm.tempCelsius} onChange={(e) => setUtilForm({ ...utilForm, tempCelsius: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Humidity (%)</label><input type="number" value={utilForm.humidityPct} onChange={(e) => setUtilForm({ ...utilForm, humidityPct: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Water Cond (µS)</label><input type="number" step="0.1" value={utilForm.waterConductivityUs} onChange={(e) => setUtilForm({ ...utilForm, waterConductivityUs: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowUtilModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { logUtility(utilForm); setShowUtilModal(false); setTab('utilities'); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Record Log</button>
            </div>
          </div>
        </div>
      )}

      {/* Sequential Qualification Modal: URS -> DQ -> FAT -> SAT -> IQ -> OQ -> PQ */}
      {qualEquipment && (() => {
        const stages =
          qualEquipment.qualificationStages && qualEquipment.qualificationStages.length === 7
            ? qualEquipment.qualificationStages
            : buildDefaultQualificationStages(qualEquipment);
        const activeIdx = QUALIFICATION_STAGE_ORDER.indexOf(qualStageDraft.stage);
        const prevLocked = activeIdx > 0 && stages[activeIdx - 1].status !== 'PASSED' && !isSuperDev;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
                <div>
                  <h3 className="text-sm font-bold">
                    Sequential Qualification Lifecycle — {qualEquipment.equipmentCode}
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Strict sequence: URS → DQ → FAT → SAT → IQ → OQ → PQ (cannot skip stages)
                  </p>
                </div>
                <button type="button" onClick={() => setQualEqId(null)} className="text-slate-400">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1.5 text-center text-[11px]">
                {stages.map((st, idx) => {
                  const locked = idx > 0 && stages[idx - 1].status !== 'PASSED' && !isSuperDev;
                  const selected = qualStageDraft.stage === st.stage;
                  return (
                    <button
                      key={st.stage}
                      type="button"
                      onClick={() =>
                        setQualStageDraft({
                          stage: st.stage,
                          protocolNo: st.protocolNo || `${st.stage}-${qualEquipment.equipmentCode}-001`,
                          executionDate: st.executionDate || new Date().toISOString().slice(0, 10),
                          remarks: st.remarks || '',
                        })
                      }
                      className={`rounded border px-2 py-2 font-bold transition ${
                        selected ? 'ring-2 ring-[#0A6ED1]' : ''
                      } ${
                        st.status === 'PASSED'
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400'
                          : locked
                            ? 'bg-slate-100 border-slate-200 text-slate-400 dark:bg-slate-800'
                            : 'bg-amber-50 border-amber-300 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400'
                      }`}
                    >
                      <div className="flex items-center justify-center gap-0.5">
                        {locked && <Lock className="w-3 h-3" />}
                        {st.stage}
                      </div>
                      <div className="text-[9px] font-normal mt-0.5">{st.status}</div>
                    </button>
                  );
                })}
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white">
                    Stage: {qualStageDraft.stage}
                  </span>
                  <DocumentAttachmentsButton
                    module="pm"
                    recordRef={`${qualEquipment.equipmentCode}-${qualStageDraft.stage}`}
                    label="Upload Protocol / Report"
                    compact
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold mb-1">Protocol No.</label>
                    <input
                      value={qualStageDraft.protocolNo}
                      onChange={(e) => setQualStageDraft({ ...qualStageDraft, protocolNo: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1">Execution Date</label>
                    <input
                      type="date"
                      value={qualStageDraft.executionDate}
                      onChange={(e) => setQualStageDraft({ ...qualStageDraft, executionDate: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                  <div className="col-span-2">
                    <label className="block font-semibold mb-1">Observations / Remarks</label>
                    <textarea
                      rows={2}
                      value={qualStageDraft.remarks}
                      onChange={(e) => setQualStageDraft({ ...qualStageDraft, remarks: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                {prevLocked && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
                    Locked: {QUALIFICATION_STAGE_ORDER[activeIdx - 1]} must be PASSED before {qualStageDraft.stage} can be approved.
                  </p>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={prevLocked || !canEdit}
                    onClick={async () => {
                      await updateEquipmentQualificationStage({
                        eqpId: qualEquipment.id,
                        stage: qualStageDraft.stage,
                        status: 'PASSED',
                        protocolNo: qualStageDraft.protocolNo,
                        executionDate: qualStageDraft.executionDate,
                        remarks: qualStageDraft.remarks,
                        qaApprove: canApprove,
                      });
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 disabled:opacity-40 text-white rounded"
                  >
                    Approve &amp; Pass {qualStageDraft.stage}
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal: Create PM Schedule */}
      {showPmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">New Preventive Maintenance Schedule</h3>
              <button type="button" onClick={() => setShowPmModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Equipment</label>
                <select value={pmForm.equipmentId} onChange={(e) => setPmForm({ ...pmForm, equipmentId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {equipment.map((e) => <option key={e.id} value={e.id}>{e.equipmentCode} — {e.name}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Frequency</label>
                  <select value={pmForm.frequency} onChange={(e) => setPmForm({ ...pmForm, frequency: e.target.value as PmMaintenanceSchedule['frequency'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="DAILY">DAILY</option>
                    <option value="WEEKLY">WEEKLY</option>
                    <option value="MONTHLY">MONTHLY</option>
                    <option value="QUARTERLY">QUARTERLY</option>
                    <option value="ANNUAL">ANNUAL</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold mb-1">First Due Date</label>
                  <input type="date" value={pmForm.nextDueDate} onChange={(e) => setPmForm({ ...pmForm, nextDueDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Checklist Items (one per line)</label>
                <textarea rows={3} value={pmForm.checklistText} onChange={(e) => setPmForm({ ...pmForm, checklistText: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPmModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await createPmSchedule({
                    equipmentId: pmForm.equipmentId,
                    frequency: pmForm.frequency,
                    nextDueDate: pmForm.nextDueDate,
                    checklistLabels: pmForm.checklistText.split('\n').map((s) => s.trim()).filter(Boolean),
                    remarks: pmForm.remarks,
                  });
                  setShowPmModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Create Schedule
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Execute PM Checklist */}
      {execPmTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Execute PM — {execPmTarget.scheduleCode}</h3>
              <button type="button" onClick={() => setExecPmTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-2 text-xs">
              {execPmChecks.map((item, idx) => (
                <label key={idx} className="flex items-center gap-2 rounded border border-slate-200 dark:border-slate-800 p-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={item.done}
                    onChange={(e) =>
                      setExecPmChecks((prev) => prev.map((x, i) => (i === idx ? { ...x, done: e.target.checked } : x)))
                    }
                  />
                  <span>{item.label}</span>
                </label>
              ))}
              <div>
                <label className="block font-semibold mb-1 mt-2">Completion Remarks</label>
                <input value={execPmRemarks} onChange={(e) => setExecPmRemarks(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setExecPmTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const updated = await completePmSchedule({
                    scheduleId: execPmTarget.id,
                    checklistItems: execPmChecks,
                    remarks: execPmRemarks,
                  });
                  setExecPmTarget(null);
                  if (updated) {
                    setStatusLabel({
                      kind: 'MAINTENANCE',
                      code: updated.equipmentCode,
                      name: updated.equipmentName,
                      dateLabel: 'Last Done Date',
                      dateValue: updated.lastDoneDate || new Date().toISOString().slice(0, 10),
                      nextDueDate: updated.nextDueDate,
                      doneBy: updated.doneBy || activeUser?.name || 'Engineer',
                      status: updated.status,
                    });
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded"
              >
                Complete &amp; Print Tag
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Log Calibration / Daily Verification */}
      {showCalModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Calibration &amp; Daily Verification Entry</h3>
              <button type="button" onClick={() => setShowCalModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
              <div className="col-span-2 sm:col-span-1">
                <label className="block font-semibold mb-1">Instrument / Balance</label>
                <select value={calForm.equipmentId} onChange={(e) => setCalForm({ ...calForm, equipmentId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {equipment.map((e) => <option key={e.id} value={e.id}>{e.equipmentCode} — {e.name}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Regulatory Category</label>
                <select
                  value={calForm.category}
                  onChange={(e) => {
                    const cat = e.target.value as NonNullable<CalibrationRecord['category']>;
                    setCalForm((f) => ({ ...f, category: cat, testPoints: buildCalPreset(cat) }));
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="WEIGHING_BALANCE">Analytical &amp; Weighing Balance</option>
                  <option value="MACHINE_EQUIPMENT">Machine &amp; Equipment</option>
                  <option value="MATERIAL_PRODUCT">Material &amp; Product Testing</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Standard Tag</label>
                <select
                  value={calForm.standardTag}
                  onChange={(e) => setCalForm({ ...calForm, standardTag: e.target.value as NonNullable<CalibrationRecord['standardTag']> })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="USP_41_1251">USP &lt;41&gt; / &lt;1251&gt;</option>
                  <option value="WHO_GMP">WHO-GMP</option>
                  <option value="FDA_21_CFR_PART_11">FDA 21 CFR Part 11</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Type</label>
                <select value={calForm.recordType} onChange={(e) => setCalForm({ ...calForm, recordType: e.target.value as CalibrationRecord['recordType'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="DAILY_VERIFICATION">Daily Verification</option>
                  <option value="CALIBRATION">Periodic Calibration</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Certificate Ref</label>
                <input value={calForm.certificateRef} onChange={(e) => setCalForm({ ...calForm, certificateRef: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Calibration Date</label>
                <input type="date" value={calForm.calibrationDate} onChange={(e) => setCalForm({ ...calForm, calibrationDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Next Due Date</label>
                <input type="date" value={calForm.nextDueDate} onChange={(e) => setCalForm({ ...calForm, nextDueDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              {calForm.category === 'WEIGHING_BALANCE' && (
                <div>
                  <label className="block font-semibold mb-1">Repeatability SD (g)</label>
                  <input
                    type="number"
                    step="0.0001"
                    value={calForm.repeatabilitySd}
                    onChange={(e) => setCalForm({ ...calForm, repeatabilitySd: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
                  />
                  <div className="text-[10px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono">
                    USP &lt;41&gt; Min Wt: {round4(mul4(calForm.repeatabilitySd || 0, 2000))} g
                  </div>
                </div>
              )}
              {calForm.category === 'MACHINE_EQUIPMENT' && (
                <div>
                  <label className="block font-semibold mb-1">IQ / OQ / PQ Status</label>
                  <input
                    value={calForm.iqOqPqStatus}
                    onChange={(e) => setCalForm({ ...calForm, iqOqPqStatus: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              )}
              <div className="col-span-2 sm:col-span-3">
                <label className="block font-semibold mb-1">21 CFR Part 11 Reason for Entry / E-Signature Statement *</label>
                <input
                  value={calForm.reasonForEntry}
                  onChange={(e) => setCalForm({ ...calForm, reasonForEntry: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold">Standard Weight / Test Points (Auto Pass/Fail)</span>
                <button
                  type="button"
                  onClick={() =>
                    setCalForm((f) => ({
                      ...f,
                      testPoints: [
                        ...f.testPoints,
                        { parameter: 'New Check', standardWeightOrRef: 'Std Ref', nominalValue: 50, toleranceMin: 49.95, toleranceMax: 50.05, actualReading: 50, unit: 'g' },
                      ],
                    }))
                  }
                  className="text-[11px] font-semibold text-[#0A6ED1] hover:underline"
                >
                  + Add Test Point
                </button>
              </div>
              {calForm.testPoints.map((tp, idx) => {
                const pass = tp.actualReading >= tp.toleranceMin && tp.actualReading <= tp.toleranceMax;
                return (
                  <div key={idx} className="grid grid-cols-6 gap-2 items-center rounded border border-slate-200 dark:border-slate-800 p-2">
                    <input value={tp.parameter} onChange={(e) => setCalForm((f) => ({ ...f, testPoints: f.testPoints.map((x, i) => (i === idx ? { ...x, parameter: e.target.value } : x)) }))} className="col-span-2 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" placeholder="Parameter" />
                    <input type="number" step="0.001" value={tp.toleranceMin} onChange={(e) => setCalForm((f) => ({ ...f, testPoints: f.testPoints.map((x, i) => (i === idx ? { ...x, toleranceMin: Number(e.target.value) } : x)) }))} className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" placeholder="Min" />
                    <input type="number" step="0.001" value={tp.toleranceMax} onChange={(e) => setCalForm((f) => ({ ...f, testPoints: f.testPoints.map((x, i) => (i === idx ? { ...x, toleranceMax: Number(e.target.value) } : x)) }))} className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" placeholder="Max" />
                    <input type="number" step="0.001" value={tp.actualReading} onChange={(e) => setCalForm((f) => ({ ...f, testPoints: f.testPoints.map((x, i) => (i === idx ? { ...x, actualReading: Number(e.target.value) } : x)) }))} className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" placeholder="Actual" />
                    <span className={`text-center font-bold ${pass ? 'text-emerald-600' : 'text-rose-600'}`}>{pass ? 'PASS' : 'FAIL'}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCalModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  const created = await createCalibrationRecord({
                    ...calForm,
                    minWeightUsp41: calForm.category === 'WEIGHING_BALANCE' ? round4(mul4(calForm.repeatabilitySd || 0, 2000)) : undefined,
                  });
                  setShowCalModal(false);
                  if (created) {
                    setStatusLabel({
                      kind: 'CALIBRATION',
                      code: created.equipmentCode,
                      name: created.equipmentName,
                      dateLabel: 'Calibration Date',
                      dateValue: created.calibrationDate,
                      nextDueDate: created.nextDueDate,
                      doneBy: created.calibratedBy,
                      qaVerifiedBy: created.qaVerifiedBy,
                      status: created.overallResult,
                    });
                  }
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                E-Sign, Save &amp; Print Cal Label
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 21 CFR Part 11 Immutable Audit Trail Modal */}
      {auditTrailTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[85vh] overflow-y-auto p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold flex items-center gap-1.5">
                  <History className="w-4 h-4 text-[#0A6ED1]" />
                  21 CFR Part 11 Audit Trail — {auditTrailTarget.calibrationNo}
                </h3>
                <div className="text-[11px] text-slate-500">
                  {auditTrailTarget.equipmentCode} · {auditTrailTarget.equipmentName}
                </div>
              </div>
              <button type="button" onClick={() => setAuditTrailTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <table className="w-full text-left border-collapse text-[11px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 uppercase text-slate-500">
                  <th className="py-2 px-2">Timestamp (UTC)</th>
                  <th className="py-2 px-2">User</th>
                  <th className="py-2 px-2">Field</th>
                  <th className="py-2 px-2">Old → New</th>
                  <th className="py-2 px-2">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {(auditTrailTarget.part11AuditTrail ?? []).map((entry, idx) => (
                  <tr key={idx}>
                    <td className="py-2 px-2 font-mono">{new Date(entry.timestamp).toLocaleString()}</td>
                    <td className="py-2 px-2">
                      <div className="font-semibold">{entry.userName}</div>
                      <div className="text-[10px] font-mono text-slate-400">{entry.userId}</div>
                    </td>
                    <td className="py-2 px-2 font-mono">{entry.field}</td>
                    <td className="py-2 px-2 font-mono">
                      <span className="text-slate-400">{entry.oldValue}</span> → <strong className="text-slate-900 dark:text-white">{entry.newValue}</strong>
                    </td>
                    <td className="py-2 px-2 text-slate-600 dark:text-slate-300">{entry.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex justify-end">
              <button type="button" onClick={() => setAuditTrailTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {statusLabel && (
        <PrintableStatusLabelModal
          {...statusLabel}
          org={activeOrganisation}
          onClose={() => setStatusLabel(null)}
        />
      )}
      {qrLabelData && (
        <UniversalLabelPrintModal
          data={qrLabelData}
          onClose={() => setQrLabelData(null)}
        />
      )}
    </div>
  );
};
