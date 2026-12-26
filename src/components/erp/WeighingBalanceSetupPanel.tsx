import React, { useMemo, useState } from 'react';
import { CheckCircle2, Play, Plus, Scale, ShieldAlert, Trash2 } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import {
  BALANCE_PARSER_PRESETS,
  parseBalanceFrame,
} from '../../utils/weighingBalance';
import type {
  BalanceConnectionType,
  BalancePresetKey,
  WeighingBalanceConfig,
} from '../../types/erp';

const PRESET_KEYS = Object.keys(BALANCE_PARSER_PRESETS) as BalancePresetKey[];

const CONNECTION_LABELS: Record<BalanceConnectionType, string> = {
  WEB_SERIAL_RS232: 'Web Serial (RS-232 / USB-Serial)',
  TCP_IP_BRIDGE: 'TCP/IP Local Bridge (ws://)',
  WEBSOCKET_BRIDGE: 'WebSocket Bridge (ws:// / wss://)',
  USB_HID: 'USB HID Keyboard Wedge',
};

export const WeighingBalanceSetupPanel: React.FC = () => {
  const {
    activeOrganisation,
    isSuperSuperAdmin,
    equipment,
    weighingBalances,
    dispensingAuditLogs,
    saveWeighingBalanceConfig,
    deleteWeighingBalanceConfig,
    isBusy,
  } = useErp();

  const balanceAssets = useMemo(
    () =>
      equipment.filter(
        (e) =>
          e.assetCategory === 'WEIGHING_BALANCE' ||
          /bal|weigh|scale/i.test(`${e.equipmentCode} ${e.name}`)
      ),
    [equipment]
  );

  const initialPreset = BALANCE_PARSER_PRESETS.METTLER_TOLEDO_SICS;

  const [form, setForm] = useState<{
    id?: string;
    balanceCode: string;
    equipmentId: string;
    name: string;
    presetKey: BalancePresetKey;
    brand: string;
    connectionType: BalanceConnectionType;
    baudRate: number;
    dataBits: 7 | 8;
    parity: 'none' | 'even' | 'odd';
    stopBits: 1 | 2;
    lineEnding: string;
    pollCommand: string;
    sampleFrame: string;
    unstableIndicator: string;
    regexPattern: string;
    bridgeUrl: string;
    defaultUnit: 'mg' | 'g' | 'kg';
    toleranceMode: 'PERCENT' | 'ABSOLUTE';
    toleranceValue: number;
    active: boolean;
  }>({
    balanceCode: balanceAssets[0]?.equipmentCode ?? 'WB-001',
    equipmentId: balanceAssets[0]?.id ?? '',
    name: balanceAssets[0]?.name ?? 'Dispensing Weighing Balance',
    presetKey: 'METTLER_TOLEDO_SICS',
    brand: initialPreset.brand,
    connectionType: initialPreset.connectionTypes[0],
    baudRate: initialPreset.serialConfig.baudRate,
    dataBits: initialPreset.serialConfig.dataBits,
    parity: initialPreset.serialConfig.parity,
    stopBits: initialPreset.serialConfig.stopBits,
    lineEnding: initialPreset.serialConfig.lineEnding,
    pollCommand: initialPreset.pollCommand,
    sampleFrame: initialPreset.sampleFrame,
    unstableIndicator: initialPreset.unstableIndicator,
    regexPattern: initialPreset.regexPattern,
    bridgeUrl: '',
    defaultUnit: 'kg',
    toleranceMode: 'PERCENT',
    toleranceValue: 1,
    active: true,
  });

  const [testFrame, setTestFrame] = useState(initialPreset.sampleFrame);
  const [testResult, setTestResult] = useState<ReturnType<typeof parseBalanceFrame> | null>(null);

  if (!isSuperSuperAdmin) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900 rounded-xl p-8 text-center text-xs text-rose-700 dark:text-rose-300">
        Weighing Balance Hardware Setup is strictly restricted to the Super-Super Admin.
      </div>
    );
  }

  const applyPreset = (presetKey: BalancePresetKey) => {
    const p = BALANCE_PARSER_PRESETS[presetKey];
    setForm((prev) => ({
      ...prev,
      presetKey,
      brand: p.brand,
      connectionType: p.connectionTypes.includes(prev.connectionType)
        ? prev.connectionType
        : p.connectionTypes[0],
      baudRate: p.serialConfig.baudRate,
      dataBits: p.serialConfig.dataBits,
      parity: p.serialConfig.parity,
      stopBits: p.serialConfig.stopBits,
      lineEnding: p.serialConfig.lineEnding,
      pollCommand: p.pollCommand,
      sampleFrame: p.sampleFrame,
      unstableIndicator: p.unstableIndicator,
      regexPattern: p.regexPattern,
    }));
    setTestFrame(p.sampleFrame);
    setTestResult(null);
  };

  const loadExisting = (cfg: WeighingBalanceConfig) => {
    setForm({
      id: cfg.id,
      balanceCode: cfg.balanceCode,
      equipmentId: cfg.equipmentId ?? '',
      name: cfg.name,
      presetKey: cfg.presetKey,
      brand: cfg.brand,
      connectionType: cfg.connectionType,
      baudRate: cfg.baudRate,
      dataBits: cfg.dataBits,
      parity: cfg.parity,
      stopBits: cfg.stopBits,
      lineEnding: cfg.lineEnding,
      pollCommand: cfg.pollCommand,
      sampleFrame: cfg.sampleFrame,
      unstableIndicator: cfg.unstableIndicator,
      regexPattern: cfg.regexPattern,
      bridgeUrl: cfg.bridgeUrl ?? '',
      defaultUnit: cfg.defaultUnit,
      toleranceMode: cfg.toleranceMode,
      toleranceValue: cfg.toleranceValue,
      active: cfg.active,
    });
    setTestFrame(cfg.sampleFrame);
    setTestResult(null);
  };

  const handleNew = () => {
    const p = BALANCE_PARSER_PRESETS.METTLER_TOLEDO_SICS;
    setForm({
      id: undefined,
      balanceCode: `WB-${String(weighingBalances.length + 1).padStart(3, '0')}`,
      equipmentId: '',
      name: 'New Weighing Balance',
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
      bridgeUrl: '',
      defaultUnit: 'kg',
      toleranceMode: 'PERCENT',
      toleranceValue: 1,
      active: true,
    });
    setTestFrame(p.sampleFrame);
    setTestResult(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await saveWeighingBalanceConfig({
      ...form,
      bridgeUrl: form.bridgeUrl.trim() || undefined,
      equipmentId: form.equipmentId || undefined,
    });
    if (res) {
      setForm((prev) => ({ ...prev, id: res.id }));
    }
  };

  const handleTestParser = () => {
    setTestResult(
      parseBalanceFrame(testFrame, {
        regexPattern: form.regexPattern,
        unstableIndicator: form.unstableIndicator,
      })
    );
  };

  const currentPreset = BALANCE_PARSER_PRESETS[form.presetKey];

  return (
    <div className="space-y-4">
      <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
        <Scale className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
        <div>
          <strong>Weighing Balance Hardware Setup ({activeOrganisation?.organisation_id})</strong>
          <p className="mt-0.5 text-[11px] opacity-90">
            Configure RS-232 / TCP-IP / WebSocket / USB HID weighing balances and frame parsers for zero-manual-entry dispensing. All changes are logged under <span className="font-mono font-bold">SUPER_SUPER_ADMIN_OVERRIDE</span>.
          </p>
        </div>
      </div>

      {/* Registered Balances Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Registered Weighing Balances ({weighingBalances.length})
          </div>
          <button
            type="button"
            onClick={handleNew}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF]"
          >
            <Plus className="w-3 h-3" /> Add Balance
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2 px-3">Balance ID</th>
                <th className="py-2 px-3">Brand / Preset</th>
                <th className="py-2 px-3">Protocol</th>
                <th className="py-2 px-3">Tolerance</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {weighingBalances.map((cfg) => (
                <tr key={cfg.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 px-3 font-mono font-semibold text-slate-900 dark:text-white">
                    {cfg.balanceCode}
                    <div className="text-[10px] font-sans font-normal text-slate-500">{cfg.name}</div>
                  </td>
                  <td className="py-2 px-3">{cfg.brand}</td>
                  <td className="py-2 px-3 font-mono text-[11px]">{cfg.connectionType}</td>
                  <td className="py-2 px-3 font-mono">
                    ±{cfg.toleranceValue}
                    {cfg.toleranceMode === 'PERCENT' ? '%' : ` ${cfg.defaultUnit}`}
                  </td>
                  <td className="py-2 px-3">
                    <span
                      className={`text-[10px] font-bold ${
                        cfg.active
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {cfg.active ? 'ACTIVE' : 'INACTIVE'}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => loadExisting(cfg)}
                      className="px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded mr-1.5"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void deleteWeighingBalanceConfig(cfg.id)}
                      className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded align-middle"
                      title="Remove balance config"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {weighingBalances.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-5 text-center text-slate-400">
                    No balance profiles saved yet. Select a brand preset below and save your first weighing balance.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Balance Hardware Configurator Form */}
      <form
        onSubmit={(e) => void handleSave(e)}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="font-bold text-slate-900 dark:text-white">
            {form.id ? `Edit Balance: ${form.balanceCode}` : 'Register / Configure Weighing Balance'}
          </div>
          <label className="inline-flex items-center gap-1.5 font-semibold">
            <input
              type="checkbox"
              checked={form.active}
              onChange={(e) => setForm({ ...form, active: e.target.checked })}
            />
            Active for Dispensing
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Brand / Protocol Preset *</label>
            <select
              value={form.presetKey}
              onChange={(e) => applyPreset(e.target.value as BalancePresetKey)}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              {PRESET_KEYS.map((k) => (
                <option key={k} value={k}>
                  {BALANCE_PARSER_PRESETS[k].brand}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Linked Equipment / Balance ID</label>
            <select
              value={form.equipmentId}
              onChange={(e) => {
                const eq = equipment.find((x) => x.id === e.target.value);
                setForm({
                  ...form,
                  equipmentId: e.target.value,
                  balanceCode: eq ? eq.equipmentCode : form.balanceCode,
                  name: eq ? eq.name : form.name,
                });
              }}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value="">-- Custom / Unlinked Balance ID --</option>
              {equipment.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.equipmentCode} — {eq.name} (Cal Due: {eq.calibrationDue})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Connection Protocol *</label>
            <select
              value={form.connectionType}
              onChange={(e) => setForm({ ...form, connectionType: e.target.value as BalanceConnectionType })}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              {(currentPreset.connectionTypes.length > 0
                ? (['WEB_SERIAL_RS232', 'TCP_IP_BRIDGE', 'WEBSOCKET_BRIDGE', 'USB_HID'] as BalanceConnectionType[])
                : []
              ).map((ct) => (
                <option key={ct} value={ct}>
                  {CONNECTION_LABELS[ct]}
                  {currentPreset.connectionTypes.includes(ct) ? ' (Recommended)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Balance Code / ID *</label>
            <input
              required
              value={form.balanceCode}
              onChange={(e) => setForm({ ...form, balanceCode: e.target.value.toUpperCase() })}
              className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Display Name *</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Bridge URL (for TCP-IP / WebSocket)</label>
            <input
              value={form.bridgeUrl}
              onChange={(e) => setForm({ ...form, bridgeUrl: e.target.value })}
              placeholder="ws://127.0.0.1:8765/balance"
              className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label className="block font-semibold mb-1">Baud Rate</label>
            <input
              type="number"
              value={form.baudRate}
              onChange={(e) => setForm({ ...form, baudRate: Number(e.target.value) })}
              className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Data Bits</label>
            <select
              value={form.dataBits}
              onChange={(e) => setForm({ ...form, dataBits: Number(e.target.value) === 7 ? 7 : 8 })}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value={8}>8</option>
              <option value={7}>7</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Parity</label>
            <select
              value={form.parity}
              onChange={(e) =>
                setForm({ ...form, parity: e.target.value as 'none' | 'even' | 'odd' })
              }
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value="none">none</option>
              <option value="even">even</option>
              <option value="odd">odd</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Stop Bits</label>
            <select
              value={form.stopBits}
              onChange={(e) => setForm({ ...form, stopBits: Number(e.target.value) === 2 ? 2 : 1 })}
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </div>
          <div>
            <label className="block font-semibold mb-1">Default Unit</label>
            <select
              value={form.defaultUnit}
              onChange={(e) =>
                setForm({ ...form, defaultUnit: e.target.value as 'mg' | 'g' | 'kg' })
              }
              className="w-full h-9 px-2.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            >
              <option value="kg">kg</option>
              <option value="g">g</option>
              <option value="mg">mg</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-semibold mb-1">Poll Command (escaped)</label>
            <input
              value={form.pollCommand}
              onChange={(e) => setForm({ ...form, pollCommand: e.target.value })}
              placeholder="S\\r\\n"
              className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Unstable Indicator Rule</label>
            <input
              value={form.unstableIndicator}
              onChange={(e) => setForm({ ...form, unstableIndicator: e.target.value })}
              placeholder="S D / US / MO / BLANK_UNIT"
              className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold mb-1">Tolerance Mode</label>
              <select
                value={form.toleranceMode}
                onChange={(e) =>
                  setForm({ ...form, toleranceMode: e.target.value as 'PERCENT' | 'ABSOLUTE' })
                }
                className="w-full h-9 px-2 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                <option value="PERCENT">± %</option>
                <option value="ABSOLUTE">± {form.defaultUnit}</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Tolerance Value</label>
              <input
                type="number"
                step="0.001"
                min="0"
                value={form.toleranceValue}
                onChange={(e) => setForm({ ...form, toleranceValue: Number(e.target.value) })}
                className="w-full h-9 px-2 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              />
            </div>
          </div>
        </div>

        <div>
          <label className="block font-semibold mb-1">Regex Frame Parser Pattern *</label>
          <input
            required
            value={form.regexPattern}
            onChange={(e) => setForm({ ...form, regexPattern: e.target.value })}
            className="w-full h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
          />
          <p className="text-[10px] text-slate-500 mt-1">
            Capture group 1 = signed numeric weight, Capture group 2 = unit (e.g., kg, g, mg).
          </p>
        </div>

        {/* Live Parser Test Box */}
        <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
          <div className="font-bold text-slate-800 dark:text-slate-100">
            Test Parser with Sample Frame
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              value={testFrame}
              onChange={(e) => setTestFrame(e.target.value)}
              placeholder={form.sampleFrame}
              className="flex-1 min-w-[220px] h-9 px-2.5 font-mono border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900"
            />
            <button
              type="button"
              onClick={handleTestParser}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-slate-800 dark:bg-slate-700 text-white font-semibold hover:bg-slate-700"
            >
              <Play className="w-3.5 h-3.5" /> Test Parser
            </button>
          </div>
          {testResult && (
            <div
              className={`p-2 rounded border text-[11px] flex items-center gap-2 font-mono ${
                testResult.ok && testResult.stable
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200'
              }`}
            >
              {testResult.ok && testResult.stable ? (
                <>
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>
                    STABLE FRAME PARSED → Weight: <strong>{testResult.weight}</strong> · Unit:{' '}
                    <strong>{testResult.unit}</strong>
                  </span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{testResult.error}</span>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="submit"
            disabled={isBusy}
            className="h-9 px-4 font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] disabled:opacity-60"
          >
            Save Balance Hardware Configuration
          </button>
        </div>
      </form>

      {/* Immutable Dispensing Weight Audit Log Viewer */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-900 dark:text-white">
          Immutable Hardware Dispensing Weight Audit Logs ({dispensingAuditLogs.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[11px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 font-semibold uppercase text-slate-500">
                <th className="py-2 px-3">Dispense / Batch</th>
                <th className="py-2 px-3">Balance / Cal Due</th>
                <th className="py-2 px-3">Raw Frame</th>
                <th className="py-2 px-3 text-right">Gross / Tare / Net</th>
                <th className="py-2 px-3">Tolerance</th>
                <th className="py-2 px-3">Mode / Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {dispensingAuditLogs.slice(0, 25).map((log) => (
                <tr key={log.id}>
                  <td className="py-2 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{log.dispenseNumber}</div>
                    <div className="text-[10px] text-slate-500">{log.batchNumber} · {log.operator_name}</div>
                  </td>
                  <td className="py-2 px-3">
                    <div>{log.balance_id}</div>
                    <div className="text-[10px] text-slate-500">Due: {log.calibration_due_date}</div>
                  </td>
                  <td className="py-2 px-3 max-w-[160px] truncate" title={log.raw_balance_reading}>
                    {log.raw_balance_reading}
                  </td>
                  <td className="py-2 px-3 text-right">
                    {log.captured_gross_weight} / {log.captured_tare_weight} /{' '}
                    <strong>{log.captured_net_weight} {log.unit}</strong>
                    <div className="text-[10px] text-slate-500">Target: {log.target_weight} {log.unit}</div>
                  </td>
                  <td className="py-2 px-3">
                    <span className={log.tolerance_status === 'WITHIN_TOLERANCE' ? 'text-emerald-600 font-bold' : 'text-rose-600 font-bold'}>
                      {log.tolerance_status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-[10px] text-slate-500">
                    <div>{log.capture_mode}</div>
                    <div>{log.server_timestamp.slice(0, 19).replace('T', ' ')}</div>
                  </td>
                </tr>
              ))}
              {dispensingAuditLogs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-5 text-center font-sans text-slate-400">
                    No hardware dispensing weight audit logs recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
