import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Filter,
  Upload,
  X,
} from 'lucide-react';
import { INVENTORY_IMPORT_COLUMNS } from '../../types/erp';
import { useErp, type BulkImportOutcome } from '../../context/ErpContext';

type ImportEntityType = 'INVENTORY' | 'EMPLOYEE';

const EMPLOYEE_IMPORT_COLUMNS = [
  'empCode',
  'name',
  'department',
  'designation',
  'email',
  'joiningDate',
  'basicSalary',
  'hra',
  'allowances',
] as const;

const STANDARD_UOMS = new Set([
  'KG', 'GM', 'G', 'MG', 'L', 'LTR', 'ML', 'NOS', 'UNITS', 'UNIT', 'BOX', 'BOXES', 'PCS', 'TAB', 'CAPS', 'DRUM', 'BAG', 'M', 'MT', 'SET',
]);

function normalizeExcelDate(raw: unknown): string {
  if (raw === null || raw === undefined || raw === '') return '';
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Convert Excel serial date to YYYY-MM-DD
    const dt = new Date(Math.round((raw - 25569) * 86400 * 1000));
    return Number.isFinite(dt.getTime()) ? dt.toISOString().slice(0, 10) : String(raw);
  }
  const str = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const parsed = Date.parse(str);
  if (Number.isFinite(parsed)) {
    return new Date(parsed).toISOString().slice(0, 10);
  }
  return str;
}

function isValidIsoDate(val: string): boolean {
  if (!val) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === val;
}

interface ValidatedRow {
  rowNum: number;
  data: Record<string, unknown>;
  cellErrors: Record<string, string>;
  reasons: string[];
  isValid: boolean;
}

interface ParsedPreviewState {
  entityType: ImportEntityType;
  fileName: string;
  columns: string[];
  missingColumns: string[];
  rows: ValidatedRow[];
}

export const InventoryBulkImportTool: React.FC<{
  compact?: boolean;
}> = ({ compact = false }) => {
  const {
    activeUser,
    activeOrgId,
    knownOrganisations,
    stockBatches,
    employees,
    bulkImportInventory,
    bulkImportEmployees,
    can,
    isBusy,
  } = useErp();

  const fileRef = useRef<HTMLInputElement | null>(null);
  const [entityType, setEntityType] = useState<ImportEntityType>('INVENTORY');
  const [preview, setPreview] = useState<ParsedPreviewState | null>(null);
  const [excludeInvalid, setExcludeInvalid] = useState(false);
  const [parseError, setParseError] = useState('');
  const [lastOutcome, setLastOutcome] = useState<BulkImportOutcome | null>(null);

  const isSuperDev = Boolean(
    activeUser?.isSuperDeveloper && activeUser.roleTemplate === 'SUPER_SUPER_DEVELOPER'
  );
  const canImportEmployees = Boolean(isSuperDev || activeUser?.isSuperAdmin || can('hcm', 'add'));

  const requiredColumns =
    entityType === 'INVENTORY' ? [...INVENTORY_IMPORT_COLUMNS] : [...EMPLOYEE_IMPORT_COLUMNS];

  const stats = useMemo(() => {
    if (!preview) return { total: 0, valid: 0, invalid: 0 };
    const valid = preview.rows.filter((r) => r.isValid).length;
    return { total: preview.rows.length, valid, invalid: preview.rows.length - valid };
  }, [preview]);

  if (!isSuperDev && !canImportEmployees) return null;

  const handleDownloadTemplate = () => {
    const sampleDate = new Date().toISOString().slice(0, 10);
    const expirySample = new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10);
    if (entityType === 'INVENTORY') {
      const headers = [...INVENTORY_IMPORT_COLUMNS];
      const sampleRow = [
        activeOrgId || 'ORG-DEMO',
        'B-IMP-001',
        'MAT-1001',
        'Sample Material / SKU Item',
        'RM',
        'BIN-A1-01',
        'ZONE-A',
        250,
        'KG',
        100,
        450,
        sampleDate,
        sampleDate,
        expirySample,
        'UNRESTRICTED_USE',
        'PO-2026-001',
      ];
      const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
      ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Inventory_Template');
      XLSX.writeFile(wb, `Dharmendra_ERP_Inventory_Template_${activeOrgId || 'ORG'}.xlsx`);
    } else {
      const headers = [...EMPLOYEE_IMPORT_COLUMNS];
      const sampleRow = [
        'EMP-901',
        'Sample Employee',
        'Production',
        'Executive',
        'sample.emp@company.com',
        sampleDate,
        35000,
        14000,
        5000,
      ];
      const ws = XLSX.utils.aoa_to_sheet([headers, sampleRow]);
      ws['!cols'] = headers.map((h) => ({ wch: Math.max(16, h.length + 4) }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Employee_Template');
      XLSX.writeFile(wb, `Dharmendra_ERP_Employee_Onboarding_${activeOrgId || 'ORG'}.xlsx`);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setParseError('');
    setLastOutcome(null);
    setExcludeInvalid(false);
    const file = e.target.files?.[0];
    if (!file) return;

    const ext = file.name.toLowerCase().split('.').pop() || '';
    if (!['xlsx', 'xls', 'csv'].includes(ext)) {
      setParseError('Only .xlsx, .xls, or .csv files are supported.');
      return;
    }

    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const firstSheet = wb.SheetNames[0];
      if (!firstSheet) {
        setParseError('Workbook contains no sheets.');
        return;
      }
      const ws = wb.Sheets[firstSheet];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
      if (matrix.length < 2) {
        setParseError('File must contain a header row and at least one data row.');
        return;
      }
      const rawHeaders = (matrix[0] || []).map((cell) => String(cell ?? '').trim());
      const missingColumns = requiredColumns.filter((c) => !rawHeaders.includes(c));
      const knownOrgSet = new Set(knownOrganisations.map((o) => o.organisation_id.toUpperCase()));

      const validatedRows: ValidatedRow[] = [];
      const seenInventoryKeys = new Set<string>();
      const seenEmpCodes = new Set<string>();
      const existingBatchKeys = new Set(
        stockBatches.map(
          (b) => `${b.organisation_id.toUpperCase()}::${b.batchNumber.toLowerCase()}::${b.materialCode.toLowerCase()}`
        )
      );
      const existingEmpCodes = new Set(
        employees.map((emp) => `${emp.organisation_id.toUpperCase()}::${emp.empCode.toLowerCase()}`)
      );

      matrix.slice(1).forEach((arr, idx) => {
        const hasAny = Array.isArray(arr) && arr.some((c) => String(c ?? '').trim() !== '');
        if (!hasAny) return;
        const obj: Record<string, unknown> = {};
        rawHeaders.forEach((col, colIdx) => {
          if (col) obj[col] = arr[colIdx] ?? '';
        });

        const rowNum = idx + 2;
        const cellErrors: Record<string, string> = {};
        const reasons: string[] = [];
        const addErr = (col: string, msg: string) => {
          cellErrors[col] = msg;
          reasons.push(msg);
        };

        if (entityType === 'INVENTORY') {
          const org = String(obj.Organisation_ID ?? '').trim().toUpperCase();
          const batchNumber = String(obj.batchNumber ?? '').trim();
          const materialCode = String(obj.materialCode ?? '').trim();
          const materialName = String(obj.materialName ?? '').trim();
          const materialType = String(obj.materialType ?? '').trim().toUpperCase();
          const uom = String(obj.uom ?? '').trim().toUpperCase();
          const qc = String(obj.qcStatus ?? '').trim().toUpperCase();
          const qty = Number(obj.qty);
          const unitCost = Number(obj.unitCost ?? 0);
          const recDate = normalizeExcelDate(obj.receivedDate);
          const mfgDate = normalizeExcelDate(obj.mfgDate);
          const expDate = normalizeExcelDate(obj.expiryDate);
          obj.receivedDate = recDate;
          obj.mfgDate = mfgDate;
          obj.expiryDate = expDate;

          if (!org) addErr('Organisation_ID', 'Missing Organisation_ID');
          else if (knownOrgSet.size > 0 && !knownOrgSet.has(org)) {
            addErr('Organisation_ID', `Unknown Org "${org}"`);
          }
          if (!batchNumber) addErr('batchNumber', 'Missing batchNumber');
          if (!materialCode) addErr('materialCode', 'Missing materialCode');
          if (!materialName) addErr('materialName', 'Missing materialName');
          if (!['RM', 'PM', 'FG'].includes(materialType)) {
            addErr('materialType', 'Use RM, PM, or FG');
          }
          if (!uom || !STANDARD_UOMS.has(uom)) {
            addErr('uom', `Unrecognized UOM "${uom || 'blank'}"`);
          }
          if (!['UNRESTRICTED_USE', 'QUALITY_HOLD', 'REJECTED', 'BLOCKED'].includes(qc)) {
            addErr('qcStatus', 'Invalid qcStatus');
          }
          if (!Number.isFinite(qty) || qty < 0) addErr('qty', 'Qty must be >= 0');
          if (!Number.isFinite(unitCost) || unitCost < 0) addErr('unitCost', 'Invalid cost');
          if (recDate && !isValidIsoDate(recDate)) addErr('receivedDate', 'Invalid date (YYYY-MM-DD)');
          if (mfgDate && !isValidIsoDate(mfgDate)) addErr('mfgDate', 'Invalid date (YYYY-MM-DD)');
          if (expDate && !isValidIsoDate(expDate)) addErr('expiryDate', 'Invalid date (YYYY-MM-DD)');

          if (org && batchNumber && materialCode) {
            const key = `${org}::${batchNumber.toLowerCase()}::${materialCode.toLowerCase()}`;
            if (seenInventoryKeys.has(key)) {
              addErr('batchNumber', 'Duplicate SKU/Batch inside file');
            } else {
              seenInventoryKeys.add(key);
              if (existingBatchKeys.has(key)) {
                reasons.push('Notice: Matches existing batch (will update on import)');
              }
            }
          }
        } else {
          const empCode = String(obj.empCode ?? '').trim();
          const name = String(obj.name ?? '').trim();
          const department = String(obj.department ?? '').trim();
          const email = String(obj.email ?? '').trim();
          const joinDate = normalizeExcelDate(obj.joiningDate);
          const basicSalary = Number(obj.basicSalary);
          obj.joiningDate = joinDate;

          if (!empCode) addErr('empCode', 'Missing empCode');
          if (!name) addErr('name', 'Missing name');
          if (!department) addErr('department', 'Missing department');
          if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            addErr('email', 'Invalid email format');
          }
          if (joinDate && !isValidIsoDate(joinDate)) {
            addErr('joiningDate', 'Invalid date (YYYY-MM-DD)');
          }
          if (!Number.isFinite(basicSalary) || basicSalary < 0) {
            addErr('basicSalary', 'Basic salary must be >= 0');
          }
          if (empCode) {
            const k = empCode.toLowerCase();
            if (seenEmpCodes.has(k)) {
              addErr('empCode', 'Duplicate Employee ID inside file');
            } else {
              seenEmpCodes.add(k);
              if (existingEmpCodes.has(`${activeOrgId.toUpperCase()}::${k}`)) {
                reasons.push('Notice: Existing empCode (will update on import)');
              }
            }
          }
        }

        validatedRows.push({
          rowNum,
          data: obj,
          cellErrors,
          reasons,
          isValid: Object.keys(cellErrors).length === 0,
        });
      });

      setPreview({
        entityType,
        fileName: file.name,
        columns: rawHeaders,
        missingColumns,
        rows: validatedRows,
      });
    } catch {
      setParseError('Unable to parse spreadsheet. Download the predefined template and try again.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const canCommit =
    Boolean(preview) &&
    preview!.missingColumns.length === 0 &&
    (excludeInvalid ? stats.valid > 0 : stats.invalid === 0 && stats.total > 0);

  const handleConfirmImport = async () => {
    if (!preview || !canCommit) return;
    const rowsToSend = excludeInvalid
      ? preview.rows.filter((r) => r.isValid).map((r) => r.data)
      : preview.rows.map((r) => r.data);
    const excludedCount = excludeInvalid ? stats.invalid : 0;

    const outcome =
      preview.entityType === 'INVENTORY'
        ? await bulkImportInventory({
            columns: preview.columns,
            rows: rowsToSend,
            fileName: preview.fileName,
            excludedRows: excludedCount,
          })
        : await bulkImportEmployees({
            rows: rowsToSend,
            fileName: preview.fileName,
            excludedRows: excludedCount,
          });

    setLastOutcome(outcome);
    if (outcome.ok) {
      setPreview(null);
      setExcludeInvalid(false);
    }
  };

  const previewCols =
    preview?.entityType === 'EMPLOYEE'
      ? [...EMPLOYEE_IMPORT_COLUMNS]
      : [...INVENTORY_IMPORT_COLUMNS.slice(0, 10), 'expiryDate', 'qcStatus'];

  return (
    <div
      className={`bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl ${
        compact ? 'p-4' : 'p-5'
      } space-y-4`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            Pre-Import Excel Validation Engine
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Row-level validation highlights missing mandatory fields, duplicate SKUs/Employee IDs, invalid dates, and mismatched UOMs before committing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-300 dark:border-slate-700 overflow-hidden text-xs">
            {isSuperDev && (
              <button
                type="button"
                onClick={() => {
                  setEntityType('INVENTORY');
                  setPreview(null);
                  setParseError('');
                }}
                className={`px-3 py-1.5 font-semibold ${
                  entityType === 'INVENTORY'
                    ? 'bg-[#0A6ED1] text-white'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                Inventory Master
              </button>
            )}
            {canImportEmployees && (
              <button
                type="button"
                onClick={() => {
                  setEntityType('EMPLOYEE');
                  setPreview(null);
                  setParseError('');
                }}
                className={`px-3 py-1.5 font-semibold ${
                  entityType === 'EMPLOYEE'
                    ? 'bg-[#0A6ED1] text-white'
                    : 'bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-300'
                }`}
              >
                Employee Onboarding
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleDownloadTemplate}
            className="inline-flex items-center gap-1.5 h-9 px-3 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download Template
          </button>

          <label className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-semibold rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] cursor-pointer whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            Upload Excel / CSV
            <input
              ref={fileRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* Required schema summary */}
      <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2 overflow-x-auto whitespace-nowrap">
        {requiredColumns.join(' | ')}
      </div>

      {parseError && (
        <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {parseError}
        </div>
      )}

      {lastOutcome && (
        <div
          className={`p-3 rounded-lg border text-xs flex items-start gap-2 ${
            lastOutcome.ok
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
          }`}
        >
          {lastOutcome.ok ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          )}
          <div className="space-y-1">
            <div className="font-semibold">{lastOutcome.message || lastOutcome.error}</div>
            {lastOutcome.rowErrors && lastOutcome.rowErrors.length > 0 && (
              <ul className="list-disc list-inside text-[11px] space-y-0.5">
                {lastOutcome.rowErrors.slice(0, 6).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {preview && (
        <div className="border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
          <div className="px-4 py-2.5 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900 dark:text-white">{preview.fileName}</span>
              <span className="text-slate-500">
                Total: <strong className="text-slate-800 dark:text-slate-200">{stats.total}</strong>
              </span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Valid: {stats.valid}
              </span>
              {stats.invalid > 0 && (
                <span className="text-rose-600 dark:text-rose-400 font-semibold">
                  Errors: {stats.invalid}
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {stats.invalid > 0 && (
                <button
                  type="button"
                  onClick={() => setExcludeInvalid((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded border ${
                    excludeInvalid
                      ? 'bg-amber-600 text-white border-amber-700'
                      : 'bg-white dark:bg-slate-900 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-700'
                  }`}
                >
                  <Filter className="w-3 h-3" />
                  {excludeInvalid
                    ? `Excluding ${stats.invalid} Invalid Row(s)`
                    : `Exclude ${stats.invalid} Invalid Row(s)`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setExcludeInvalid(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded"
              >
                <X className="w-3 h-3" />
                Cancel
              </button>
              <button
                type="button"
                disabled={isBusy || !canCommit}
                onClick={() => void handleConfirmImport()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm &amp; Import {excludeInvalid ? stats.valid : stats.total} Row(s)
              </button>
            </div>
          </div>

          {preview.missingColumns.length > 0 && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/40 text-xs text-rose-700 dark:text-rose-300 border-b border-rose-200 dark:border-rose-800">
              Import blocked — missing required column headers:{' '}
              <span className="font-mono font-semibold">{preview.missingColumns.join(', ')}</span>
            </div>
          )}

          {stats.invalid > 0 && !excludeInvalid && (
            <div className="p-2.5 bg-rose-50 dark:bg-rose-950/30 text-[11px] text-rose-700 dark:text-rose-300 border-b border-rose-200 dark:border-rose-800 font-medium">
              Final commit is blocked until all {stats.invalid} invalid row(s) are fixed in the file or excluded using "Exclude {stats.invalid} Invalid Row(s)".
            </div>
          )}

          <div className="overflow-x-auto max-h-72">
            <table className="w-full text-left border-collapse text-[11px]">
              <thead className="sticky top-0 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 z-10">
                <tr>
                  <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Row</th>
                  <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Status</th>
                  {previewCols.map((col) => (
                    <th key={col} className="py-2 px-2.5 font-semibold whitespace-nowrap">
                      {col}
                    </th>
                  ))}
                  <th className="py-2 px-2.5 font-semibold whitespace-nowrap">Validation Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {preview.rows.slice(0, 40).map((vr) => {
                  const excluded = excludeInvalid && !vr.isValid;
                  return (
                    <tr
                      key={vr.rowNum}
                      className={
                        excluded
                          ? 'opacity-45 bg-slate-50 dark:bg-slate-950 line-through'
                          : !vr.isValid
                            ? 'bg-rose-50/40 dark:bg-rose-950/20'
                            : ''
                      }
                    >
                      <td className="py-1.5 px-2.5 font-mono text-slate-500">{vr.rowNum}</td>
                      <td className="py-1.5 px-2.5 whitespace-nowrap">
                        {vr.isValid ? (
                          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                            OK
                          </span>
                        ) : excluded ? (
                          <span className="font-semibold text-slate-500">EXCLUDED</span>
                        ) : (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            ERROR
                          </span>
                        )}
                      </td>
                      {previewCols.map((col) => {
                        const err = vr.cellErrors[col];
                        return (
                          <td
                            key={col}
                            title={err}
                            className={`py-1.5 px-2.5 font-mono whitespace-nowrap ${
                              err
                                ? 'bg-rose-100 dark:bg-rose-900/40 text-rose-800 dark:text-rose-200 font-semibold ring-1 ring-inset ring-rose-400'
                                : ''
                            }`}
                          >
                            {String(vr.data[col] ?? '')}
                          </td>
                        );
                      })}
                      <td className="py-1.5 px-2.5 text-[10px] text-slate-600 dark:text-slate-300 min-w-[180px]">
                        {vr.reasons.length > 0 ? vr.reasons.join(' · ') : 'Ready'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
