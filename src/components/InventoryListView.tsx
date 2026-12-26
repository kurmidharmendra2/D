import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  Database,
  Edit3,
  FileSpreadsheet,
  FileText,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useInventory } from '../context/InventoryContext';
import { INVENTORY_COLUMN_DEFAULTS } from '../data/governanceDefaults';
import { REFERENCE_ITEM_MASTER } from '../data/referenceCatalog';
import { getDaysUntilDate } from '../utils/mrpMath';
import { exportInventoryListPdf, exportStockRegisterExcel } from '../utils/exportReports';
import type {
  AuditChangeDiff,
  MaterialLotDoc,
  MaterialSubGroup,
  UomType,
} from '../types/inventory';

export const InventoryListView: React.FC<{
  onOpenModifyHeaders?: () => void;
}> = ({ onOpenModifyHeaders }) => {
  const {
    materials,
    warehouses,
    workspace,
    hasRegisterSheet,
    headerConfig,
    orgProfile,
    organizationId,
    activeStaffUser,
    permissions,
    loadAttachedInventoryAndMfrs,
    addMaterialLot,
    importFromCatalog,
    updateMaterialQc,
    rectifyMaterialLot,
    deleteMaterialLot,
  } = useInventory();

  const [searchTerm, setSearchTerm] = useState('');
  const [groupFilter, setGroupFilter] = useState<string>('All');
  const [warehouseFilter, setWarehouseFilter] = useState<string>('All');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showCatalogDrawer, setShowCatalogDrawer] = useState(false);
  const [catalogQuery, setCatalogQuery] = useState('');
  const [editingLot, setEditingLot] = useState<MaterialLotDoc | null>(null);

  // Data Rectification modal state
  const [rectifyLot, setRectifyLot] = useState<MaterialLotDoc | null>(null);
  const [rectifyReason, setRectifyReason] = useState('');
  const [rectifyForm, setRectifyForm] = useState({
    itemCode: '',
    controlNo: '',
    name: '',
    uom: 'KG' as UomType,
    subGroup: 'Excipient' as MaterialSubGroup,
    vendorCode: '',
    vendorName: '',
    challanNo: '',
    challanDate: '',
    retestDate: '',
    expiryDate: '',
    retestPeriodDays: 365,
    poRate: 0,
    warehouseId: '',
    quarantineQty: 0,
    undertestQty: 0,
    approvedQty: 0,
    holdQty: 0,
    rejectedQty: 0,
  });

  // Add lot form state
  const [formState, setFormState] = useState({
    itemCode: 'DEMO-MAT-013',
    controlNo: `DEMO-CTRL-${Math.floor(1000 + Math.random() * 8999)}`,
    name: 'Demo Lubricant Vegetable Grade',
    uom: 'KG' as UomType,
    subGroup: 'Excipient' as MaterialSubGroup,
    manufacturer: 'DV001 - Demo Vendor 001',
    vendorCode: 'DV001',
    vendorName: 'Demo Vendor 001',
    warehouseId: warehouses[0]?.id ?? '',
    challanNo: 'DEMO-CHALLAN-0001',
    retestDate: '2027-06-30',
    poRate: 190,
    quarantineQty: 25,
    approvedQty: 50,
    minStock: 15,
    reorderLevel: 30,
    alternateCode: 'DEMO-EXC-005',
  });

  // QC release state
  const [qcReleaseAmount, setQcReleaseAmount] = useState(0);
  const [qcReason, setQcReason] = useState('Routine QC inspection release');

  const activeColumns = useMemo(() => {
    const base = headerConfig?.inventoryColumns?.length
      ? headerConfig.inventoryColumns
      : INVENTORY_COLUMN_DEFAULTS;
    return base.filter((c) => c.visible);
  }, [headerConfig]);

  const warehouseNames = useMemo(() => {
    const m = new Map<string, string>();
    warehouses.forEach((w) => m.set(w.id, `${w.code} · ${w.name}`));
    return m;
  }, [warehouses]);

  const summary = useMemo(() => {
    let totalValue = 0;
    let apiCount = 0;
    let expCount = 0;
    let colourCount = 0;
    let apiValue = 0;
    let expValue = 0;
    let colourValue = 0;
    let quarantineTotal = 0;
    let undertestTotal = 0;
    let approvedTotal = 0;
    let quarantineLots = 0;
    let undertestLots = 0;
    let approvedLots = 0;
    let holdLots = 0;
    let lowStockCount = 0;
    let dueRetestCount = 0;

    for (const m of materials) {
      const combined = m.quarantineQty + m.undertestQty + m.approvedQty;
      const matVal = m.materialValue ?? combined * m.poRate;
      totalValue += matVal;

      const isApi = m.groupCode === 'A' || (!m.groupCode && m.subGroup === 'API');
      const isColour = m.groupCode === 'C' || (!m.groupCode && m.subGroup === 'Colour');
      if (isApi) {
        apiCount++;
        apiValue += matVal;
      } else if (isColour) {
        colourCount++;
        colourValue += matVal;
      } else {
        expCount++;
        expValue += matVal;
      }

      quarantineTotal += m.quarantineQty;
      undertestTotal += m.undertestQty;
      approvedTotal += m.approvedQty;

      if (m.quarantineQty > 0) quarantineLots++;
      if (m.undertestQty > 0) undertestLots++;
      if (m.approvedQty > 0) approvedLots++;
      if (m.holdQty > 0) holdLots++;

      if (m.approvedQty < m.reorderLevel) lowStockCount++;
      if (m.retestDate && getDaysUntilDate(m.retestDate) <= 60) dueRetestCount++;
    }

    return {
      totalValue,
      apiCount,
      expCount,
      colourCount,
      apiValue,
      expValue,
      colourValue,
      quarantineTotal,
      undertestTotal,
      approvedTotal,
      quarantineLots,
      undertestLots,
      approvedLots,
      holdLots,
      lowStockCount,
      dueRetestCount,
    };
  }, [materials]);

  const filteredLots = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return materials.filter((m) => {
      if (groupFilter === 'LowStock' && m.approvedQty >= m.reorderLevel) return false;
      if (groupFilter === 'Quarantine' && m.quarantineQty <= 0) return false;
      if (groupFilter === 'Undertest' && m.undertestQty <= 0) return false;
      if (groupFilter === 'Approved' && m.approvedQty <= 0) return false;
      if (
        groupFilter !== 'All' &&
        groupFilter !== 'LowStock' &&
        groupFilter !== 'Quarantine' &&
        groupFilter !== 'Undertest' &&
        groupFilter !== 'Approved' &&
        m.subGroup !== groupFilter
      ) {
        return false;
      }
      if (warehouseFilter !== 'All' && m.warehouseId !== warehouseFilter) return false;
      if (!q) return true;
      return (
        m.itemCode.toLowerCase().includes(q) ||
        m.controlNo.toLowerCase().includes(q) ||
        m.name.toLowerCase().includes(q) ||
        m.vendorName.toLowerCase().includes(q) ||
        m.challanNo.toLowerCase().includes(q) ||
        (m.docCode ?? '').toLowerCase().includes(q) ||
        m.barcode.toLowerCase().includes(q)
      );
    });
  }, [materials, searchTerm, groupFilter, warehouseFilter]);

  const filteredCatalog = useMemo(() => {
    const q = catalogQuery.trim().toLowerCase();
    if (!q) return REFERENCE_ITEM_MASTER;
    return REFERENCE_ITEM_MASTER.filter(
      (c) =>
        c.itemCode.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.manufacturer.toLowerCase().includes(q) ||
        c.subGroup.toLowerCase().includes(q)
    );
  }, [catalogQuery]);

  const openRectifyModal = (lot: MaterialLotDoc) => {
    setRectifyLot(lot);
    setRectifyReason('');
    setRectifyForm({
      itemCode: lot.itemCode,
      controlNo: lot.controlNo,
      name: lot.name,
      uom: lot.uom,
      subGroup: lot.subGroup,
      vendorCode: lot.vendorCode,
      vendorName: lot.vendorName,
      challanNo: lot.challanNo,
      challanDate: lot.challanDate,
      retestDate: lot.retestDate,
      expiryDate: lot.expiryDate || '',
      retestPeriodDays: lot.retestPeriodDays,
      poRate: lot.poRate,
      warehouseId: lot.warehouseId,
      quarantineQty: lot.quarantineQty,
      undertestQty: lot.undertestQty,
      approvedQty: lot.approvedQty,
      holdQty: lot.holdQty,
      rejectedQty: lot.rejectedQty,
    });
  };

  const rectifyPreviewDiffs = useMemo<AuditChangeDiff[]>(() => {
    if (!rectifyLot) return [];
    const diffs: AuditChangeDiff[] = [];
    (Object.keys(rectifyForm) as Array<keyof typeof rectifyForm>).forEach((k) => {
      const before = String(rectifyLot[k] ?? '');
      const after = String(rectifyForm[k] ?? '');
      if (before !== after) {
        diffs.push({ field: String(k), before: before || '—', after: after || '—' });
      }
    });
    return diffs;
  }, [rectifyLot, rectifyForm]);

  const handleSaveRectification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rectifyLot) return;
    const ok = await rectifyMaterialLot(
      rectifyLot.id,
      {
        ...rectifyForm,
        retestPeriodDays: Math.max(0, Number(rectifyForm.retestPeriodDays) || 0),
        poRate: Math.max(0, Number(rectifyForm.poRate) || 0),
        quarantineQty: Math.max(0, Number(rectifyForm.quarantineQty) || 0),
        undertestQty: Math.max(0, Number(rectifyForm.undertestQty) || 0),
        approvedQty: Math.max(0, Number(rectifyForm.approvedQty) || 0),
        holdQty: Math.max(0, Number(rectifyForm.holdQty) || 0),
        rejectedQty: Math.max(0, Number(rectifyForm.rejectedQty) || 0),
      },
      rectifyReason
    );
    if (ok) {
      setRectifyLot(null);
      setRectifyReason('');
    }
  };

  const handleCreateLot = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetWh = formState.warehouseId || warehouses[0]?.id;
    if (!targetWh) return;
    await addMaterialLot({
      itemCode: formState.itemCode,
      controlNo: formState.controlNo,
      barcode: `${formState.itemCode}-${formState.controlNo}`,
      name: formState.name,
      uom: formState.uom,
      groupName: 'RAW MATERIAL(S)',
      subGroup: formState.subGroup,
      manufacturer: formState.manufacturer,
      vendorCode: formState.vendorCode,
      vendorName: formState.vendorName,
      warehouseId: targetWh,
      challanNo: formState.challanNo,
      challanDate: new Date().toISOString().slice(0, 10),
      retestDate: formState.retestDate,
      retestPeriodDays: 365,
      poRate: formState.poRate,
      quarantineQty: formState.quarantineQty,
      undertestQty: 0,
      approvedQty: formState.approvedQty,
      holdQty: 0,
      rejectedQty: 0,
      minStock: formState.minStock,
      reorderLevel: formState.reorderLevel,
      reserveQty: 0,
      alternateCode: formState.alternateCode,
    });
    setShowAddModal(false);
  };

  const handleReleaseFromQuarantine = async (lot: MaterialLotDoc) => {
    const pending = lot.quarantineQty + lot.undertestQty;
    const qtyToApprove = Math.min(pending, Math.max(0, qcReleaseAmount || pending));
    if (qtyToApprove <= 0) return;

    const fromQuarantine = Math.min(lot.quarantineQty, qtyToApprove);
    const remainingFromUndertest = Math.max(0, qtyToApprove - fromQuarantine);

    await updateMaterialQc(
      lot.id,
      {
        quarantineQty: Number((lot.quarantineQty - fromQuarantine).toFixed(3)),
        undertestQty: Number(Math.max(0, lot.undertestQty - remainingFromUndertest).toFixed(3)),
        approvedQty: Number((lot.approvedQty + qtyToApprove).toFixed(3)),
      },
      qcReason || 'QC Approved & Released'
    );
    setEditingLot(null);
  };

  const handleMoveToUndertest = async (lot: MaterialLotDoc) => {
    if (lot.quarantineQty <= 0) return;
    await updateMaterialQc(
      lot.id,
      {
        quarantineQty: 0,
        undertestQty: Number((lot.undertestQty + lot.quarantineQty).toFixed(3)),
      },
      qcReason || 'Moved lot to QC Undertest'
    );
    setEditingLot(null);
  };

  const cellValueForColumn = (lot: MaterialLotDoc, key: string): string | number => {
    const val =
      lot.materialValue ??
      (lot.quarantineQty + lot.undertestQty + lot.approvedQty) * lot.poRate;
    switch (key) {
      case 'entityCode':
        return lot.entityCode ?? '183';
      case 'divisionCode':
        return lot.divisionCode ?? 'F';
      case 'storeCode':
        return lot.storeCode ?? '1';
      case 'materialType':
        return lot.materialType ?? 'RM';
      case 'controlNo':
        return lot.controlNo;
      case 'retestDate':
        return lot.retestDate || '—';
      case 'expiryDate':
        return lot.expiryDate || '—';
      case 'batchDate':
        return lot.batchDate || '—';
      case 'materialSource':
        return lot.materialSource || '—';
      case 'docCode':
        return lot.docCode || '—';
      case 'docDate':
        return lot.docDate || '—';
      case 'itemCode':
        return lot.itemCode;
      case 'name':
        return lot.name;
      case 'uom':
        return lot.uom === 'Ltr' ? 'Ltrs.' : 'Kgs.';
      case 'groupCode':
        return lot.groupCode ?? lot.subGroup[0];
      case 'vendorName':
        return `${lot.vendorCode} · ${lot.vendorName}`;
      case 'challanNo':
        return lot.challanNo || '—';
      case 'challanDate':
        return lot.challanDate || '—';
      case 'retestPeriodDays':
        return lot.retestPeriodDays;
      case 'poRate':
        return lot.poRate.toLocaleString('en-IN', { maximumFractionDigits: 2 });
      case 'materialValue':
        return val.toLocaleString('en-IN', { maximumFractionDigits: 2 });
      case 'quarantineQty':
        return lot.quarantineQty;
      case 'undertestQty':
        return lot.undertestQty;
      case 'approvedQty':
        return lot.approvedQty;
      case 'rejectedOwnQty':
        return lot.rejectedOwnQty ?? 0;
      case 'rejectedPartyQty':
        return lot.rejectedPartyQty ?? 0;
      case 'holdQty':
        return lot.holdQty;
      case 'rejectedIssuedQty':
        return lot.rejectedIssuedQty ?? 0;
      default:
        return '—';
    }
  };

  const isNumericCol = (key: string) =>
    [
      'retestPeriodDays',
      'poRate',
      'materialValue',
      'quarantineQty',
      'undertestQty',
      'approvedQty',
      'rejectedOwnQty',
      'rejectedPartyQty',
      'holdQty',
      'rejectedIssuedQty',
    ].includes(key);

  const handleExportExcel = () => {
    exportStockRegisterExcel(filteredLots, warehouseNames, {
      workspaceName: headerConfig?.appTitle || workspace?.name || 'Dharmendra',
      headerConfig,
      activeStaffUser,
      orgProfile,
      organizationId,
    });
  };

  const canAddOrImport = permissions.canReceiveStock || permissions.canRectifyData;
  const showActionCol =
    permissions.canApproveQc || permissions.canRectifyData || permissions.canDeleteLot;

  return (
    <div className="space-y-6">
      {/* Prompt to sync exact 41-lot register if not yet loaded */}
      {!hasRegisterSheet && (permissions.canReceiveStock || permissions.canManageUsers) && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Load Attached 41-Lot RM Inventory Register &amp; MFR Formulas
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Import the complete Entity 183 / Div F / Store 1 register (Control Nos. 122600001–122600041) plus Zerodol P &amp; HCQS 200 MFR/BOM sheets.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAttachedInventoryAndMfrs()}
            className="inline-flex items-center gap-2 h-10 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            Load 41-Lot RM + MFR Sheet
          </button>
        </div>
      )}

      {/* KPI Strip matching RM Inventory Sheet */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total RM Lots</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            {materials.length}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            API: {summary.apiCount} · Exp: {summary.expCount} · Col: {summary.colourCount}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Total Material Value</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-slate-900 dark:text-slate-100">
            ₹{summary.totalValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            API ₹{summary.apiValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">Excipient &amp; Colour Value</div>
          <div className="mt-1 text-lg font-bold tabular-data text-slate-900 dark:text-slate-100">
            ₹{summary.expValue.toLocaleString('en-IN', { maximumFractionDigits: 2 })}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            Colour: ₹{summary.colourValue.toLocaleString('en-IN', { maximumFractionDigits: 0 })}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">QC Lot Status Counts</div>
          <div className="mt-1 text-2xl font-bold tabular-data text-emerald-600 dark:text-emerald-400">
            {summary.approvedLots} Appr
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-data">
            Quar: {summary.quarantineLots} · Undertest: {summary.undertestLots} · Hold: {summary.holdLots}
          </div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 dark:text-slate-400">QC Qty Breakdown</div>
          <div className="mt-1 text-lg font-bold tabular-data text-slate-900 dark:text-slate-100">
            {summary.approvedTotal.toFixed(1)} Appr
          </div>
          <div className="mt-1 text-xs text-amber-600 dark:text-amber-400 tabular-data">
            Q: {summary.quarantineTotal.toFixed(1)} · UT: {summary.undertestTotal.toFixed(1)}
          </div>
        </div>
      </div>

      {/* Filters & Toolbar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search RM code, control no, doc code, challan, or vendor..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-10 pl-9 pr-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={warehouseFilter}
              onChange={(e) => setWarehouseFilter(e.target.value)}
              className="h-10 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
            >
              <option value="All">All Allowed Warehouses</option>
              {warehouses.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.code} — {w.name}
                </option>
              ))}
            </select>

            {permissions.canModifyHeaders && onOpenModifyHeaders && (
              <button
                type="button"
                onClick={onOpenModifyHeaders}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Modify Headers
              </button>
            )}

            {canAddOrImport && (
              <button
                type="button"
                onClick={() => setShowCatalogDrawer(true)}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <BookOpen className="w-3.5 h-3.5" />
                Item Master Catalog
              </button>
            )}

            <button
              type="button"
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Excel
            </button>

            <button
              type="button"
              onClick={() =>
                exportInventoryListPdf(
                  filteredLots,
                  warehouseNames,
                  headerConfig?.appTitle || workspace?.name || 'Dharmendra',
                  headerConfig,
                  activeStaffUser
                )
              }
              className="inline-flex items-center gap-1.5 h-10 px-3 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5" />
              PDF
            </button>

            {canAddOrImport && (
              <button
                type="button"
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 h-10 px-4 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 hover:opacity-90 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Lot
              </button>
            )}
          </div>
        </div>

        {/* Segmented SubGroup & QC Filter */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg w-fit">
          {[
            'All',
            'API',
            'Compensating Diluent',
            'Excipient',
            'Coating',
            'Solvent',
            'Colour',
            'Quarantine',
            'Undertest',
            'Approved',
            'LowStock',
          ].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setGroupFilter(tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                groupFilter === tab
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab === 'LowStock'
                ? 'Low Stock Alerts'
                : tab === 'Quarantine'
                  ? orgProfile.terms.stages.quarantine
                  : tab === 'Undertest'
                    ? orgProfile.terms.stages.undertest
                    : tab === 'Approved'
                      ? orgProfile.terms.stages.approved
                      : tab}
            </button>
          ))}
        </div>
      </div>

      {/* RM Inventory Table (Dynamic Modified Headers & Allowed Visibility) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <div>
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {orgProfile.terms.inventoryHeading}
            </span>{' '}
            ·{' '}
            <span className="font-mono text-sky-700 dark:text-sky-400">
              {organizationId} ({orgProfile.shortLabel})
            </span>{' '}
            · {headerConfig?.entityHeaderLabel ?? orgProfile.defaultEntityLabel} ·{' '}
            {headerConfig?.divisionHeaderLabel ?? orgProfile.defaultDivisionLabel} ·{' '}
            {headerConfig?.storeHeaderLabel ?? orgProfile.defaultStoreLabel}
          </div>
          <div className="tabular-data">
            Showing {filteredLots.length} lot(s) · {activeColumns.length} allowed column(s)
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {activeColumns.map((col) => (
                  <th
                    key={col.key}
                    className={`py-2.5 px-2.5 font-medium ${
                      isNumericCol(col.key) ? 'text-right' : ''
                    }`}
                  >
                    {col.label}
                  </th>
                ))}
                {showActionCol && <th className="py-2.5 px-3 font-medium text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredLots.length === 0 ? (
                <tr>
                  <td
                    colSpan={activeColumns.length + (showActionCol ? 1 : 0)}
                    className="py-10 text-center text-slate-500 dark:text-slate-400"
                  >
                    No inventory lots match your role scope or current filter.
                  </td>
                </tr>
              ) : (
                filteredLots.map((lot) => {
                  const daysLeft = lot.retestDate ? getDaysUntilDate(lot.retestDate) : 999;
                  const isLow = lot.approvedQty < lot.reorderLevel;
                  return (
                    <tr
                      key={lot.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 whitespace-nowrap"
                    >
                      {activeColumns.map((col) => {
                        const raw = cellValueForColumn(lot, col.key);
                        if (col.key === 'retestDate') {
                          return (
                            <td
                              key={col.key}
                              className={`py-2 px-2.5 tabular-data ${
                                daysLeft <= 30
                                  ? 'text-red-600 dark:text-red-400 font-semibold'
                                  : daysLeft <= 60
                                    ? 'text-amber-600 dark:text-amber-400'
                                    : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'controlNo' || col.key === 'docCode' || col.key === 'challanNo') {
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-2.5 font-mono text-slate-700 dark:text-slate-300"
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'itemCode') {
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-2.5 font-mono font-semibold text-slate-900 dark:text-slate-100"
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'name' || col.key === 'vendorName') {
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-2.5 text-slate-800 dark:text-slate-200 max-w-[220px] truncate"
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'quarantineQty') {
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-2.5 text-right tabular-data text-amber-600 dark:text-amber-400"
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'undertestQty') {
                          return (
                            <td
                              key={col.key}
                              className="py-2 px-2.5 text-right tabular-data text-sky-600 dark:text-sky-400"
                            >
                              {raw}
                            </td>
                          );
                        }
                        if (col.key === 'approvedQty') {
                          return (
                            <td
                              key={col.key}
                              className={`py-2 px-2.5 text-right tabular-data font-semibold ${
                                isLow
                                  ? 'text-red-600 dark:text-red-400'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {raw}
                            </td>
                          );
                        }
                        return (
                          <td
                            key={col.key}
                            className={`py-2 px-2.5 ${
                              isNumericCol(col.key)
                                ? 'text-right tabular-data text-slate-700 dark:text-slate-300'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {raw}
                          </td>
                        );
                      })}

                      {showActionCol && (
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-1.5">
                          {permissions.canApproveQc && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLot(lot);
                                setQcReleaseAmount(lot.quarantineQty + lot.undertestQty);
                                setQcReason('QC inspection clearance');
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              QC Action
                            </button>
                          )}
                          {permissions.canRectifyData && (
                            <button
                              type="button"
                              onClick={() => openRectifyModal(lot)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/40 whitespace-nowrap"
                            >
                              <Edit3 className="w-3 h-3" />
                              Rectify
                            </button>
                          )}
                          {permissions.canDeleteLot && (
                            <button
                              type="button"
                              onClick={() => void deleteMaterialLot(lot.id, 'Lot deleted by Admin')}
                              aria-label={`Delete lot ${lot.controlNo}`}
                              className="inline-flex items-center p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Data Rectification Modal with Mandatory Audit Trail */}
      {rectifyLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleSaveRectification(e)}
            className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Audited Data Rectification — {rectifyLot.itemCode} ({rectifyLot.controlNo})
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every modified field is recorded permanently in the immutable Audit Trail with Before → After values and your mandatory reason.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Material Code</label>
                <input
                  required
                  value={rectifyForm.itemCode}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, itemCode: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Control No.</label>
                <input
                  required
                  value={rectifyForm.controlNo}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, controlNo: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Warehouse Location</label>
                <select
                  value={rectifyForm.warehouseId}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, warehouseId: e.target.value })}
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} — {w.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Material Name</label>
                <input
                  required
                  value={rectifyForm.name}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, name: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">SubGroup</label>
                <select
                  value={rectifyForm.subGroup}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, subGroup: e.target.value as MaterialSubGroup })
                  }
                  className="w-full h-9 px-2.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="API">API</option>
                  <option value="Compensating Diluent">Compensating Diluent</option>
                  <option value="Excipient">Excipient</option>
                  <option value="Coating">Coating</option>
                  <option value="Solvent">Solvent</option>
                  <option value="Colour">Colour</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Vendor Code</label>
                <input
                  value={rectifyForm.vendorCode}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, vendorCode: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Vendor Name</label>
                <input
                  value={rectifyForm.vendorName}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, vendorName: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Challan No.</label>
                <input
                  value={rectifyForm.challanNo}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, challanNo: e.target.value })}
                  className="w-full h-9 px-3 text-sm font-mono rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Retest Date</label>
                <input
                  value={rectifyForm.retestDate}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, retestDate: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Expiry Date</label>
                <input
                  value={rectifyForm.expiryDate}
                  onChange={(e) => setRectifyForm({ ...rectifyForm, expiryDate: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">PO Rate (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={rectifyForm.poRate}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, poRate: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Quarantine</label>
                <input
                  type="number"
                  step="0.001"
                  value={rectifyForm.quarantineQty}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, quarantineQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Undertest</label>
                <input
                  type="number"
                  step="0.001"
                  value={rectifyForm.undertestQty}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, undertestQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Approved</label>
                <input
                  type="number"
                  step="0.001"
                  value={rectifyForm.approvedQty}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, approvedQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Hold Qty</label>
                <input
                  type="number"
                  step="0.001"
                  value={rectifyForm.holdQty}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, holdQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Rejected Qty</label>
                <input
                  type="number"
                  step="0.001"
                  value={rectifyForm.rejectedQty}
                  onChange={(e) =>
                    setRectifyForm({ ...rectifyForm, rejectedQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            {rectifyPreviewDiffs.length > 0 && (
              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5 text-xs">
                <div className="font-medium text-slate-700 dark:text-slate-300">
                  Pending Audit Trail Changes ({rectifyPreviewDiffs.length})
                </div>
                <div className="max-h-28 overflow-y-auto space-y-1">
                  {rectifyPreviewDiffs.map((d) => (
                    <div key={d.field} className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-slate-500">{d.field}:</span>
                      <span className="text-red-600 dark:text-red-400 line-through">{d.before}</span>
                      <span className="text-slate-400">→</span>
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {d.after}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                Mandatory Audit Justification / Reason
              </label>
              <input
                required
                value={rectifyReason}
                onChange={(e) => setRectifyReason(e.target.value)}
                placeholder="e.g., Corrected COA retest extension date per QC-2026-884 & adjusted PO rate"
                className="w-full h-10 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setRectifyLot(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={rectifyPreviewDiffs.length === 0 || !rectifyReason.trim()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 disabled:opacity-40"
              >
                Commit Rectification &amp; Log Audit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* QC Release / Undertest Modal */}
      {editingLot && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              QC Inspection — {editingLot.itemCode} ({editingLot.controlNo})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {editingLot.name}
            </p>
            <div className="grid grid-cols-3 gap-3 text-center p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
              <div>
                <div className="text-[11px] text-slate-500">Quarantine</div>
                <div className="text-sm font-semibold tabular-data text-amber-600 dark:text-amber-400">
                  {editingLot.quarantineQty} {editingLot.uom}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Undertest</div>
                <div className="text-sm font-semibold tabular-data text-sky-600 dark:text-sky-400">
                  {editingLot.undertestQty} {editingLot.uom}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">Approved</div>
                <div className="text-sm font-semibold tabular-data text-emerald-600 dark:text-emerald-400">
                  {editingLot.approvedQty} {editingLot.uom}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                Quantity to Approve / Release ({editingLot.uom})
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                max={editingLot.quarantineQty + editingLot.undertestQty}
                value={qcReleaseAmount}
                onChange={(e) => setQcReleaseAmount(Number(e.target.value))}
                className="w-full h-10 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                QC Audit Reason
              </label>
              <input
                value={qcReason}
                onChange={(e) => setQcReason(e.target.value)}
                className="w-full h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingLot(null)}
                className="px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              {editingLot.quarantineQty > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMoveToUndertest(editingLot)}
                  className="px-3.5 py-2 text-xs font-medium rounded-lg border border-sky-300 dark:border-sky-800 text-sky-700 dark:text-sky-300"
                >
                  Move to Undertest
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleReleaseFromQuarantine(editingLot)}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
              >
                Approve &amp; Release
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Lot Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <form
            onSubmit={(e) => void handleCreateLot(e)}
            className="w-full max-w-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 space-y-4 my-8"
          >
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Receive Raw Material Lot
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Item Code</label>
                <input
                  required
                  value={formState.itemCode}
                  onChange={(e) => setFormState({ ...formState, itemCode: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Control No.</label>
                <input
                  required
                  value={formState.controlNo}
                  onChange={(e) => setFormState({ ...formState, controlNo: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Material Name</label>
              <input
                required
                value={formState.name}
                onChange={(e) => setFormState({ ...formState, name: e.target.value })}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">SubGroup</label>
                <select
                  value={formState.subGroup}
                  onChange={(e) =>
                    setFormState({ ...formState, subGroup: e.target.value as MaterialSubGroup })
                  }
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="API">API</option>
                  <option value="Compensating Diluent">Compensating Diluent</option>
                  <option value="Excipient">Excipient</option>
                  <option value="Coating">Coating</option>
                  <option value="Solvent">Solvent</option>
                  <option value="Colour">Colour</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">UOM</label>
                <select
                  value={formState.uom}
                  onChange={(e) =>
                    setFormState({ ...formState, uom: e.target.value as UomType })
                  }
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  <option value="KG">KG</option>
                  <option value="Ltr">Ltr</option>
                  <option value="Unit">Unit</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Warehouse</label>
                <select
                  value={formState.warehouseId || warehouses[0]?.id || ''}
                  onChange={(e) => setFormState({ ...formState, warehouseId: e.target.value })}
                  className="w-full h-9 px-2 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                >
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Quarantine Qty</label>
                <input
                  type="number"
                  step="0.01"
                  value={formState.quarantineQty}
                  onChange={(e) =>
                    setFormState({ ...formState, quarantineQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Approved Qty</label>
                <input
                  type="number"
                  step="0.01"
                  value={formState.approvedQty}
                  onChange={(e) =>
                    setFormState({ ...formState, approvedQty: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Reorder Level</label>
                <input
                  type="number"
                  step="0.01"
                  value={formState.reorderLevel}
                  onChange={(e) =>
                    setFormState({ ...formState, reorderLevel: Number(e.target.value) })
                  }
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Retest Date</label>
                <input
                  type="date"
                  value={formState.retestDate}
                  onChange={(e) => setFormState({ ...formState, retestDate: e.target.value })}
                  className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">PO Rate (₹)</label>
                <input
                  type="number"
                  step="0.01"
                  value={formState.poRate}
                  onChange={(e) => setFormState({ ...formState, poRate: Number(e.target.value) })}
                  className="w-full h-9 px-3 text-sm tabular-data rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950"
              >
                Save Lot
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reference Item Master Catalog Drawer */}
      {showCatalogDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/50">
          <div className="w-full max-w-xl bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 flex flex-col">
            <div className="p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Item Master Reference Catalog
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Import approved pharmacopoeia materials directly into your warehouse inventory.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCatalogDrawer(false)}
                className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300"
              >
                Close
              </button>
            </div>
            <div className="p-4 border-b border-slate-200 dark:border-slate-800">
              <input
                type="text"
                placeholder="Filter by code, name, manufacturer..."
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                className="w-full h-9 px-3 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex-1 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCatalog.map((item) => (
                <div
                  key={item.itemCode}
                  className="p-4 flex items-center justify-between gap-4 hover:bg-slate-50 dark:hover:bg-slate-800/40"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {item.itemCode}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{item.subGroup}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{item.uom}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate mt-0.5">
                      {item.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      {item.manufacturer}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!warehouses.length}
                    onClick={() =>
                      warehouses[0] && void importFromCatalog(item, warehouses[0].id)
                    }
                    className="px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 shrink-0 disabled:opacity-40"
                  >
                    + Receive Lot
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
