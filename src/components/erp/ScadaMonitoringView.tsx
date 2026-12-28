import React, { useCallback, useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Download,
  Plus,
  Printer,
  RefreshCw,
  Thermometer,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type {
  ScadaProtocol,
  ScadaReadingEntry,
  ScadaZoneConfig,
} from '../../config/enterprisePlatform.config';
import { parseApiResponse } from '../../utils/safeFetchJson';

const PROTOCOLS: ScadaProtocol[] = ['MODBUS_TCP', 'MODBUS_RTU', 'OPC_UA', 'MQTT', 'HTTP_GATEWAY'];

export const ScadaMonitoringView: React.FC = () => {
  const { authToken, activeOrgId, activeOrganisation, can } = useErp();
  const [zones, setZones] = useState<ScadaZoneConfig[]>([]);
  const [readings, setReadings] = useState<ScadaReadingEntry[]>([]);
  const [selectedZoneId, setSelectedZoneId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showZoneForm, setShowZoneForm] = useState(false);
  const [showLogForm, setShowLogForm] = useState(false);

  const canConfigure = can('pm', 'add') || can('wm', 'add') || can('admin', 'add');

  const [zoneDraft, setZoneDraft] = useState({
    zoneCode: '',
    zoneName: '',
    warehouseLocation: '',
    sensorId: '',
    protocol: 'HTTP_GATEWAY' as ScadaProtocol,
    serverHost: '',
    port: 443,
    deviceTagTemp: 'TAG_TEMP_C',
    deviceTagRh: 'TAG_RH_PCT',
    pollIntervalSec: 60,
    timeoutMs: 5000,
    tempMinC: 15,
    tempMaxC: 25,
    rhMinPct: 30,
    rhMaxPct: 60,
    calibrationRef: '',
    calibrationDueDate: '',
    enabled: true,
  });

  const [manualReading, setManualReading] = useState({
    temperatureC: '',
    humidityPct: '',
    source: 'AUTHORIZED_MANUAL_LOG' as 'VERIFIED_GATEWAY' | 'AUTHORIZED_MANUAL_LOG',
  });

  const loadScada = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/erp/scada/zones?orgId=${encodeURIComponent(activeOrgId)}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const json = await parseApiResponse<{ zones?: ScadaZoneConfig[]; readings?: ScadaReadingEntry[] }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Unable to load SCADA zones.');
      } else {
        const z = Array.isArray(json.zones) ? json.zones : [];
        setZones(z);
        setReadings(Array.isArray(json.readings) ? json.readings : []);
        if (!selectedZoneId && z.length > 0) setSelectedZoneId(z[0].id);
      }
    } catch {
      setError('Network error while loading SCADA monitor.');
    } finally {
      setLoading(false);
    }
  }, [authToken, activeOrgId, selectedZoneId]);

  useEffect(() => {
    void loadScada();
  }, [loadScada]);

  const activeZone = useMemo(() => zones.find((z) => z.id === selectedZoneId) || null, [zones, selectedZoneId]);
  const zoneReadings = useMemo(
    () => readings.filter((r) => !selectedZoneId || r.zoneId === selectedZoneId).slice(0, 40),
    [readings, selectedZoneId]
  );

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const res = await fetch('/api/erp/scada/zones', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ ...zoneDraft, orgId: activeOrgId }),
      });
      const json = await parseApiResponse<{ zone?: ScadaZoneConfig }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Failed to save SCADA zone.');
        return;
      }
      setNotice(`SCADA zone ${json.zone?.zoneCode} saved with status ${json.zone?.connectionStatus}. Run Test Connection to verify.`);
      setShowZoneForm(false);
      await loadScada();
    } catch {
      setError('Network error saving SCADA zone.');
    }
  };

  const handleTestZone = async (id: string) => {
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/erp/scada/zones/${encodeURIComponent(id)}/test`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orgId: activeOrgId }),
      });
      const json = await parseApiResponse<{ status?: string; message?: string }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Gateway test failed.');
      } else {
        setNotice(`Gateway check: ${json.status} — ${json.message}`);
      }
      await loadScada();
    } catch {
      setError('Network error testing SCADA zone.');
    }
  };

  const handleLogReading = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeZone) return;
    setError('');
    setNotice('');
    try {
      const res = await fetch(`/api/erp/scada/zones/${encodeURIComponent(activeZone.id)}/ingest`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          orgId: activeOrgId,
          temperatureC: Number(manualReading.temperatureC),
          humidityPct: Number(manualReading.humidityPct),
          source: manualReading.source,
        }),
      });
      const json = await parseApiResponse<{ reading?: ScadaReadingEntry }>(res);
      if (!res.ok || !json.ok) {
        setError(json.error || 'Reading rejected.');
        return;
      }
      setNotice(`Recorded ${json.reading?.temperatureC}°C / ${json.reading?.humidityPct}% RH (${json.reading?.alarmState}).`);
      setShowLogForm(false);
      setManualReading({ temperatureC: '', humidityPct: '', source: 'AUTHORIZED_MANUAL_LOG' });
      await loadScada();
    } catch {
      setError('Network error recording reading.');
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.json_to_sheet(
      zoneReadings.map((r) => ({
        RecordedAt: r.recordedAt,
        SensorId: r.sensorId,
        TemperatureC: r.temperatureC,
        HumidityPct: r.humidityPct,
        AlarmState: r.alarmState,
        Source: r.source,
      }))
    );
    XLSX.utils.book_append_sheet(wb, ws, 'SCADA_Temp_RH');
    XLSX.writeFile(wb, `SCADA-TempRH-${activeZone?.zoneCode || 'All'}.xlsx`);
  };

  const trendPoints = useMemo(() => [...zoneReadings].reverse(), [zoneReadings]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Thermometer className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
            SCADA Integration — Warehouse Temperature & RH Monitor
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Supports Modbus TCP/RTU, OPC UA, MQTT, and HTTP Gateway configs. Strictly displays <strong>verified gateway</strong> or <strong>authorized manual</strong> readings — never simulated live data.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void loadScada()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700">
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
          </button>
          <button type="button" onClick={handleExportExcel} disabled={zoneReadings.length === 0} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40">
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
          <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700">
            <Printer className="w-3.5 h-3.5" /> Print Report
          </button>
          {canConfigure && (
            <button type="button" onClick={() => setShowZoneForm(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white hover:bg-indigo-700">
              <Plus className="w-3.5 h-3.5" /> Add Zone / Gateway
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-xs text-rose-700 dark:text-rose-200 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
        </div>
      )}

      {zones.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-2">
          <Activity className="w-8 h-8 text-slate-400 mx-auto" />
          <div className="text-sm font-bold text-slate-800 dark:text-slate-100">Status: Not Configured</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            No SCADA gateways or warehouse environmental sensors are connected yet for <strong>{activeOrganisation?.name}</strong>. Add a zone configuration to connect an authorized telemetry gateway or record calibrated manual logs.
          </p>
        </div>
      ) : (
        <div id="printable-area" className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2.5">
            {zones.map((z) => (
              <div
                key={z.id}
                onClick={() => setSelectedZoneId(z.id)}
                className={`cursor-pointer bg-white dark:bg-slate-900 border rounded-xl p-3.5 space-y-2 ${
                  z.id === selectedZoneId ? 'border-indigo-600 ring-1 ring-indigo-500' : 'border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] text-slate-400">{z.zoneCode} · {z.protocol}</div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white">{z.zoneName}</div>
                    <div className="text-[11px] text-slate-500">{z.warehouseLocation} · Sensor {z.sensorId}</div>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                      z.connectionStatus === 'CONNECTED'
                        ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'
                        : z.connectionStatus === 'ERROR'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                    }`}
                  >
                    {z.connectionStatus.replace(/_/g, ' ')}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                  Temp Limits: {z.tempMinC}–{z.tempMaxC}°C · RH Limits: {z.rhMinPct}–{z.rhMaxPct}%
                </div>
                <div className="flex items-center justify-between pt-1 no-print">
                  <span className="text-[10px] text-slate-400">Cal due: {z.calibrationDueDate || '—'}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleTestZone(z.id);
                    }}
                    className="px-2 py-1 text-[10px] font-semibold rounded bg-slate-800 text-white hover:bg-slate-700"
                  >
                    Test Gateway
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-8 space-y-4">
            {activeZone && (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">{activeZone.zoneName} — Trend & Readings</h3>
                    <div className="text-[11px] text-slate-500 font-mono">
                      Tags: {activeZone.deviceTagTemp} / {activeZone.deviceTagRh} · Poll: {activeZone.pollIntervalSec}s · Cal Ref: {activeZone.calibrationRef || 'Unlinked'}
                    </div>
                  </div>
                  {canConfigure && (
                    <button
                      type="button"
                      onClick={() => setShowLogForm(true)}
                      className="no-print px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      + Log Authorized Reading
                    </button>
                  )}
                </div>

                {trendPoints.length === 0 ? (
                  <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-lg p-8 text-center text-xs text-slate-500">
                    No verified readings ingested for this zone yet. Simulated readings are never generated automatically.
                  </div>
                ) : (
                  <svg viewBox="0 0 600 170" className="w-full h-44 bg-slate-50 dark:bg-slate-950 rounded-lg border border-slate-200 dark:border-slate-800">
                    {(() => {
                      const pad = 28;
                      const w = 600 - pad * 2;
                      const h = 170 - pad * 2;
                      const valsT = trendPoints.map((p) => p.temperatureC);
                      const minT = Math.min(...valsT, activeZone.tempMinC - 2);
                      const maxT = Math.max(...valsT, activeZone.tempMaxC + 2);
                      const ptsT = trendPoints.map((p, i) => {
                        const x = pad + (trendPoints.length === 1 ? w / 2 : (i / (trendPoints.length - 1)) * w);
                        const y = pad + h - ((p.temperatureC - minT) / Math.max(1, maxT - minT)) * h;
                        return `${x},${y}`;
                      });
                      const ptsH = trendPoints.map((p, i) => {
                        const x = pad + (trendPoints.length === 1 ? w / 2 : (i / (trendPoints.length - 1)) * w);
                        const y = pad + h - (p.humidityPct / 100) * h;
                        return `${x},${y}`;
                      });
                      return (
                        <>
                          <polyline fill="none" stroke="#4f46e5" strokeWidth="2" points={ptsT.join(' ')} />
                          <polyline fill="none" stroke="#0d9488" strokeWidth="2" strokeDasharray="4 2" points={ptsH.join(' ')} />
                          <text x={pad} y={16} fontSize="10" fill="#4f46e5">Temp °C (solid)</text>
                          <text x={pad + 110} y={16} fontSize="10" fill="#0d9488">RH % (dashed)</text>
                        </>
                      );
                    })()}
                  </svg>
                )}

                <div className="overflow-x-auto max-h-64">
                  <table className="w-full text-[11px]">
                    <thead className="bg-slate-50 dark:bg-slate-800/70">
                      <tr>
                        <th className="p-2 text-left">Recorded At</th>
                        <th className="p-2 text-right">Temp (°C)</th>
                        <th className="p-2 text-right">RH (%)</th>
                        <th className="p-2 text-center">Alarm</th>
                        <th className="p-2 text-left">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {zoneReadings.map((r) => (
                        <tr key={r.id}>
                          <td className="p-2 tabular-nums">{new Date(r.recordedAt).toLocaleString()}</td>
                          <td className="p-2 text-right font-mono tabular-nums font-semibold">{r.temperatureC.toFixed(1)}</td>
                          <td className="p-2 text-right font-mono tabular-nums font-semibold">{r.humidityPct.toFixed(1)}</td>
                          <td className="p-2 text-center">
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${r.alarmState === 'NORMAL' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300' : 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'}`}>
                              {r.alarmState}
                            </span>
                          </td>
                          <td className="p-2 font-mono text-[10px]">{r.source}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add Zone Modal */}
      {showZoneForm && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-2xl w-full p-5 space-y-3 text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold">Configure SCADA Zone & Gateway</h3>
              <button type="button" onClick={() => setShowZoneForm(false)}><X className="w-4 h-4" /></button>
            </div>
            <form onSubmit={handleSaveZone} className="grid grid-cols-2 gap-3">
              <input required placeholder="Zone Code (e.g. WH-COLD-01)" value={zoneDraft.zoneCode} onChange={(e) => setZoneDraft({ ...zoneDraft, zoneCode: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input required placeholder="Zone Name" value={zoneDraft.zoneName} onChange={(e) => setZoneDraft({ ...zoneDraft, zoneName: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input required placeholder="Warehouse Location" value={zoneDraft.warehouseLocation} onChange={(e) => setZoneDraft({ ...zoneDraft, warehouseLocation: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input required placeholder="Sensor ID" value={zoneDraft.sensorId} onChange={(e) => setZoneDraft({ ...zoneDraft, sensorId: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              <select value={zoneDraft.protocol} onChange={(e) => setZoneDraft({ ...zoneDraft, protocol: e.target.value as ScadaProtocol })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                {PROTOCOLS.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <input placeholder="Gateway Host / URL" value={zoneDraft.serverHost} onChange={(e) => setZoneDraft({ ...zoneDraft, serverHost: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 font-mono" />
              <input type="number" placeholder="Port" value={zoneDraft.port} onChange={(e) => setZoneDraft({ ...zoneDraft, port: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input type="number" placeholder="Poll Interval (sec)" value={zoneDraft.pollIntervalSec} onChange={(e) => setZoneDraft({ ...zoneDraft, pollIntervalSec: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input type="number" step="0.1" placeholder="Temp Min °C" value={zoneDraft.tempMinC} onChange={(e) => setZoneDraft({ ...zoneDraft, tempMinC: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input type="number" step="0.1" placeholder="Temp Max °C" value={zoneDraft.tempMaxC} onChange={(e) => setZoneDraft({ ...zoneDraft, tempMaxC: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input type="number" step="0.1" placeholder="RH Min %" value={zoneDraft.rhMinPct} onChange={(e) => setZoneDraft({ ...zoneDraft, rhMinPct: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input type="number" step="0.1" placeholder="RH Max %" value={zoneDraft.rhMaxPct} onChange={(e) => setZoneDraft({ ...zoneDraft, rhMaxPct: Number(e.target.value) })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input placeholder="Calibration Certificate Ref" value={zoneDraft.calibrationRef} onChange={(e) => setZoneDraft({ ...zoneDraft, calibrationRef: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <input type="date" value={zoneDraft.calibrationDueDate} onChange={(e) => setZoneDraft({ ...zoneDraft, calibrationDueDate: e.target.value })} className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5" />
              <div className="col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowZoneForm(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">Save Zone</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Authorized Manual Reading Modal */}
      {showLogForm && activeZone && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl max-w-sm w-full p-5 space-y-3 text-xs">
            <h3 className="text-sm font-bold">Record Authorized Reading — {activeZone.zoneCode}</h3>
            <form onSubmit={handleLogReading} className="space-y-3">
              <input required type="number" step="0.1" placeholder="Measured Temperature (°C)" value={manualReading.temperatureC} onChange={(e) => setManualReading({ ...manualReading, temperatureC: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <input required type="number" step="0.1" placeholder="Measured Relative Humidity (%RH)" value={manualReading.humidityPct} onChange={(e) => setManualReading({ ...manualReading, humidityPct: e.target.value })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 tabular-nums" />
              <select value={manualReading.source} onChange={(e) => setManualReading({ ...manualReading, source: e.target.value as 'VERIFIED_GATEWAY' | 'AUTHORIZED_MANUAL_LOG' })} className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5">
                <option value="AUTHORIZED_MANUAL_LOG">Authorized Manual Log (Calibrated Logger)</option>
                <option value="VERIFIED_GATEWAY">Verified Gateway Push</option>
              </select>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowLogForm(false)} className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700">Cancel</button>
                <button type="submit" className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold">Record</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
