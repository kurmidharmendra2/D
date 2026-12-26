import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Scale,
  ShieldAlert,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  BALANCE_PARSER_PRESETS,
  captureStableWeightFromHardware,
  convertWeightDecimal,
  evaluateWeightTolerance,
  generateSimulatedBalanceFrame,
  parseBalanceFrame,
  subtractWeightDecimal,
  validateBalanceCalibration,
} from '../../utils/weighingBalance';
import type { WeighingBalanceConfig } from '../../types/erp';

export interface VerifiedBalanceCapturePayload {
  balanceId: string;
  calibrationDueDate: string;
  rawBalanceReading: string;
  rawBalanceUnit: string;
  grossWeight: number;
  tareWeight: number;
  netWeight: number;
  targetWeight: number;
  toleranceValue: number;
  toleranceStatus: 'WITHIN_TOLERANCE' | 'OUT_OF_TOLERANCE';
  captureMode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE';
  overrideConfirmed?: boolean;
  Overridden_By_User_ID?: string;
  Overridden_By_Role?: string;
}

interface WeighingBalanceCaptureBoxProps {
  materialUom: string;
  targetQty: number;
  maxAvailableQty: number;
  onCaptureChange: (payload: VerifiedBalanceCapturePayload | null, isValidToSubmit: boolean) => void;
}

export const WeighingBalanceCaptureBox: React.FC<WeighingBalanceCaptureBoxProps> = ({
  materialUom,
  targetQty,
  maxAvailableQty,
  onCaptureChange,
}) => {
  const {
    activeUser,
    equipment,
    calibrationRecords,
    weighingBalances,
    isGuestMode,
    isSuperSuperAdmin,
  } = useErp();

  const isSuperAdminOverride = Boolean(
    isSuperSuperAdmin ||
      (activeUser &&
        activeUser.status === 'ACTIVE' &&
        !activeUser.isGuest &&
        (activeUser.isSuperDeveloper ||
          activeUser.isSuperAdmin ||
          activeUser.roleTemplate === 'SUPER_ADMIN'))
  );
  const canUseSimulator = isGuestMode || isSuperSuperAdmin;

  // Build unified list of selectable balances (configured balances + WEIGHING_BALANCE assets)
  const balanceOptions = useMemo(() => {
    const map = new Map<
      string,
      { balanceCode: string; name: string; config?: WeighingBalanceConfig; assetId?: string }
    >();
    for (const cfg of weighingBalances.filter((w) => w.active)) {
      map.set(cfg.balanceCode.toUpperCase(), {
        balanceCode: cfg.balanceCode,
        name: `${cfg.name} (${cfg.brand})`,
        config: cfg,
        assetId: cfg.equipmentId,
      });
    }
    for (const eq of equipment) {
      const isBal =
        eq.assetCategory === 'WEIGHING_BALANCE' ||
        /bal|weigh|scale/i.test(`${eq.equipmentCode} ${eq.name}`);
      if (!isBal) continue;
      const key = eq.equipmentCode.toUpperCase();
      if (!map.has(key)) {
        map.set(key, {
          balanceCode: eq.equipmentCode,
          name: eq.name,
          assetId: eq.id,
        });
      }
    }
    return Array.from(map.values());
  }, [weighingBalances, equipment]);

  const [selectedBalanceCode, setSelectedBalanceCode] = useState('');
  const [simulatorMode, setSimulatorMode] = useState(false);
  const [manualOverrideMode, setManualOverrideMode] = useState(false);
  const [confirmRuleBypass, setConfirmRuleBypass] = useState(false);
  const [manualNetDirect, setManualNetDirect] = useState<string>('');
  const [manualGrossText, setManualGrossText] = useState<string>('');
  const [manualTareText, setManualTareText] = useState<string>('0');
  const [capturing, setCapturing] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [tareWeight, setTareWeight] = useState<number | null>(null);
  const [grossWeight, setGrossWeight] = useState<number | null>(null);
  const [rawFrame, setRawFrame] = useState('');
  const [rawUnit, setRawUnit] = useState('');
  const [lastCaptureMode, setLastCaptureMode] = useState<
    'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE'
  >('HARDWARE');

  const selectedOption = balanceOptions.find(
    (o) => o.balanceCode.toUpperCase() === selectedBalanceCode.toUpperCase()
  );
  const linkedAsset = useMemo(() => {
    if (!selectedOption) return undefined;
    return equipment.find(
      (e) =>
        e.id === selectedOption.assetId ||
        e.equipmentCode.toUpperCase() === selectedOption.balanceCode.toUpperCase()
    );
  }, [equipment, selectedOption]);

  const activeConfig: WeighingBalanceConfig = useMemo(() => {
    if (selectedOption?.config) return selectedOption.config;
    const p = BALANCE_PARSER_PRESETS.METTLER_TOLEDO_SICS;
    return {
      id: 'default-fallback',
      organisation_id: '',
      balanceCode: selectedOption?.balanceCode ?? 'WB-DEFAULT',
      name: selectedOption?.name ?? 'Default Weighing Balance',
      presetKey: 'METTLER_TOLEDO_SICS',
      brand: p.brand,
      connectionType: p.connectionTypes[0],
      baudRate: p.serialConfig.baudRate,
      dataBits: p.serialConfig.dataBits,
      parity: p.serialConfig.parity,
      stopBits: p.serialConfig.stopBits,
      lineEnding: p.serialConfig.lineEnding,
      pollCommand: p.pollCommand,
      sampleFrame: p.sampleFrame,
      unstableIndicator: p.unstableIndicator,
      regexPattern: p.regexPattern,
      defaultUnit: 'kg',
      toleranceMode: 'PERCENT',
      toleranceValue: 1,
      active: true,
      updatedAt: '',
      updatedBy: '',
    };
  }, [selectedOption]);

  const calibrationGate = useMemo(() => {
    if (!selectedBalanceCode) return null;
    return validateBalanceCalibration(linkedAsset, calibrationRecords);
  }, [selectedBalanceCode, linkedAsset, calibrationRecords]);

  const balanceReady = Boolean(
    selectedBalanceCode &&
      calibrationGate &&
      (calibrationGate.allowed || (simulatorMode && isSuperSuperAdmin))
  );

  const netWeight =
    manualOverrideMode && isSuperAdminOverride && manualNetDirect.trim() !== '' && Number.isFinite(Number(manualNetDirect))
      ? Number(Number(manualNetDirect).toFixed(4))
      : grossWeight !== null
        ? subtractWeightDecimal(grossWeight, tareWeight ?? 0)
        : null;

  const toleranceCheck = useMemo(() => {
    if (netWeight === null || targetQty <= 0) return null;
    return evaluateWeightTolerance({
      netWeight,
      targetWeight: targetQty,
      toleranceMode: activeConfig.toleranceMode,
      toleranceValue: activeConfig.toleranceValue,
    });
  }, [netWeight, targetQty, activeConfig.toleranceMode, activeConfig.toleranceValue]);

  const emitCapture = (
    nextGross: number | null,
    nextTare: number | null,
    nextRaw: string,
    nextUnit: string,
    mode: 'HARDWARE' | 'SIMULATOR_DEMO' | 'MANUAL_SUPER_ADMIN_OVERRIDE',
    explicitNet?: number | null,
    overrideConfirmedFlag?: boolean
  ) => {
    const isManual = mode === 'MANUAL_SUPER_ADMIN_OVERRIDE' && isSuperAdminOverride;
    const effectiveNet =
      explicitNet !== undefined && explicitNet !== null
        ? Number(explicitNet.toFixed(4))
        : nextGross !== null
          ? subtractWeightDecimal(nextGross, nextTare ?? 0)
          : null;

    if (effectiveNet === null || (!isManual && (!selectedBalanceCode || !calibrationGate))) {
      onCaptureChange(null, false);
      return;
    }

    const tol = evaluateWeightTolerance({
      netWeight: effectiveNet,
      targetWeight: targetQty,
      toleranceMode: activeConfig.toleranceMode,
      toleranceValue: activeConfig.toleranceValue,
    });
    const confirmed = Boolean(overrideConfirmedFlag ?? confirmRuleBypass);
    const calOk = calibrationGate ? calibrationGate.allowed : false;
    const valid = isManual
      ? effectiveNet > 0 && ((tol.withinTolerance && effectiveNet <= maxAvailableQty) || confirmed)
      : (calOk || (mode === 'SIMULATOR_DEMO' && isSuperSuperAdmin)) &&
        tol.withinTolerance &&
        effectiveNet > 0 &&
        effectiveNet <= maxAvailableQty;

    onCaptureChange(
      {
        balanceId: selectedBalanceCode || 'MANUAL_NO_BALANCE',
        calibrationDueDate: calibrationGate?.calibrationDueDate || 'OVERRIDE',
        rawBalanceReading:
          nextRaw ||
          (isManual
            ? `MANUAL_SUPER_ADMIN_OVERRIDE G=${nextGross ?? effectiveNet} T=${nextTare ?? 0} N=${effectiveNet} ${materialUom}`
            : ''),
        rawBalanceUnit: nextUnit || materialUom,
        grossWeight: nextGross ?? effectiveNet,
        tareWeight: nextTare ?? 0,
        netWeight: effectiveNet,
        targetWeight: targetQty,
        toleranceValue: activeConfig.toleranceValue,
        toleranceStatus: tol.status,
        captureMode: mode,
        overrideConfirmed: isManual ? confirmed : undefined,
        Overridden_By_User_ID: isManual ? activeUser?.id : undefined,
        Overridden_By_Role: isManual ? activeUser?.roleTemplate : undefined,
      },
      valid
    );
  };

  useEffect(() => {
    if (grossWeight === null && !(manualOverrideMode && isSuperAdminOverride && manualNetDirect.trim() !== '')) return;
    emitCapture(
      grossWeight,
      tareWeight ?? 0,
      rawFrame,
      rawUnit,
      manualOverrideMode && isSuperAdminOverride ? 'MANUAL_SUPER_ADMIN_OVERRIDE' : lastCaptureMode,
      manualOverrideMode && isSuperAdminOverride && manualNetDirect.trim() !== '' && Number.isFinite(Number(manualNetDirect))
        ? Number(manualNetDirect)
        : undefined,
      confirmRuleBypass
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetQty, maxAvailableQty, activeConfig.toleranceMode, activeConfig.toleranceValue, confirmRuleBypass]);

  const resetCapturedWeights = () => {
    setTareWeight(null);
    setGrossWeight(null);
    setManualGrossText('');
    setManualTareText('0');
    setManualNetDirect('');
    setRawFrame('');
    setRawUnit('');
    setCaptureError('');
    onCaptureChange(null, false);
  };

  const applyManualGrossTare = (gStr: string, tStr: string) => {
    if (!isSuperAdminOverride) return;
    setManualGrossText(gStr);
    setManualTareText(tStr);
    setManualNetDirect('');
    const gNum = Number(gStr);
    const tNum = Number(tStr || '0');
    if (!Number.isFinite(gNum) || gStr.trim() === '') {
      setGrossWeight(null);
      setTareWeight(Number.isFinite(tNum) ? tNum : 0);
      onCaptureChange(null, false);
      return;
    }
    const safeT = Number.isFinite(tNum) ? tNum : 0;
    const calcNet = subtractWeightDecimal(gNum, safeT);
    setGrossWeight(gNum);
    setTareWeight(safeT);
    setLastCaptureMode('MANUAL_SUPER_ADMIN_OVERRIDE');
    const raw = `MANUAL_SUPER_ADMIN_OVERRIDE G=${gNum} T=${safeT} N=${calcNet} ${materialUom}`;
    setRawFrame(raw);
    setRawUnit(materialUom);
    emitCapture(gNum, safeT, raw, materialUom, 'MANUAL_SUPER_ADMIN_OVERRIDE', calcNet);
  };

  const applyManualNetDirect = (nStr: string) => {
    if (!isSuperAdminOverride) return;
    setManualNetDirect(nStr);
    const nNum = Number(nStr);
    if (!Number.isFinite(nNum) || nStr.trim() === '') {
      onCaptureChange(null, false);
      return;
    }
    const safeT = Number(manualTareText || '0');
    const tVal = Number.isFinite(safeT) ? safeT : 0;
    const impliedG = Number((nNum + tVal).toFixed(4));
    setGrossWeight(impliedG);
    setTareWeight(tVal);
    setManualGrossText(String(impliedG));
    setLastCaptureMode('MANUAL_SUPER_ADMIN_OVERRIDE');
    const raw = `MANUAL_SUPER_ADMIN_OVERRIDE G=${impliedG} T=${tVal} N=${nNum} ${materialUom}`;
    setRawFrame(raw);
    setRawUnit(materialUom);
    emitCapture(impliedG, tVal, raw, materialUom, 'MANUAL_SUPER_ADMIN_OVERRIDE', nNum);
  };

  const handleCapture = async (kind: 'TARE' | 'GROSS') => {
    if (!balanceReady) return;
    setCapturing(true);
    setCaptureError('');
    try {
      let frame: string;
      let mode: 'HARDWARE' | 'SIMULATOR_DEMO' = 'HARDWARE';

      if (simulatorMode && canUseSimulator) {
        mode = 'SIMULATOR_DEMO';
        const simUnit = materialUom.toLowerCase().includes('g') ? materialUom : activeConfig.defaultUnit;
        const simVal =
          kind === 'TARE'
            ? 0.5
            : Number(((tareWeight ?? 0) + (targetQty > 0 ? targetQty : 1)).toFixed(4));
        frame = generateSimulatedBalanceFrame(activeConfig, simVal, simUnit);
        const parsed = parseBalanceFrame(frame, activeConfig);
        if (!parsed.ok || parsed.weight === undefined) {
          setCaptureError(parsed.error || 'Simulated frame failed parser validation.');
          return;
        }
        const converted = convertWeightDecimal(parsed.weight, parsed.unit || simUnit, materialUom);
        setLastCaptureMode(mode);
        setRawFrame(parsed.rawFrame);
        setRawUnit(parsed.unit || simUnit);
        if (kind === 'TARE') {
          setTareWeight(converted);
          emitCapture(grossWeight, converted, parsed.rawFrame, parsed.unit || simUnit, mode);
        } else {
          setGrossWeight(converted);
          emitCapture(converted, tareWeight ?? 0, parsed.rawFrame, parsed.unit || simUnit, mode);
        }
        return;
      }

      const hw = await captureStableWeightFromHardware(activeConfig);
      if (!hw.ok || !hw.stable || hw.weight === undefined) {
        setCaptureError(hw.error || 'Failed to capture stable reading from balance.');
        return;
      }
      const converted = convertWeightDecimal(hw.weight, hw.unit || activeConfig.defaultUnit, materialUom);
      setLastCaptureMode('HARDWARE');
      setRawFrame(hw.rawFrame);
      setRawUnit(hw.unit || activeConfig.defaultUnit);
      if (kind === 'TARE') {
        setTareWeight(converted);
        emitCapture(grossWeight, converted, hw.rawFrame, hw.unit || activeConfig.defaultUnit, 'HARDWARE');
      } else {
        setGrossWeight(converted);
        emitCapture(converted, tareWeight ?? 0, hw.rawFrame, hw.unit || activeConfig.defaultUnit, 'HARDWARE');
      }
    } finally {
      setCapturing(false);
    }
  };

  // Block every manual entry vector strictly
  const blockManualInput = (e: React.SyntheticEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="space-y-3 p-3 rounded border border-sky-200 dark:border-sky-900 bg-sky-50/40 dark:bg-sky-950/20 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
          <Scale className="w-3.5 h-3.5 text-[#0A6ED1] dark:text-sky-400" />
          Hardware-Enforced Weighing Balance Capture
        </div>
        <span
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold ${
            isSuperAdminOverride && manualOverrideMode
              ? 'bg-amber-600 text-white'
              : 'bg-slate-900 text-white dark:bg-slate-800'
          }`}
        >
          <Lock className="w-2.5 h-2.5" />
          {isSuperAdminOverride && manualOverrideMode
            ? 'MANUAL_SUPER_ADMIN_OVERRIDE'
            : 'Zero Manual Weight Entry'}
        </span>
      </div>

      {/* Balance ID Selector */}
      <div>
        <label className="block font-semibold mb-1">Select / Scan Active Weighing Balance ID *</label>
        <select
          value={selectedBalanceCode}
          onChange={(e) => {
            setSelectedBalanceCode(e.target.value);
            resetCapturedWeights();
          }}
          className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
        >
          <option value="">-- Choose Calibrated Weighing Balance --</option>
          {balanceOptions.map((opt) => (
            <option key={opt.balanceCode} value={opt.balanceCode}>
              {opt.balanceCode} — {opt.name}
            </option>
          ))}
        </select>
        {balanceOptions.length === 0 && (
          <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
            No weighing balances found. Register a balance in Equipment (PM) or Super-Super Admin Weighing Balance Setup.
          </div>
        )}
      </div>

      {/* Real-time Calibration & Daily Verification Gate Alert */}
      {calibrationGate && !calibrationGate.allowed && (
        <div className="p-2.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex items-start gap-2 text-[11px]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">Balance Blocked by Calibration / Verification Gate</div>
            <ul className="list-disc list-inside mt-0.5 space-y-0.5">
              {calibrationGate.reasons.map((r, i) => (
                <li key={i}>{r}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {calibrationGate && calibrationGate.allowed && (
        <div className="p-2 rounded border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 flex items-center gap-2 text-[11px]">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>
            Calibrated (Due: <strong className="font-mono">{calibrationGate.calibrationDueDate}</strong>) · Daily Verification: <strong>PASSED</strong> · Tol: <strong>±{activeConfig.toleranceValue}{activeConfig.toleranceMode === 'PERCENT' ? '%' : ` ${activeConfig.defaultUnit}`}</strong>
          </span>
        </div>
      )}

      {/* Simulator Toggle — strictly restricted to Guest Mode or Super-Super Admin */}
      {canUseSimulator && (
        <label className="flex items-center gap-2 px-2.5 py-1.5 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[11px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
          <input
            type="checkbox"
            checked={simulatorMode}
            onChange={(e) => {
              setSimulatorMode(e.target.checked);
              resetCapturedWeights();
            }}
          />
          Hardware Balance Simulator (Demo / Guest Mode Only)
        </label>
      )}

      {/* Unrestricted Manual Override Toggle — strictly Super Admin & Super-Super Admin */}
      {isSuperAdminOverride && (
        <div className="space-y-1.5">
          <label className="flex items-center gap-2 px-2.5 py-1.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-[11px] font-semibold text-rose-900 dark:text-rose-200 cursor-pointer">
            <input
              type="checkbox"
              checked={manualOverrideMode}
              onChange={(e) => {
                const enabled = e.target.checked;
                setManualOverrideMode(enabled);
                if (enabled) {
                  setLastCaptureMode('MANUAL_SUPER_ADMIN_OVERRIDE');
                  setManualGrossText(grossWeight !== null ? String(grossWeight) : '');
                  setManualTareText(tareWeight !== null ? String(tareWeight) : '0');
                } else {
                  setConfirmRuleBypass(false);
                  resetCapturedWeights();
                }
              }}
            />
            Manual Weight Entry Override (Super Admin / Super-Super Admin — Tagged in Audit Trail)
          </label>
          {manualOverrideMode && (
            <label className="flex items-center gap-2 px-2.5 py-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-[10px] font-semibold text-amber-900 dark:text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmRuleBypass}
                onChange={(e) => setConfirmRuleBypass(e.target.checked)}
              />
              Explicitly confirm bypass of calibration lockout, tolerance limits, or stock availability check
            </label>
          )}
        </div>
      )}

      {/* Weight Inputs — STRICTLY locked for standard roles, unlocked for Super Admin Override */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
            Gross Weight ({materialUom})
          </label>
          <div className="relative">
            {isSuperAdminOverride && manualOverrideMode ? (
              <input
                type="number"
                step="0.0001"
                value={manualGrossText}
                placeholder="Enter gross wt"
                onChange={(e) => applyManualGrossTare(e.target.value, manualTareText)}
                className="w-full h-9 px-2.5 font-mono text-xs border border-amber-400 dark:border-amber-700 rounded bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            ) : (
              <>
                <input
                  type="text"
                  readOnly
                  disabled
                  tabIndex={-1}
                  value={grossWeight !== null ? grossWeight.toFixed(4) : ''}
                  placeholder="Balance only"
                  onChange={() => {}}
                  onKeyDown={blockManualInput}
                  onPaste={blockManualInput}
                  onDrop={blockManualInput}
                  className="w-full h-9 pl-2.5 pr-7 font-mono text-xs border border-slate-300 dark:border-slate-700 rounded bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 cursor-not-allowed select-none"
                />
                <Lock className="w-3 h-3 text-slate-400 absolute right-2 top-3 pointer-events-none" />
              </>
            )}
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
            Tare Weight ({materialUom})
          </label>
          <div className="relative">
            {isSuperAdminOverride && manualOverrideMode ? (
              <input
                type="number"
                step="0.0001"
                value={manualTareText}
                placeholder="Enter tare wt"
                onChange={(e) => applyManualGrossTare(manualGrossText, e.target.value)}
                className="w-full h-9 px-2.5 font-mono text-xs border border-amber-400 dark:border-amber-700 rounded bg-white dark:bg-slate-950 text-slate-900 dark:text-white"
              />
            ) : (
              <>
                <input
                  type="text"
                  readOnly
                  disabled
                  tabIndex={-1}
                  value={tareWeight !== null ? tareWeight.toFixed(4) : '0.0000'}
                  placeholder="Balance only"
                  onChange={() => {}}
                  onKeyDown={blockManualInput}
                  onPaste={blockManualInput}
                  onDrop={blockManualInput}
                  className="w-full h-9 pl-2.5 pr-7 font-mono text-xs border border-slate-300 dark:border-slate-700 rounded bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 cursor-not-allowed select-none"
                />
                <Lock className="w-3 h-3 text-slate-400 absolute right-2 top-3 pointer-events-none" />
              </>
            )}
          </div>
        </div>
        <div>
          <label className="block text-[10px] font-semibold uppercase text-slate-500 mb-1">
            Net Dispensed ({materialUom})
          </label>
          <div className="relative">
            {isSuperAdminOverride && manualOverrideMode ? (
              <input
                type="number"
                step="0.0001"
                value={manualNetDirect !== '' ? manualNetDirect : netWeight !== null ? String(netWeight) : ''}
                placeholder="Auto Gross-Tare"
                onChange={(e) => applyManualNetDirect(e.target.value)}
                className="w-full h-9 px-2.5 font-mono font-bold text-xs border border-amber-400 dark:border-amber-700 rounded bg-white dark:bg-slate-950 text-[#0A6ED1] dark:text-sky-400"
              />
            ) : (
              <>
                <input
                  type="text"
                  readOnly
                  disabled
                  tabIndex={-1}
                  value={netWeight !== null ? netWeight.toFixed(4) : ''}
                  placeholder="Gross - Tare"
                  onChange={() => {}}
                  onKeyDown={blockManualInput}
                  onPaste={blockManualInput}
                  onDrop={blockManualInput}
                  className="w-full h-9 pl-2.5 pr-7 font-mono font-bold text-xs border border-slate-300 dark:border-slate-700 rounded bg-slate-100 dark:bg-slate-900 text-[#0A6ED1] dark:text-sky-400 cursor-not-allowed select-none"
                />
                <Lock className="w-3 h-3 text-slate-400 absolute right-2 top-3 pointer-events-none" />
              </>
            )}
          </div>
        </div>
      </div>

      {/* Hardware Capture Actions */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!balanceReady || capturing}
          onClick={() => void handleCapture('TARE')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Scale className="w-3.5 h-3.5" /> Capture Tare Weight
        </button>
        <button
          type="button"
          disabled={!balanceReady || capturing}
          onClick={() => void handleCapture('GROSS')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
        >
          <Scale className="w-3.5 h-3.5" />{' '}
          {capturing ? 'Reading Stable Weight...' : 'Capture Stable Weight from Balance'}
        </button>
      </div>

      {rawFrame && (
        <div className="text-[10px] font-mono text-slate-500">
          Raw Frame ({lastCaptureMode}): <strong>{rawFrame}</strong> ({rawUnit})
        </div>
      )}

      {captureError && (
        <div className="p-2 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 text-[11px] flex items-center gap-1.5">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>{captureError}</span>
        </div>
      )}

      {/* Tolerance Enforcement Feedback */}
      {toleranceCheck && (
        <div
          className={`p-2 rounded border text-[11px] flex items-center gap-2 font-mono ${
            toleranceCheck.withinTolerance
              ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
              : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          {toleranceCheck.withinTolerance ? (
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
          )}
          <span>
            {toleranceCheck.withinTolerance ? 'WITHIN TOLERANCE' : 'OUT OF TOLERANCE — SAVE BLOCKED'} · Allowed [{toleranceCheck.minAllowed} – {toleranceCheck.maxAllowed} {materialUom}] · Net {toleranceCheck.capturedNet} {materialUom} ({toleranceCheck.deltaPct >= 0 ? '+' : ''}{toleranceCheck.deltaPct}%)
          </span>
        </div>
      )}
    </div>
  );
};
