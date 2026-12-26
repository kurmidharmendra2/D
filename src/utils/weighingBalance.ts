import Decimal from 'decimal.js';
import type {
  BalanceConnectionType,
  BalancePresetKey,
  CalibrationRecord,
  EquipmentAsset,
  WeighingBalanceConfig,
} from '../types/erp';

export interface BalancePresetDefinition {
  brand: string;
  connectionTypes: BalanceConnectionType[];
  serialConfig: {
    baudRate: number;
    dataBits: 7 | 8;
    parity: 'none' | 'even' | 'odd';
    stopBits: 1 | 2;
    lineEnding: string;
  };
  pollCommand: string;
  sampleFrame: string;
  unstableIndicator: string;
  regexPattern: string;
}

export const BALANCE_PARSER_PRESETS: Record<BalancePresetKey, BalancePresetDefinition> = {
  METTLER_TOLEDO_SICS: {
    brand: 'Mettler Toledo (MT-SICS)',
    connectionTypes: ['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: 'S\\r\\n',
    sampleFrame: 'S S     12.4500 g',
    unstableIndicator: 'S D',
    regexPattern: '^S\\s+S\\s+([+-]?\\d*\\.?\\d+)\\s*([a-zA-Z]+)$',
  },
  SARTORIUS_SBI: {
    brand: 'Sartorius (SBI Standard)',
    connectionTypes: ['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: '\\u001BP\\r\\n',
    sampleFrame: 'N     +   12.450 g  ',
    unstableIndicator: 'BLANK_UNIT',
    regexPattern: '^[NGT]\\s+([+-]?\\s*\\d*\\.?\\d+)\\s+([a-zA-Z]+)$',
  },
  OHAUS_STANDARD: {
    brand: 'Ohaus (Explorer / Adventurer / Defender)',
    connectionTypes: ['WEB_SERIAL_RS232', 'USB_HID', 'TCP_IP_BRIDGE'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: 'IP\\r\\n',
    sampleFrame: '    12.450 g    N',
    unstableIndicator: '?',
    regexPattern: '^\\s*([+-]?\\d*\\.?\\d+)\\s*([a-zA-Z]+)(?!.*\\?)',
  },
  ESSAE_STANDARD: {
    brand: 'Essae (DS / FB / AJ / Precision Series)',
    connectionTypes: ['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: 'W\\r\\n',
    sampleFrame: 'ST,GS,+0012.450,kg',
    unstableIndicator: 'US',
    regexPattern: '^ST,(?:GS|NT),([+-]?\\d*\\.?\\d+),([a-zA-Z]+)$',
  },
  AVERY_WEIGH_TRONIX: {
    brand: 'Avery Weigh-Tronix (ZM / E1000 Series)',
    connectionTypes: ['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: 'W\\r\\n',
    sampleFrame: 'G   12.45 kg OK',
    unstableIndicator: 'MO',
    regexPattern: '^[GN]\\s+([+-]?\\d*\\.?\\d+)\\s*([a-zA-Z]+)\\s+(?:OK|ST)$',
  },
  CUSTOM_GENERIC: {
    brand: 'Custom / Universal Balance',
    connectionTypes: ['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE', 'WEBSOCKET_BRIDGE', 'USB_HID'],
    serialConfig: { baudRate: 9600, dataBits: 8, parity: 'none', stopBits: 1, lineEnding: '\\r\\n' },
    pollCommand: '',
    sampleFrame: 'ST,+000.000,kg',
    unstableIndicator: 'US',
    regexPattern: '([+-]?\\d+\\.\\d+)\\s*([a-zA-Z]+)',
  },
};

export interface ParsedBalanceFrame {
  ok: boolean;
  stable: boolean;
  rawFrame: string;
  weight?: number;
  unit?: string;
  error?: string;
}

/**
 * Decode escaped serial control sequences such as "\\r\\n" or "\\u001B".
 */
export function unescapeControlSequence(raw: string): string {
  return raw
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\r/g, '\r')
    .replace(/\\n/g, '\n')
    .replace(/\\t/g, '\t');
}

function isSafeRegexPattern(pattern: string): boolean {
  if (!pattern || pattern.length > 220) return false;
  // Reject obvious catastrophic backtracking constructs
  if (/\((?:[^()]*[+*]){2,}/.test(pattern)) return false;
  try {
    // eslint-disable-next-line no-new
    new RegExp(pattern);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parse a raw frame from any configured weighing balance using its regex parser
 * and stability indicator rule. Returns stable:false when the reading is in motion.
 */
export function parseBalanceFrame(
  rawInput: string,
  config: Pick<WeighingBalanceConfig, 'regexPattern' | 'unstableIndicator'>
): ParsedBalanceFrame {
  const rawFrame = (rawInput || '').replace(/[\r\n]+/g, '').trim();
  if (!rawFrame) {
    return { ok: false, stable: false, rawFrame: '', error: 'Empty frame received from balance.' };
  }
  if (rawFrame.length > 512) {
    return { ok: false, stable: false, rawFrame: rawFrame.slice(0, 64), error: 'Frame exceeds maximum length (512 bytes).' };
  }
  if (!isSafeRegexPattern(config.regexPattern)) {
    return { ok: false, stable: false, rawFrame, error: 'Invalid or unsafe parser regex pattern.' };
  }

  const indicator = (config.unstableIndicator || '').trim();
  if (indicator && indicator !== 'BLANK_UNIT' && rawFrame.includes(indicator)) {
    return { ok: false, stable: false, rawFrame, error: `Unstable reading detected (token "${indicator}"). Wait for stability.` };
  }

  const regex = new RegExp(config.regexPattern);
  const match = regex.exec(rawFrame);
  if (!match) {
    if (indicator === 'BLANK_UNIT') {
      return { ok: false, stable: false, rawFrame, error: 'Unstable reading or missing unit (Sartorius blank-unit rule).' };
    }
    return { ok: false, stable: false, rawFrame, error: 'Frame did not match the configured parser pattern.' };
  }

  const rawNum = (match[1] ?? '').replace(/\s+/g, '');
  const unit = (match[2] ?? '').trim();

  if (indicator === 'BLANK_UNIT' && !unit) {
    return { ok: false, stable: false, rawFrame, error: 'Unstable reading (blank unit).' };
  }

  let dec: Decimal;
  try {
    dec = new Decimal(rawNum);
    if (!dec.isFinite()) throw new Error('Non-finite');
  } catch {
    return { ok: false, stable: false, rawFrame, error: `Could not parse numeric weight "${rawNum}".` };
  }

  return {
    ok: true,
    stable: true,
    rawFrame,
    weight: Number(dec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    unit: unit || 'g',
  };
}

const MASS_TO_GRAMS: Record<string, string> = {
  mg: '0.001',
  g: '1',
  gm: '1',
  gms: '1',
  gram: '1',
  grams: '1',
  kg: '1000',
  kgs: '1000',
  kilogram: '1000',
  kilograms: '1000',
  mt: '1000000',
  t: '1000000',
};

/**
 * Convert a numeric weight between mass units using exact fixed-decimal math.
 * Non-mass units (e.g., pcs/nos/ea/l) return the unchanged value rounded to 4 decimals.
 */
export function convertWeightDecimal(value: number | string, fromUnit: string, toUnit: string): number {
  const dec = new Decimal(value || 0);
  const fKey = (fromUnit || '').trim().toLowerCase();
  const tKey = (toUnit || '').trim().toLowerCase();
  if (!fKey || !tKey || fKey === tKey) {
    return Number(dec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
  }
  const fFactor = MASS_TO_GRAMS[fKey];
  const tFactor = MASS_TO_GRAMS[tKey];
  if (!fFactor || !tFactor) {
    return Number(dec.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
  }
  const grams = dec.mul(new Decimal(fFactor));
  const target = grams.div(new Decimal(tFactor));
  return Number(target.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
}

export function subtractWeightDecimal(gross: number | string, tare: number | string): number {
  const g = new Decimal(gross || 0);
  const t = new Decimal(tare || 0);
  return Number(g.minus(t).toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4));
}

export interface WeightToleranceResult {
  targetWeight: number;
  capturedNet: number;
  toleranceMode: 'PERCENT' | 'ABSOLUTE';
  toleranceValue: number;
  minAllowed: number;
  maxAllowed: number;
  delta: number;
  deltaPct: number;
  withinTolerance: boolean;
  status: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE';
}

/**
 * Fixed-decimal tolerance enforcement for captured Net Dispensed Weight vs Target Weight.
 */
export function evaluateWeightTolerance(params: {
  netWeight: number | string;
  targetWeight: number | string;
  toleranceMode: 'PERCENT' | 'ABSOLUTE';
  toleranceValue: number | string;
}): WeightToleranceResult {
  const target = new Decimal(params.targetWeight || 0);
  const net = new Decimal(params.netWeight || 0);
  const tolVal = new Decimal(params.toleranceValue || 0).abs();

  const band =
    params.toleranceMode === 'PERCENT'
      ? target.abs().mul(tolVal).div(100)
      : tolVal;

  const minD = target.minus(band);
  const maxD = target.plus(band);
  const deltaD = net.minus(target);
  const deltaPctD = target.isZero() ? new Decimal(0) : deltaD.div(target).mul(100);
  const within = target.gt(0) && net.gte(minD) && net.lte(maxD);

  return {
    targetWeight: Number(target.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    capturedNet: Number(net.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    toleranceMode: params.toleranceMode,
    toleranceValue: Number(tolVal.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    minAllowed: Number(minD.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    maxAllowed: Number(maxD.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    delta: Number(deltaD.toDecimalPlaces(4, Decimal.ROUND_HALF_UP).toFixed(4)),
    deltaPct: Number(deltaPctD.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2)),
    withinTolerance: within,
    status: within ? 'WITHIN_TOLERANCE' : 'OUT_OF_TOLERANCE',
  };
}

export interface BalanceGateValidation {
  allowed: boolean;
  dailyVerificationStatus: 'PASSED' | 'PENDING' | 'FAILED';
  reasons: string[];
  calibrationDueDate: string;
}

/**
 * Real-time Equipment/Calibration & Daily Verification Gate for Weighing Balances.
 * Blocks selection when inactive/breakdown, calibration due date passed, or daily verification pending/failed.
 */
export function validateBalanceCalibration(
  asset: EquipmentAsset | undefined | null,
  calibrationRecords: CalibrationRecord[],
  todayIso: string = new Date().toISOString().slice(0, 10)
): BalanceGateValidation {
  if (!asset) {
    return {
      allowed: false,
      dailyVerificationStatus: 'PENDING',
      reasons: ['Selected weighing balance was not found in the Equipment / Calibration registry.'],
      calibrationDueDate: 'N/A',
    };
  }

  const reasons: string[] = [];

  if (asset.operationalStatus !== 'AVAILABLE') {
    reasons.push(`Balance status is ${asset.operationalStatus} (must be AVAILABLE).`);
  }

  const calDue = (asset.calibrationDue || '').slice(0, 10);
  if (!calDue || calDue < todayIso || asset.calibrationStatus === 'OVERDUE') {
    reasons.push(`Calibration due date (${calDue || 'Missing'}) has passed or is OVERDUE.`);
  }

  const dailyRecords = calibrationRecords
    .filter(
      (r) =>
        r.recordType === 'DAILY_VERIFICATION' &&
        (r.equipmentId === asset.id || r.equipmentCode === asset.equipmentCode)
    )
    .sort((a, b) => (b.calibrationDate || '').localeCompare(a.calibrationDate || ''));

  const todayDaily = dailyRecords.find((r) => (r.calibrationDate || '').slice(0, 10) === todayIso);
  let dailyStatus: 'PASSED' | 'PENDING' | 'FAILED' = 'PENDING';

  if (todayDaily) {
    if (todayDaily.overallResult === 'PASS') {
      dailyStatus = 'PASSED';
    } else {
      dailyStatus = 'FAILED';
      reasons.push(`Daily verification failed on ${todayDaily.calibrationDate} (${todayDaily.calibrationNo}).`);
    }
  } else {
    dailyStatus = 'PENDING';
    reasons.push(`Daily balance verification is pending for today (${todayIso}). Complete it in Plant Maintenance → Calibration.`);
  }

  return {
    allowed: reasons.length === 0,
    dailyVerificationStatus: dailyStatus,
    reasons,
    calibrationDueDate: calDue || 'N/A',
  };
}

/**
 * Generates an authentic protocol frame matching the balance preset so Simulator Demo Mode
 * passes through the exact same parser pipeline as physical hardware.
 */
export function generateSimulatedBalanceFrame(
  config: Pick<WeighingBalanceConfig, 'presetKey' | 'defaultUnit'>,
  weightValue: number,
  unitOverride?: string
): string {
  const unit = (unitOverride || config.defaultUnit || 'kg').trim();
  const absDec = new Decimal(weightValue).abs();
  const sign = new Decimal(weightValue).isNegative() ? '-' : '+';

  switch (config.presetKey) {
    case 'METTLER_TOLEDO_SICS':
      return `S S     ${new Decimal(weightValue).toFixed(4)} ${unit}`;
    case 'SARTORIUS_SBI':
      return `N     ${sign}   ${absDec.toFixed(3)} ${unit}  `;
    case 'OHAUS_STANDARD':
      return `    ${new Decimal(weightValue).toFixed(3)} ${unit}    N`;
    case 'ESSAE_STANDARD':
      return `ST,GS,${sign}${absDec.toFixed(3).padStart(8, '0')},${unit}`;
    case 'AVERY_WEIGH_TRONIX':
      return `G   ${new Decimal(weightValue).toFixed(3)} ${unit} OK`;
    case 'CUSTOM_GENERIC':
    default:
      return `ST,${sign}${absDec.toFixed(3).padStart(7, '0')},${unit}`;
  }
}

interface SerialPortLike {
  open: (options: { baudRate: number; dataBits?: number; parity?: string; stopBits?: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort: () => Promise<SerialPortLike>;
  };
}

/**
 * Read a single stable weight frame directly from the configured weighing balance.
 * Supports Web Serial (RS-232/USB-Serial) and WebSocket/TCP bridge URLs.
 */
export async function captureStableWeightFromHardware(
  config: WeighingBalanceConfig,
  timeoutMs = 6000
): Promise<ParsedBalanceFrame> {
  if (config.connectionType === 'WEB_SERIAL_RS232') {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      return {
        ok: false,
        stable: false,
        rawFrame: '',
        error: 'Web Serial API is not supported in this browser. Use Chromium (Chrome/Edge) over HTTPS or configure a WebSocket Bridge.',
      };
    }

    let port: SerialPortLike | null = null;
    try {
      port = await nav.serial.requestPort();
      await port.open({
        baudRate: config.baudRate || 9600,
        dataBits: config.dataBits || 8,
        parity: config.parity || 'none',
        stopBits: config.stopBits || 1,
      });

      if (config.pollCommand && port.writable) {
        const writer = port.writable.getWriter();
        const bytes = new TextEncoder().encode(unescapeControlSequence(config.pollCommand));
        await writer.write(bytes);
        writer.releaseLock();
      }

      if (!port.readable) {
        return { ok: false, stable: false, rawFrame: '', error: 'Serial port readable stream unavailable.' };
      }

      const reader = port.readable.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      const deadline = Date.now() + timeoutMs;

      try {
        while (Date.now() < deadline) {
          const readPromise = reader.read();
          const timerPromise = new Promise<{ done: true; value: undefined }>((resolve) =>
            setTimeout(() => resolve({ done: true, value: undefined }), Math.max(250, deadline - Date.now()))
          );
          const { done, value } = await Promise.race([readPromise, timerPromise]);
          if (done || !value) break;
          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            if (!line.trim()) continue;
            const parsed = parseBalanceFrame(line, config);
            if (parsed.ok && parsed.stable) {
              return parsed;
            }
          }
        }
      } finally {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        reader.releaseLock();
      }

      return {
        ok: false,
        stable: false,
        rawFrame: buffer.trim(),
        error: 'Timed out waiting for a stable reading from the weighing balance.',
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err ?? 'Serial capture cancelled.');
      return { ok: false, stable: false, rawFrame: '', error: `Balance connection failed: ${msg}` };
    } finally {
      if (port) {
        try {
          await port.close();
        } catch {
          // ignore
        }
      }
    }
  }

  if (config.connectionType === 'WEBSOCKET_BRIDGE' || config.connectionType === 'TCP_IP_BRIDGE') {
    const url = (config.bridgeUrl || '').trim();
    if (!url || !/^wss?:\/\//i.test(url)) {
      return {
        ok: false,
        stable: false,
        rawFrame: '',
        error: 'Configure a valid ws:// or wss:// Bridge URL in Super-Super Admin Weighing Balance Setup.',
      };
    }
    return await new Promise<ParsedBalanceFrame>((resolve) => {
      let settled = false;
      const finish = (result: ParsedBalanceFrame) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          ws.close();
        } catch {
          // ignore
        }
        resolve(result);
      };

      const ws = new WebSocket(url);
      const timer = setTimeout(
        () => finish({ ok: false, stable: false, rawFrame: '', error: 'Timed out waiting for stable frame from bridge.' }),
        timeoutMs
      );

      ws.onopen = () => {
        if (config.pollCommand) {
          ws.send(unescapeControlSequence(config.pollCommand));
        }
      };
      ws.onmessage = (event) => {
        const text = typeof event.data === 'string' ? event.data : '';
        const parsed = parseBalanceFrame(text, config);
        if (parsed.ok && parsed.stable) {
          finish(parsed);
        }
      };
      ws.onerror = () => {
        finish({ ok: false, stable: false, rawFrame: '', error: `Could not reach balance bridge at ${url}.` });
      };
    });
  }

  return {
    ok: false,
    stable: false,
    rawFrame: '',
    error: 'USB HID mode requires sending a scan/print frame from the balance directly into the HID capture listener.',
  };
}
