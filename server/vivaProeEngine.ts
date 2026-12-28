import crypto from 'node:crypto';
import type { ErpDatabaseState, ErpUser } from '../src/types/erp.ts';
import type {
  VivaAssayCategory,
  VivaAssayMaster,
  VivaAuditEvent,
  VivaCalibration,
  VivaDashboardSummary,
  VivaIntegrationConfig,
  VivaMessageProtocol,
  VivaParsedInstrumentResult,
  VivaProeStoreState,
  VivaQcRun,
  VivaReagentLot,
} from '../src/types/vivaProe.ts';

export class VivaGuardError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = 'VivaGuardError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function createEmptyVivaState(): VivaProeStoreState {
  return {
    analyzers: [],
    assays: [],
    samples: [],
    trackingEvents: [],
    testRequests: [],
    reagentLots: [],
    reagentConsumptions: [],
    calibrations: [],
    qcRuns: [],
    processingQueue: [],
    instrumentMessages: [],
    testResults: [],
    resultReviews: [],
    reports: [],
    maintenanceLogs: [],
    auditEvents: [],
    configs: [],
  };
}

export function ensureVivaState(db: ErpDatabaseState): VivaProeStoreState {
  if (!db.vivaProe) {
    db.vivaProe = createEmptyVivaState();
  }
  const s = db.vivaProe;
  s.analyzers ??= [];
  s.assays ??= [];
  s.samples ??= [];
  s.trackingEvents ??= [];
  s.testRequests ??= [];
  s.reagentLots ??= [];
  s.reagentConsumptions ??= [];
  s.calibrations ??= [];
  s.qcRuns ??= [];
  s.processingQueue ??= [];
  s.instrumentMessages ??= [];
  s.testResults ??= [];
  s.resultReviews ??= [];
  s.reports ??= [];
  s.maintenanceLogs ??= [];
  s.auditEvents ??= [];
  s.configs ??= [];
  return s;
}

export function getOrCreateVivaConfig(viva: VivaProeStoreState, orgId: string): VivaIntegrationConfig {
  const existing = viva.configs.find((c) => c.organisation_id === orgId);
  if (existing) return existing;
  return {
    organisation_id: orgId,
    enabledProtocols: ['CSV_IMPORT', 'JSON_IMPORT'],
    defaultLaboratoryName: 'Toxicology & TDM Laboratory',
    vendorConfirmationNote:
      'Vendor confirmation pending: verify physical Viva-ProE model, software version, and manufacturer interface manual before enabling HL7/ASTM live connectivity.',
    requirePasswordOnApproval: true,
    enforceMakerCheckerSoD: true,
    blockExpiredReagents: true,
    blockUnvalidatedAssays: true,
    blockInvalidCalibration: true,
    blockFailedQc: true,
    assayCodeMappings: [],
    updatedBy: 'SYSTEM_DEFAULT',
    updatedAt: new Date().toISOString(),
  };
}

export function computeVivaHash(payload: Record<string, unknown>): string {
  const sorted = Object.keys(payload)
    .sort()
    .reduce<Record<string, unknown>>((acc, k) => {
      acc[k] = payload[k];
      return acc;
    }, {});
  return crypto.createHash('sha256').update(JSON.stringify(sorted)).digest('hex');
}

export function appendVivaAudit(
  viva: VivaProeStoreState,
  params: {
    orgId: string;
    entityType: string;
    entityId: string;
    action: string;
    actor: ErpUser;
    reason?: string;
    beforeSnapshot?: unknown;
    afterSnapshot?: unknown;
    signatureRef?: string;
  }
): VivaAuditEvent {
  const tenantEvents = viva.auditEvents.filter((e) => e.organisation_id === params.orgId);
  const prevHash = tenantEvents.length > 0 ? tenantEvents[tenantEvents.length - 1].entryHash : 'GENESIS';
  const id = `vaud-${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();
  const entryHash = computeVivaHash({
    id,
    orgId: params.orgId,
    entityType: params.entityType,
    entityId: params.entityId,
    action: params.action,
    actorUserId: params.actor.id,
    reason: params.reason || '',
    signatureRef: params.signatureRef || '',
    prevHash,
    createdAt,
  });

  const event: VivaAuditEvent = {
    id,
    organisation_id: params.orgId,
    entityType: params.entityType,
    entityId: params.entityId,
    action: params.action,
    actorUserId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.actor.roleTitle || params.actor.roleTemplate,
    reason: params.reason || '',
    ...(params.beforeSnapshot !== undefined ? { beforeSnapshot: params.beforeSnapshot } : {}),
    ...(params.afterSnapshot !== undefined ? { afterSnapshot: params.afterSnapshot } : {}),
    signatureRef: params.signatureRef || '',
    prevHash,
    entryHash,
    createdAt,
  };
  viva.auditEvents.push(event);
  return event;
}

export function verifyVivaAuditIntegrity(events: VivaAuditEvent[]): {
  valid: boolean;
  checkedCount: number;
  brokenAtId: string | null;
} {
  let prevHash = 'GENESIS';
  for (const ev of events) {
    if (ev.prevHash !== prevHash) {
      return { valid: false, checkedCount: events.length, brokenAtId: ev.id };
    }
    const expected = computeVivaHash({
      id: ev.id,
      orgId: ev.organisation_id,
      entityType: ev.entityType,
      entityId: ev.entityId,
      action: ev.action,
      actorUserId: ev.actorUserId,
      reason: ev.reason || '',
      signatureRef: ev.signatureRef || '',
      prevHash: ev.prevHash,
      createdAt: ev.createdAt,
    });
    if (expected !== ev.entryHash) {
      return { valid: false, checkedCount: events.length, brokenAtId: ev.id };
    }
    prevHash = ev.entryHash;
  }
  return { valid: true, checkedCount: events.length, brokenAtId: null };
}

/**
 * Evaluates configured Westgard multirules using ONLY explicitly validated assay mean & SD.
 * Never invents target values or acceptance ranges.
 */
export function evaluateWestgardRules(params: {
  measuredValue: number;
  configuredMean: number | null;
  configuredSd: number | null;
  enabledRules: string[];
  recentZScores: number[];
}): {
  zScore: number | null;
  flags: string[];
  status: 'PENDING_CONFIG' | 'IN_CONTROL' | 'WARNING' | 'OUT_OF_CONTROL';
} {
  const { measuredValue, configuredMean, configuredSd, enabledRules, recentZScores } = params;
  if (
    configuredMean === null ||
    configuredSd === null ||
    !Number.isFinite(configuredMean) ||
    !Number.isFinite(configuredSd) ||
    configuredSd <= 0
  ) {
    return { zScore: null, flags: [], status: 'PENDING_CONFIG' };
  }

  const z = Number(((measuredValue - configuredMean) / configuredSd).toFixed(4));
  const absZ = Math.abs(z);
  const rules = new Set(enabledRules.length > 0 ? enabledRules : ['1_2s', '1_3s', '2_2s', 'R_4s']);
  const flags: string[] = [];
  let rejected = false;
  let warning = false;

  if (rules.has('1_3s') && absZ > 3) {
    flags.push('1_3s');
    rejected = true;
  }
  if (rules.has('1_2s') && absZ > 2 && absZ <= 3) {
    flags.push('1_2s');
    warning = true;
  }
  const prev = recentZScores.length > 0 ? recentZScores[recentZScores.length - 1] : null;
  if (rules.has('2_2s') && prev !== null) {
    if ((z > 2 && prev > 2) || (z < -2 && prev < -2)) {
      flags.push('2_2s');
      rejected = true;
    }
  }
  if (rules.has('R_4s') && prev !== null && Math.abs(z - prev) > 4) {
    flags.push('R_4s');
    rejected = true;
  }
  if (rules.has('4_1s') && recentZScores.length >= 3) {
    const window4 = [...recentZScores.slice(-3), z];
    if (window4.every((v) => v > 1) || window4.every((v) => v < -1)) {
      flags.push('4_1s');
      rejected = true;
    }
  }
  if (rules.has('10_x') && recentZScores.length >= 9) {
    const window10 = [...recentZScores.slice(-9), z];
    if (window10.every((v) => v > 0) || window10.every((v) => v < 0)) {
      flags.push('10_x');
      rejected = true;
    }
  }

  return {
    zScore: z,
    flags,
    status: rejected ? 'OUT_OF_CONTROL' : warning ? 'WARNING' : 'IN_CONTROL',
  };
}

export function isReagentLotUsable(
  lot: VivaReagentLot | undefined,
  nowIsoDate: string
): { ok: boolean; reason: string } {
  if (!lot) return { ok: false, reason: 'No reagent lot linked.' };
  if (lot.qaReleaseStatus !== 'RELEASED') {
    return { ok: false, reason: `Reagent lot ${lot.lotNumber} is ${lot.qaReleaseStatus} (QA release required).` };
  }
  if (lot.expiryDate && lot.expiryDate < nowIsoDate) {
    return { ok: false, reason: `Reagent lot ${lot.lotNumber} expired on ${lot.expiryDate}.` };
  }
  if (lot.openedDate && lot.inUseStabilityDays && lot.inUseStabilityDays > 0) {
    const openedMs = Date.parse(lot.openedDate);
    if (Number.isFinite(openedMs)) {
      const stabilityEnd = new Date(openedMs + lot.inUseStabilityDays * 86_400_000).toISOString().slice(0, 10);
      if (stabilityEnd < nowIsoDate) {
        return { ok: false, reason: `Reagent lot ${lot.lotNumber} exceeded in-use stability (${stabilityEnd}).` };
      }
    }
  }
  if (lot.availableQty <= 0) {
    return { ok: false, reason: `Reagent lot ${lot.lotNumber} has zero available quantity.` };
  }
  return { ok: true, reason: 'Reagent lot verified.' };
}

export function isCalibrationValid(
  cal: VivaCalibration | undefined,
  nowIso: string
): { ok: boolean; reason: string } {
  if (!cal) return { ok: false, reason: 'No approved calibration record linked.' };
  if (cal.status !== 'APPROVED') {
    return { ok: false, reason: `Calibration ${cal.calibrationNumber} is ${cal.status} (Supervisor approval required).` };
  }
  if (cal.validUntil && cal.validUntil < nowIso) {
    return { ok: false, reason: `Calibration ${cal.calibrationNumber} expired at ${cal.validUntil}.` };
  }
  return { ok: true, reason: 'Calibration verified.' };
}

export function isQcRunPassing(qc: VivaQcRun | undefined): { ok: boolean; reason: string } {
  if (!qc) return { ok: false, reason: 'No QC run record linked.' };
  if (qc.evaluationStatus === 'OUT_OF_CONTROL') {
    return { ok: false, reason: `QC run ${qc.qcRunNumber} is OUT_OF_CONTROL (${qc.westgardFlags.join(', ') || 'rule violation'}).` };
  }
  if (qc.approvalStatus !== 'APPROVED') {
    return { ok: false, reason: `QC run ${qc.qcRunNumber} is ${qc.approvalStatus} (QC approval required).` };
  }
  return { ok: true, reason: 'QC run verified.' };
}

export function evaluateAssayReleaseGates(params: {
  assay: VivaAssayMaster | undefined;
  reagentLot: VivaReagentLot | undefined;
  calibration: VivaCalibration | undefined;
  qcRun: VivaQcRun | undefined;
  config: VivaIntegrationConfig;
  nowIso?: string;
}): {
  canProcess: boolean;
  canRelease: boolean;
  reagentCheck: 'PASS' | 'BLOCKED' | 'PENDING';
  calibrationCheck: 'PASS' | 'BLOCKED' | 'PENDING';
  qcCheck: 'PASS' | 'BLOCKED' | 'PENDING';
  blockers: string[];
} {
  const nowIso = params.nowIso || new Date().toISOString();
  const todayDate = nowIso.slice(0, 10);
  const blockers: string[] = [];

  if (!params.assay) {
    blockers.push('Assay master record not found.');
  } else if (params.config.blockUnvalidatedAssays && params.assay.validationStatus !== 'VALIDATED') {
    blockers.push(`Assay ${params.assay.assayCode} validation status is ${params.assay.validationStatus}.`);
  }

  let reagentCheck: 'PASS' | 'BLOCKED' | 'PENDING' = 'PENDING';
  if (params.reagentLot) {
    const r = isReagentLotUsable(params.reagentLot, todayDate);
    reagentCheck = r.ok ? 'PASS' : 'BLOCKED';
    if (!r.ok && params.config.blockExpiredReagents) blockers.push(r.reason);
  } else if (params.config.blockExpiredReagents) {
    reagentCheck = 'PENDING';
    blockers.push('Approved reagent lot must be linked.');
  }

  let calibrationCheck: 'PASS' | 'BLOCKED' | 'PENDING' = 'PENDING';
  if (params.calibration) {
    const c = isCalibrationValid(params.calibration, nowIso);
    calibrationCheck = c.ok ? 'PASS' : 'BLOCKED';
    if (!c.ok && params.config.blockInvalidCalibration) blockers.push(c.reason);
  } else if (params.config.blockInvalidCalibration) {
    calibrationCheck = 'PENDING';
    blockers.push('Approved, unexpired calibration must be linked.');
  }

  let qcCheck: 'PASS' | 'BLOCKED' | 'PENDING' = 'PENDING';
  const qcRequired = params.assay?.qcRequired ?? true;
  if (!qcRequired) {
    qcCheck = 'PASS';
  } else if (params.qcRun) {
    const q = isQcRunPassing(params.qcRun);
    qcCheck = q.ok ? 'PASS' : 'BLOCKED';
    if (!q.ok && params.config.blockFailedQc) blockers.push(q.reason);
  } else if (params.config.blockFailedQc) {
    qcCheck = 'PENDING';
    blockers.push('Approved in-control QC run must be linked.');
  }

  const ok = blockers.length === 0;
  return {
    canProcess: ok,
    canRelease: ok,
    reagentCheck,
    calibrationCheck,
    qcCheck,
    blockers,
  };
}

/**
 * Extensible instrument message parser & validator for HL7 v2, ASTM E1394, CSV, and JSON imports.
 * Strictly validates format and required fields — NEVER fabricates missing readings.
 */
export function parseAndValidateInstrumentMessage(params: {
  protocol: VivaMessageProtocol;
  rawPayload: string;
  sourceInstrumentId: string;
  assayMappings: Array<{ instrumentCode: string; assayCode: string; unitMapping: string }>;
}): {
  messageId: string;
  messageHash: string;
  instrumentSampleId: string;
  parsedRecords: VivaParsedInstrumentResult[];
  validationErrors: string[];
  ackCode: 'AA' | 'AE' | 'AR';
} {
  const raw = params.rawPayload.trim();
  const messageHash = crypto
    .createHash('sha256')
    .update(`${params.protocol}|${params.sourceInstrumentId}|${raw}`)
    .digest('hex');
  const mapLookup = new Map(
    params.assayMappings.map((m) => [m.instrumentCode.trim().toUpperCase(), m])
  );
  const errors: string[] = [];
  const parsed: VivaParsedInstrumentResult[] = [];
  let messageId = `MSG-${messageHash.slice(0, 12).toUpperCase()}`;
  let instrumentSampleId = '';

  if (!raw) {
    return {
      messageId,
      messageHash,
      instrumentSampleId: '',
      parsedRecords: [],
      validationErrors: ['Empty message payload rejected.'],
      ackCode: 'AR',
    };
  }

  if (params.protocol === 'HL7_V2') {
    const lines = raw.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.some((l) => l.startsWith('MSH|'))) {
      errors.push('Invalid HL7 v2 message: missing MSH header segment.');
    } else {
      const msh = lines.find((l) => l.startsWith('MSH|'))!.split('|');
      if (msh[9]?.trim()) messageId = msh[9].trim();
      for (const line of lines) {
        const seg = line.split('|');
        if (seg[0] === 'OBR' && seg[2]?.trim()) {
          instrumentSampleId = seg[2].trim();
        } else if (seg[0] === 'OBX') {
          const rawCode = (seg[3] || '').split('^')[0]?.trim();
          const val = (seg[5] || '').trim();
          const unit = (seg[6] || '').trim();
          const flag = (seg[8] || '').trim();
          const status = (seg[11] || 'F').trim();
          if (!rawCode || !val) {
            errors.push(`Invalid OBX segment: assay code and result value are required ("${line.slice(0, 60)}").`);
            continue;
          }
          const mapped = mapLookup.get(rawCode.toUpperCase());
          parsed.push({
            instrumentSampleId,
            assayCode: mapped?.assayCode || rawCode,
            resultValue: val,
            units: mapped?.unitMapping || unit,
            flags: flag ? flag.split('^').filter(Boolean) : [],
            instrumentStatus: status,
          });
        }
      }
      if (!instrumentSampleId) errors.push('Invalid HL7 v2 message: missing sample ID in OBR-2.');
      if (parsed.length === 0) errors.push('Invalid HL7 v2 message: no valid OBX result segments found.');
    }
  } else if (params.protocol === 'ASTM_E1394') {
    const lines = raw.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.some((l) => l.startsWith('H|') || l.startsWith('1H|'))) {
      errors.push('Invalid ASTM E1394 message: missing Header (H|) record.');
    } else {
      for (const line of lines) {
        const clean = line.replace(/^\d+/, '');
        const f = clean.split('|');
        if (f[0] === 'O' && f[2]?.trim()) {
          instrumentSampleId = f[2].trim();
        } else if (f[0] === 'R') {
          const rawCode = (f[2] || '').split('^').filter(Boolean).pop()?.trim() || '';
          const val = (f[3] || '').trim();
          const unit = (f[4] || '').trim();
          const flag = (f[6] || '').trim();
          const status = (f[8] || 'F').trim();
          if (!rawCode || !val) {
            errors.push(`Invalid ASTM R record: assay code and result value required ("${line.slice(0, 60)}").`);
            continue;
          }
          const mapped = mapLookup.get(rawCode.toUpperCase());
          parsed.push({
            instrumentSampleId,
            assayCode: mapped?.assayCode || rawCode,
            resultValue: val,
            units: mapped?.unitMapping || unit,
            flags: flag ? [flag] : [],
            instrumentStatus: status,
          });
        }
      }
      if (!instrumentSampleId) errors.push('Invalid ASTM message: missing specimen ID in O-2.');
      if (parsed.length === 0) errors.push('Invalid ASTM message: no valid R result records found.');
    }
  } else if (params.protocol === 'CSV_IMPORT') {
    const lines = raw.split(/\r\n|\r|\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) {
      errors.push('Invalid CSV import: header row and at least one data row are required (sample_id,assay_code,result_value,units,flags).');
    } else {
      const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
      const iSample = headers.indexOf('sample_id');
      const iAssay = headers.indexOf('assay_code');
      const iVal = headers.indexOf('result_value');
      const iUnit = headers.indexOf('units');
      const iFlag = headers.indexOf('flags');
      if (iSample < 0 || iAssay < 0 || iVal < 0) {
        errors.push('Invalid CSV header: required columns sample_id, assay_code, result_value.');
      } else {
        for (let i = 1; i < lines.length; i++) {
          const cols = lines[i].split(',').map((c) => c.trim());
          const sId = cols[iSample] || '';
          const rawCode = cols[iAssay] || '';
          const val = cols[iVal] || '';
          if (!sId || !rawCode || !val) {
            errors.push(`CSV row ${i + 1}: sample_id, assay_code, and result_value are required.`);
            continue;
          }
          if (!instrumentSampleId) instrumentSampleId = sId;
          const mapped = mapLookup.get(rawCode.toUpperCase());
          parsed.push({
            instrumentSampleId: sId,
            assayCode: mapped?.assayCode || rawCode,
            resultValue: val,
            units: mapped?.unitMapping || (iUnit >= 0 ? cols[iUnit] || '' : ''),
            flags: iFlag >= 0 && cols[iFlag] ? cols[iFlag].split(';').filter(Boolean) : [],
            instrumentStatus: 'IMPORTED',
          });
        }
      }
    }
  } else {
    // JSON_IMPORT
    try {
      const data = JSON.parse(raw) as {
        messageId?: string;
        sampleId?: string;
        results?: Array<{ assayCode?: string; resultValue?: string | number; units?: string; flags?: string[]; status?: string }>;
      };
      if (data.messageId) messageId = String(data.messageId).trim();
      if (data.sampleId) instrumentSampleId = String(data.sampleId).trim();
      const rows = Array.isArray(data.results) ? data.results : [];
      if (rows.length === 0) {
        errors.push('Invalid JSON import: results array must contain at least one entry.');
      }
      for (const r of rows) {
        const rawCode = String(r?.assayCode || '').trim();
        const val = r?.resultValue !== undefined && r?.resultValue !== null ? String(r.resultValue).trim() : '';
        if (!rawCode || !val) {
          errors.push('Invalid JSON result row: assayCode and resultValue are required.');
          continue;
        }
        const mapped = mapLookup.get(rawCode.toUpperCase());
        parsed.push({
          instrumentSampleId,
          assayCode: mapped?.assayCode || rawCode,
          resultValue: val,
          units: mapped?.unitMapping || String(r?.units || '').trim(),
          flags: Array.isArray(r?.flags) ? r.flags.map(String) : [],
          instrumentStatus: String(r?.status || 'IMPORTED'),
        });
      }
      if (!instrumentSampleId) errors.push('Invalid JSON import: sampleId is required.');
    } catch {
      errors.push('Malformed JSON payload.');
    }
  }

  return {
    messageId,
    messageHash,
    instrumentSampleId,
    parsedRecords: parsed,
    validationErrors: errors,
    ackCode: errors.length > 0 ? 'AE' : 'AA',
  };
}

export function buildVivaDashboard(
  viva: VivaProeStoreState,
  orgId: string,
  filters?: {
    laboratory?: string;
    department?: string;
    dateFrom?: string;
    dateTo?: string;
    analyzerPk?: string;
    category?: VivaAssayCategory | '';
    status?: string;
  }
): VivaDashboardSummary {
  const today = new Date().toISOString().slice(0, 10);
  const in30Days = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);

  let samples = viva.samples.filter((s) => s.organisation_id === orgId);
  let requests = viva.testRequests.filter((r) => r.organisation_id === orgId);
  let queue = viva.processingQueue.filter((q) => q.organisation_id === orgId);
  let results = viva.testResults.filter((r) => r.organisation_id === orgId);
  let qcRuns = viva.qcRuns.filter((q) => q.organisation_id === orgId);
  const reagents = viva.reagentLots.filter((r) => r.organisation_id === orgId);
  let analyzers = viva.analyzers.filter((a) => a.organisation_id === orgId);
  let calibrations = viva.calibrations.filter((c) => c.organisation_id === orgId);
  let maintLogs = viva.maintenanceLogs.filter((m) => m.organisation_id === orgId);

  if (filters?.laboratory) {
    const lab = filters.laboratory.toLowerCase();
    samples = samples.filter((s) => s.laboratory.toLowerCase().includes(lab));
    analyzers = analyzers.filter((a) => a.laboratory.toLowerCase().includes(lab));
  }
  if (filters?.department) {
    const dept = filters.department.toLowerCase();
    samples = samples.filter((s) => s.requestingDepartment.toLowerCase().includes(dept));
    analyzers = analyzers.filter((a) => a.department.toLowerCase().includes(dept));
  }
  if (filters?.dateFrom) {
    samples = samples.filter((s) => s.collectionAt.slice(0, 10) >= filters.dateFrom!);
    results = results.filter((r) => r.processedAt.slice(0, 10) >= filters.dateFrom!);
  }
  if (filters?.dateTo) {
    samples = samples.filter((s) => s.collectionAt.slice(0, 10) <= filters.dateTo!);
    results = results.filter((r) => r.processedAt.slice(0, 10) <= filters.dateTo!);
  }
  if (filters?.analyzerPk) {
    queue = queue.filter((q) => q.analyzerPk === filters.analyzerPk);
    results = results.filter((r) => r.analyzerPk === filters.analyzerPk);
    qcRuns = qcRuns.filter((q) => q.analyzerPk === filters.analyzerPk);
    calibrations = calibrations.filter((c) => c.analyzerPk === filters.analyzerPk);
    maintLogs = maintLogs.filter((m) => m.analyzerPk === filters.analyzerPk);
  }
  if (filters?.category) {
    requests = requests.filter((r) => r.category === filters.category);
    results = results.filter((r) => r.category === filters.category);
  }
  if (filters?.status) {
    results = results.filter((r) => r.status === filters.status);
  }

  // Average turnaround time (received -> approved) from actual completed samples only
  const sampleMap = new Map(samples.map((s) => [s.id, s]));
  const tatMinutes: number[] = [];
  for (const r of results) {
    if (!r.approvedAt) continue;
    const s = sampleMap.get(r.samplePk);
    if (!s?.receivedAt) continue;
    const diff = (Date.parse(r.approvedAt) - Date.parse(s.receivedAt)) / 60_000;
    if (Number.isFinite(diff) && diff >= 0) tatMinutes.push(diff);
  }
  const avgTurnaroundMinutes =
    tatMinutes.length > 0 ? Math.round(tatMinutes.reduce((a, b) => a + b, 0) / tatMinutes.length) : null;

  // Daily (last 7 days), Weekly (last 4 weeks), Monthly (last 6 months) — real counts only
  const countBy = (items: string[], keyFn: (iso: string) => string, labels: string[]) => {
    const map = new Map<string, number>();
    labels.forEach((l) => map.set(l, 0));
    for (const iso of items) {
      const k = keyFn(iso);
      if (map.has(k)) map.set(k, (map.get(k) || 0) + 1);
    }
    return labels.map((label) => ({ label, count: map.get(label) || 0 }));
  };

  const resultDates = results.map((r) => r.processedAt);
  const dailyLabels = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.now() - (6 - i) * 86_400_000);
    return d.toISOString().slice(0, 10);
  });
  const monthLabels = Array.from({ length: 6 }, (_, i) => {
    const d = new Date();
    d.setMonth(d.getMonth() - (5 - i));
    return d.toISOString().slice(0, 7);
  });
  const weekLabels = ['W-3', 'W-2', 'W-1', 'This Wk'];
  const weekCounts = weekLabels.map((label, idx) => {
    const startMs = Date.now() - (4 - idx) * 7 * 86_400_000;
    const endMs = startMs + 7 * 86_400_000;
    const count = resultDates.filter((iso) => {
      const ms = Date.parse(iso);
      return Number.isFinite(ms) && ms >= startMs && ms < endMs;
    }).length;
    return { label, count };
  });

  const nowIso = new Date().toISOString();
  const svtInvalidCount = results.filter(
    (r) =>
      r.category === 'SPECIMEN_VALIDITY' &&
      (r.flags.some((f) => /INVALID|ADULTERATED|SUBSTITUTED/i.test(f)) ||
        /INVALID|ADULTERATED|SUBSTITUTED/i.test(r.interpretation))
  ).length;

  return {
    totalRegisteredSamples: samples.length,
    samplesReceivedToday: samples.filter((s) => s.receivedAt && s.receivedAt.slice(0, 10) === today).length,
    pendingTestRequests: requests.filter((r) => r.status === 'PENDING').length,
    samplesAwaitingProcessing: queue.filter((q) => q.status === 'QUEUED' || q.status === 'HOLD').length,
    samplesCurrentlyProcessing: queue.filter((q) => q.status === 'PROCESSING' || q.status === 'REPROCESSING').length,
    completedTests: results.filter((r) => ['COMPLETED', 'APPROVED', 'RELEASED'].includes(r.status)).length,
    pendingQcApproval: qcRuns.filter((q) => q.approvalStatus === 'PENDING_REVIEW').length,
    resultsAwaitingReview: results.filter((r) => ['COMPLETED', 'FLAGGED', 'UNDER_REVIEW'].includes(r.status)).length,
    rejectedSamples: samples.filter((s) => s.accessionStatus === 'REJECTED').length,
    invalidSpecimens: svtInvalidCount,
    reagentLowStockCount: reagents.filter((r) => r.availableQty <= r.reorderLevel || r.availableQty <= r.minStock).length,
    expiringReagentsCount: reagents.filter((r) => r.expiryDate && r.expiryDate <= in30Days).length,
    calibrationDueCount:
      analyzers.filter((a) => a.calibrationStatus === 'DUE' || a.calibrationStatus === 'EXPIRED').length +
      calibrations.filter((c) => c.status === 'APPROVED' && c.validUntil && c.validUntil < nowIso).length,
    analyzersTotal: analyzers.length,
    analyzersConfiguredReady: analyzers.filter((a) => a.status === 'MANUAL_READY').length,
    totalDowntimeMinutes: maintLogs.reduce((acc, m) => acc + (m.downtimeMinutes || 0), 0),
    avgTurnaroundMinutes,
    volumeDaily: countBy(resultDates, (iso) => iso.slice(0, 10), dailyLabels),
    volumeWeekly: weekCounts,
    volumeMonthly: countBy(resultDates, (iso) => iso.slice(0, 7), monthLabels),
  };
}
