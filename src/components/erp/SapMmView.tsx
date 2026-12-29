import React, { useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  GitBranch,
  Layers,
  Plus,
  Printer,
  Search,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { exportTableToExcel, exportTableToPdf } from '../../utils/erpPdfExcel';
import { DEPARTMENTS } from '../../data/erpConstants';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { PrintablePoModal } from './PrintDocuments';
import { SapMmLedgerObycPanel, SapMmP2pChainPanel } from './SapMmP2pPanels';
import type { PurchaseOrder, Vendor } from '../../types/erp';

type MmTab = 'po' | 'pr' | 'rfq' | 'vendors' | 'p2p' | 'ledger';

export const SapMmView: React.FC = () => {
  const {
    activeOrganisation,
    industryProfile,
    can,
    vendors,
    purchaseRequisitions,
    rfqs,
    purchaseOrders,
    createVendor,
    createPr,
    reviewPr,
    approvePr,
    createRfqFromPr,
    createPo,
    reviewPo,
    approvePo,
  } = useErp();

  const [tab, setTab] = useState<MmTab>('po');
  const [search, setSearch] = useState('');
  const [showPrModal, setShowPrModal] = useState(false);
  const [showPoModal, setShowPoModal] = useState(false);
  const [showVendorModal, setShowVendorModal] = useState(false);
  const [rfqTargetPrId, setRfqTargetPrId] = useState<string | null>(null);
  const [printPo, setPrintPo] = useState<PurchaseOrder | null>(null);

  // Forms
  const [prForm, setPrForm] = useState({
    materialCode: 'RM-204',
    materialName: 'Ibuprofen Granules DC-90',
    qty: 600,
    uom: 'KG',
    estimatedUnitCost: 920,
    requiredDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    department: DEPARTMENTS[2],
  });

  const [poForm, setPoForm] = useState({
    prNumber: '',
    rfqNumber: '',
    vendorId: vendors[0]?.id ?? '',
    materialCode: 'RM-101',
    materialName: 'Paracetamol IP API Grade',
    qty: 500,
    uom: 'KG',
    unitPrice: 1240,
    gstPct: 18,
    expectedDate: new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10),
    overDeliveryTolPct: 10,
  });

  const [vendorForm, setVendorForm] = useState<Omit<Vendor, 'id' | 'organisation_id'>>({
    code: `VND-${Math.floor(110 + Math.random() * 880)}`,
    name: '',
    category: 'API / Raw Material',
    gstin: '27AAACV5420B1Z4',
    email: '',
    phone: '',
    rating: 90,
    onTimePct: 92,
    qualityScorePct: 95,
    paymentTerms: 'Net 30 Days',
    status: 'APPROVED',
  });

  const [rfqForm, setRfqForm] = useState({
    vendorId: vendors[0]?.id ?? '',
    quotedPrice: 1180,
    deliveryDays: 4,
  });

  const canAdd = can('mm', 'add');
  const canApprove = can('mm', 'approve');
  const q = search.trim().toLowerCase();

  const filteredPos = purchaseOrders.filter(
    (p) =>
      !q ||
      p.poNumber.toLowerCase().includes(q) ||
      p.vendorName.toLowerCase().includes(q) ||
      p.materialName.toLowerCase().includes(q)
  );
  const filteredPrs = purchaseRequisitions.filter(
    (p) =>
      !q ||
      p.prNumber.toLowerCase().includes(q) ||
      p.materialName.toLowerCase().includes(q) ||
      p.department.toLowerCase().includes(q)
  );
  const filteredRfqs = rfqs.filter(
    (r) =>
      !q ||
      r.rfqNumber.toLowerCase().includes(q) ||
      r.vendorName.toLowerCase().includes(q) ||
      r.materialName.toLowerCase().includes(q)
  );
  const filteredVendors = vendors.filter(
    (v) =>
      !q ||
      v.code.toLowerCase().includes(q) ||
      v.name.toLowerCase().includes(q) ||
      v.category.toLowerCase().includes(q)
  );

  const totalPoValue = purchaseOrders.reduce((s, p) => s + p.totalAmount, 0);
  const pendingApprovalPos = purchaseOrders.filter((p) => p.status === 'PENDING_APPROVAL' || p.status === 'DRAFT').length;
  const autoPrCount = purchaseRequisitions.filter((p) => p.sourceTrigger !== 'MANUAL').length;

  const statusTone = (status: string) => {
    if (status === 'APPROVED' || status === 'GATE_NOTIFIED' || status === 'GRN_POSTED' || status === 'CLOSED' || status === 'AWARDED' || status === 'CONVERTED_TO_PO') {
      return 'text-emerald-600 dark:text-emerald-400';
    }
    if (status === 'PENDING_APPROVAL' || status === 'QUOTED' || status === 'PROBATION' || status === 'PARTIAL_GRN') {
      return 'text-amber-600 dark:text-amber-400';
    }
    if (status === 'REJECTED' || status === 'BLOCKED') {
      return 'text-rose-600 dark:text-rose-400';
    }
    return 'text-slate-600 dark:text-slate-400';
  };

  const handleExport = (fmt: 'excel' | 'pdf') => {
    const orgId = activeOrganisation?.organisation_id || 'ORG';
    const headers = ['PO Number', 'PR Ref', 'Vendor', 'Material', 'Qty', 'UOM', 'Total (INR)', 'Expected Date', 'Status'];
    const rows = filteredPos.map((p) => [
      p.poNumber,
      p.prNumber || 'Direct',
      p.vendorName,
      `${p.materialCode} ${p.materialName}`,
      p.qty,
      p.uom,
      p.totalAmount,
      p.expectedDate,
      p.status,
    ]);
    if (fmt === 'excel') {
      exportTableToExcel('Purchase Orders', headers, rows, `SAP_MM_PO_${orgId}.xlsx`);
    } else {
      exportTableToPdf(`Purchase Orders — ${orgId}`, `${activeOrganisation?.name ?? ''} · Total: ${rows.length}`, headers, rows, `SAP_MM_PO_${orgId}.pdf`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Procurement & Materials Management — Materials Management & Procurement
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Purchase Requisitions, RFQ bidding, Purchase Orders & Vendor Scoring · Approving a PO notifies Security Gate & Warehouse automatically
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <DocumentAttachmentsButton module="mm" recordRef="MM-PROCUREMENT" />
          <button
            type="button"
            onClick={() => handleExport('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Excel
          </button>
          <button
            type="button"
            onClick={() => handleExport('pdf')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            PDF
          </button>
          {canAdd && (
            <>
              <button
                type="button"
                onClick={() => setShowPrModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 dark:border-sky-500 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                New PR
              </button>
              <button
                type="button"
                onClick={() => {
                  setPoForm((f) => ({ ...f, vendorId: vendors[0]?.id ?? f.vendorId }));
                  setShowPoModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Create PO
              </button>
            </>
          )}
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Total PO Commitment</div>
          <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-data">
            ₹{totalPoValue.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{purchaseOrders.length} active purchase orders</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">PO Pending Approval</div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-data">{pendingApprovalPos}</div>
          <div className="text-[11px] text-slate-500 mt-1">Approvals trigger Gate & WM alert</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Auto-Triggered PRs</div>
          <div className="text-xl font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-data">{autoPrCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">Generated by WM reorder & PP MRP</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Qualified Vendors</div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-data">
            {vendors.filter((v) => v.status === 'APPROVED').length} / {vendors.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Avg quality score {vendors.length ? Math.round(vendors.reduce((s, v) => s + v.qualityScorePct, 0) / vendors.length) : 0}%</div>
        </div>
      </div>

      {/* Sub-navigation + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          {[
            { id: 'po' as const, label: `Purchase Orders (${purchaseOrders.length})`, icon: ShoppingCart },
            { id: 'pr' as const, label: `Requisitions (${purchaseRequisitions.length})`, icon: FileText },
            { id: 'rfq' as const, label: `RFQs & Quotes (${rfqs.length})`, icon: Truck },
            { id: 'vendors' as const, label: `Vendor Master (${vendors.length})`, icon: Users },
            { id: 'p2p' as const, label: 'P2P Chain & MIRO', icon: GitBranch },
            { id: 'ledger' as const, label: 'MATDOC / OBYC', icon: Layers },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400'
                    : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter PO, PR, vendor, material..."
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded focus:outline-none focus:border-[#0A6ED1]"
          />
        </div>
      </div>

      {/* PO Tab */}
      {tab === 'po' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">PO No.</th>
                <th className="py-2.5 px-3">Vendor</th>
                <th className="py-2.5 px-3">{industryProfile.materialTerm}</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3 text-right">Total (incl. GST)</th>
                <th className="py-2.5 px-3">Expected</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredPos.map((po) => (
                <tr key={po.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-data">
                    {po.poNumber}
                    {po.prNumber && <div className="text-[10px] font-normal text-slate-500">Ref: {po.prNumber}{po.rfqNumber ? ` · ${po.rfqNumber}` : ''}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{po.vendorName}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{po.materialName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{po.materialCode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-medium text-slate-800 dark:text-slate-200">
                    {po.qty.toLocaleString('en-IN')} {po.uom}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold text-slate-900 dark:text-white">
                    ₹{po.totalAmount.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 tabular-data text-slate-600 dark:text-slate-400">{po.expectedDate}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(po.status)}`}>{po.status.replace(/_/g, ' ')}</span>
                    {po.workflowStage && po.status === 'PENDING_APPROVAL' && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Stage: <span className="font-semibold text-slate-700 dark:text-slate-300">{po.workflowStage.replace(/_/g, ' ')}</span>
                        {po.pendingReviewerRole ? ` · Next: ${po.pendingReviewerRole}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPrintPo(po)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded whitespace-nowrap shrink-0"
                      >
                        <Printer className="w-3 h-3" />
                        Print PO
                      </button>
                      {canApprove && (po.status === 'PENDING_APPROVAL' || po.status === 'DRAFT') ? (
                        <>
                          {po.workflowStage !== 'CHECKED_REVIEWED' && (
                            <button
                              type="button"
                              onClick={() => reviewPo(po.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded whitespace-nowrap shrink-0"
                              title="Supervisor / Checker Verification"
                            >
                              Verify
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => approvePo(po.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Approve & Notify Gate
                          </button>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-400">
                          {po.status === 'GATE_NOTIFIED' ? 'Gate & WM Notified' : 'Recorded'}
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredPos.length === 0 && (
                <tr>
                  <td colSpan={8} className="py-8 text-center text-xs text-slate-500">
                    No purchase orders match the active filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* PR Tab */}
      {tab === 'pr' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">PR Number</th>
                <th className="py-2.5 px-3">Material</th>
                <th className="py-2.5 px-3 text-right">Qty</th>
                <th className="py-2.5 px-3">Department / Trigger</th>
                <th className="py-2.5 px-3">Required By</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredPrs.map((pr) => (
                <tr key={pr.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-data">
                    {pr.prNumber}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{pr.materialName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{pr.materialCode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-medium">
                    {pr.qty.toLocaleString('en-IN')} {pr.uom}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    <div>{pr.department}</div>
                    <div className="text-[11px] text-sky-600 dark:text-sky-400 font-medium">{pr.sourceTrigger}</div>
                  </td>
                  <td className="py-2.5 px-3 tabular-data text-slate-600 dark:text-slate-400">{pr.requiredDate}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(pr.status)}`}>{pr.status.replace(/_/g, ' ')}</span>
                    {pr.workflowStage && pr.status === 'PENDING_APPROVAL' && (
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Stage: <span className="font-semibold text-slate-700 dark:text-slate-300">{pr.workflowStage.replace(/_/g, ' ')}</span>
                        {pr.pendingReviewerRole ? ` · Next: ${pr.pendingReviewerRole}` : ''}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5">
                    {canApprove && (pr.status === 'DRAFT' || pr.status === 'PENDING_APPROVAL') && (
                      <>
                        {pr.workflowStage !== 'CHECKED_REVIEWED' && (
                          <button
                            type="button"
                            onClick={() => reviewPr(pr.id)}
                            className="px-2 py-1 text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white rounded whitespace-nowrap shrink-0"
                          >
                            Verify
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => approvePr(pr.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
                        >
                          Approve PR
                        </button>
                      </>
                    )}
                    {canAdd && pr.status === 'APPROVED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setRfqForm({
                              vendorId: vendors[0]?.id ?? '',
                              quotedPrice: pr.estimatedUnitCost,
                              deliveryDays: 5,
                            });
                            setRfqTargetPrId(pr.id);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          Issue RFQ
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPoForm({
                              prNumber: pr.prNumber,
                              rfqNumber: '',
                              vendorId: vendors[0]?.id ?? '',
                              materialCode: pr.materialCode,
                              materialName: pr.materialName,
                              qty: pr.qty,
                              uom: pr.uom,
                              unitPrice: pr.estimatedUnitCost,
                              gstPct: 18,
                              expectedDate: pr.requiredDate,
                              overDeliveryTolPct: 10,
                            });
                            setShowPoModal(true);
                          }}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
                        >
                          Convert to PO
                        </button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* RFQ Tab */}
      {tab === 'rfq' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">RFQ No.</th>
                <th className="py-2.5 px-3">Linked PR</th>
                <th className="py-2.5 px-3">Vendor</th>
                <th className="py-2.5 px-3">Material & Qty</th>
                <th className="py-2.5 px-3 text-right">Quoted Rate</th>
                <th className="py-2.5 px-3 text-right">Lead Time</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {filteredRfqs.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white tabular-data">{r.rfqNumber}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">{r.prNumber}</td>
                  <td className="py-2.5 px-3 text-slate-800 dark:text-slate-200">{r.vendorName}</td>
                  <td className="py-2.5 px-3">
                    {r.materialName} · <span className="tabular-data font-medium">{r.qty} {r.uom}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{r.quotedUnitPrice.toLocaleString('en-IN')}/{r.uom}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">{r.deliveryDays} days</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(r.status)}`}>{r.status}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canAdd && r.status === 'QUOTED' && (
                      <button
                        type="button"
                        onClick={() => {
                          setPoForm({
                            prNumber: r.prNumber,
                            rfqNumber: r.rfqNumber,
                            vendorId: r.vendorId,
                            materialCode: r.materialCode,
                            materialName: r.materialName,
                            qty: r.qty,
                            uom: r.uom,
                            unitPrice: r.quotedUnitPrice,
                            gstPct: 18,
                            expectedDate: new Date(Date.now() + r.deliveryDays * 86400000).toISOString().slice(0, 10),
                            overDeliveryTolPct: 10,
                          });
                          setShowPoModal(true);
                        }}
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
                      >
                        Award PO
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Vendor Master Tab */}
      {tab === 'vendors' && (
        <div className="space-y-3">
          {canAdd && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShowVendorModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Vendor
              </button>
            </div>
          )}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Code</th>
                  <th className="py-2.5 px-3">Vendor Name & GSTIN</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right">Rating</th>
                  <th className="py-2.5 px-3 text-right">On-Time %</th>
                  <th className="py-2.5 px-3 text-right">Quality %</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {filteredVendors.map((v) => (
                  <tr key={v.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{v.code}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{v.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{v.gstin} · {v.paymentTerms}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{v.category}</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-bold text-[#0A6ED1] dark:text-sky-400">{v.rating}/100</td>
                    <td className="py-2.5 px-3 text-right tabular-data">{v.onTimePct}%</td>
                    <td className="py-2.5 px-3 text-right tabular-data">{v.qualityScorePct}%</td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${statusTone(v.status)}`}>{v.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* P2P Document Chain & MIRO Tab */}
      {tab === 'p2p' && <SapMmP2pChainPanel search={search} />}

      {/* MATDOC Movement Ledger & Configurable OBYC Rules Tab */}
      {tab === 'ledger' && <SapMmLedgerObycPanel search={search} />}

      {/* Modal: Create PR */}
      {showPrModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create Purchase Requisition</h3>
              <button type="button" onClick={() => setShowPrModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Material Code</label>
                <input
                  value={prForm.materialCode}
                  onChange={(e) => setPrForm({ ...prForm, materialCode: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">UOM</label>
                <input
                  value={prForm.uom}
                  onChange={(e) => setPrForm({ ...prForm, uom: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Material Name</label>
                <input
                  value={prForm.materialName}
                  onChange={(e) => setPrForm({ ...prForm, materialName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Quantity</label>
                <input
                  type="number"
                  value={prForm.qty}
                  onChange={(e) => setPrForm({ ...prForm, qty: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Est. Unit Cost (₹)</label>
                <input
                  type="number"
                  value={prForm.estimatedUnitCost}
                  onChange={(e) => setPrForm({ ...prForm, estimatedUnitCost: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Required Date</label>
                <input
                  type="date"
                  value={prForm.requiredDate}
                  onChange={(e) => setPrForm({ ...prForm, requiredDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPrModal(false)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  createPr(prForm);
                  setShowPrModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Submit PR
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create PO */}
      {showPoModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Create Purchase Order</h3>
              <button type="button" onClick={() => setShowPoModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Link Approved PR (optional)</label>
                <select
                  value={poForm.prNumber}
                  onChange={(e) => {
                    const selectedPr = purchaseRequisitions.find((p) => p.prNumber === e.target.value);
                    if (selectedPr) {
                      setPoForm((prev) => ({
                        ...prev,
                        prNumber: selectedPr.prNumber,
                        rfqNumber: '',
                        materialCode: selectedPr.materialCode,
                        materialName: selectedPr.materialName,
                        qty: selectedPr.qty,
                        uom: selectedPr.uom,
                        unitPrice: selectedPr.estimatedUnitCost,
                        expectedDate: selectedPr.requiredDate,
                      }));
                    } else {
                      setPoForm((prev) => ({ ...prev, prNumber: '', rfqNumber: '' }));
                    }
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="">Direct PO (no linked PR)</option>
                  {purchaseRequisitions
                    .filter((p) => p.status === 'APPROVED' || p.status === 'RFQ_ISSUED')
                    .map((p) => (
                      <option key={p.id} value={p.prNumber}>
                        {p.prNumber} — {p.materialName} ({p.qty} {p.uom})
                      </option>
                    ))}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Vendor</label>
                <select
                  value={poForm.vendorId}
                  onChange={(e) => setPoForm({ ...poForm, vendorId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.code} — {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Material Code</label>
                <input
                  value={poForm.materialCode}
                  onChange={(e) => setPoForm({ ...poForm, materialCode: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">UOM</label>
                <input
                  value={poForm.uom}
                  onChange={(e) => setPoForm({ ...poForm, uom: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Material Name</label>
                <input
                  value={poForm.materialName}
                  onChange={(e) => setPoForm({ ...poForm, materialName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Qty</label>
                <input
                  type="number"
                  value={poForm.qty}
                  onChange={(e) => setPoForm({ ...poForm, qty: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Unit Price (₹)</label>
                <input
                  type="number"
                  value={poForm.unitPrice}
                  onChange={(e) => setPoForm({ ...poForm, unitPrice: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">GST %</label>
                <input
                  type="number"
                  value={poForm.gstPct}
                  onChange={(e) => setPoForm({ ...poForm, gstPct: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 dark:text-slate-300 mb-1">Expected Delivery</label>
                <input
                  type="date"
                  value={poForm.expectedDate}
                  onChange={(e) => setPoForm({ ...poForm, expectedDate: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowPoModal(false)} className="px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const created = await createPo({
                    ...poForm,
                    prNumber: poForm.prNumber || undefined,
                    rfqNumber: poForm.rfqNumber || undefined,
                  });
                  setShowPoModal(false);
                  if (created) setPrintPo(created);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Create & Print PO
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Issue RFQ */}
      {rfqTargetPrId && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Issue RFQ from PR</h3>
              <button type="button" onClick={() => setRfqTargetPrId(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Vendor</label>
                <select
                  value={rfqForm.vendorId}
                  onChange={(e) => setRfqForm({ ...rfqForm, vendorId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {vendors.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Quoted Unit Price (₹)</label>
                <input
                  type="number"
                  value={rfqForm.quotedPrice}
                  onChange={(e) => setRfqForm({ ...rfqForm, quotedPrice: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Lead Time (Days)</label>
                <input
                  type="number"
                  value={rfqForm.deliveryDays}
                  onChange={(e) => setRfqForm({ ...rfqForm, deliveryDays: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRfqTargetPrId(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  createRfqFromPr(rfqTargetPrId, rfqForm.vendorId, rfqForm.quotedPrice, rfqForm.deliveryDays);
                  setRfqTargetPrId(null);
                  setTab('rfq');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Send RFQ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Vendor */}
      {showVendorModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Onboard Approved Vendor</h3>
              <button type="button" onClick={() => setShowVendorModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Vendor Code</label>
                <input
                  value={vendorForm.code}
                  onChange={(e) => setVendorForm({ ...vendorForm, code: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Category</label>
                <select
                  value={vendorForm.category}
                  onChange={(e) => setVendorForm({ ...vendorForm, category: e.target.value as Vendor['category'] })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option>API / Raw Material</option>
                  <option>Packaging Material</option>
                  <option>Engineering</option>
                  <option>Services</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Legal Name</label>
                <input
                  value={vendorForm.name}
                  onChange={(e) => setVendorForm({ ...vendorForm, name: e.target.value })}
                  placeholder="e.g., Deccan Fine Chemicals Pvt Ltd"
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">GSTIN</label>
                <input
                  value={vendorForm.gstin}
                  onChange={(e) => setVendorForm({ ...vendorForm, gstin: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email</label>
                <input
                  value={vendorForm.email}
                  onChange={(e) => setVendorForm({ ...vendorForm, email: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowVendorModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!vendorForm.name.trim()) return;
                  createVendor(vendorForm);
                  setShowVendorModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Vendor
              </button>
            </div>
          </div>
        </div>
      )}

      {printPo && (
        <PrintablePoModal
          po={printPo}
          org={activeOrganisation}
          vendor={vendors.find((v) => v.id === printPo.vendorId || v.name === printPo.vendorName)}
          onClose={() => setPrintPo(null)}
        />
      )}
    </div>
  );
};
