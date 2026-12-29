import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CheckCircle2,
  Download,
  FileText,
  Landmark,
  Layers,
  Plus,
  Receipt,
  Scale,
  Vault,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { downloadGstInvoicePdf, exportTableToExcel } from '../../utils/erpPdfExcel';
import { DEPARTMENTS } from '../../data/erpConstants';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { EwayBillPrintView } from './EwayBillPrintView';
import type { ArInvoice, BankAccountRecord, FixedAsset, InternalOrder, TaxComplianceEntry } from '../../types/erp';

type FiCoTab = 'gl' | 'ap' | 'ar' | 'statements' | 'aa' | 'tax' | 'eway' | 'tr' | 'co';

export const SapFiCoView: React.FC<{ initialTab?: 'fi' | 'co' | 'eway' }> = ({ initialTab = 'fi' }) => {
  const {
    activeOrganisation,
    isGuestMode,
    can,
    glEntries,
    apInvoices,
    arInvoices,
    costCenters,
    profitCenters,
    internalOrders,
    fixedAssets,
    taxEntries,
    bankAccounts,
    treasuryTransfers,
    stockBatches,
    createGlEntry,
    createCostCenter,
    createProfitCenter,
    createInternalOrder,
    createFixedAsset,
    runDepreciation,
    createTaxEntry,
    generateEwayEinvoice,
    createBankAccount,
    reconcileBankAccount,
    executeTreasuryTransfer,
    markApPaid,
    markArCollected,
  } = useErp();

  const [tab, setTab] = useState<FiCoTab>(
    initialTab === 'co' ? 'co' : initialTab === 'eway' ? 'eway' : 'gl'
  );
  const [showGlModal, setShowGlModal] = useState(false);
  const [showCcModal, setShowCcModal] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [showTaxModal, setShowTaxModal] = useState(false);
  const [showBankModal, setShowBankModal] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [showPcModal, setShowPcModal] = useState(false);
  const [showIoModal, setShowIoModal] = useState(false);
  const [invoicePreview, setInvoicePreview] = useState<ArInvoice | null>(null);

  useEffect(() => {
    setTab(initialTab === 'co' ? 'co' : initialTab === 'eway' ? 'eway' : 'gl');
  }, [initialTab]);

  const [glForm, setGlForm] = useState({
    postingDate: new Date().toISOString().slice(0, 10),
    accountCode: '540100',
    accountName: 'Plant Utilities & Operations',
    costCenterCode: costCenters[0]?.code ?? 'CC-PP-01',
    debit: 45000,
    credit: 0,
    narration: 'Monthly utility power & steam allocation',
    sourceModule: 'FI' as const,
  });

  const [ccForm, setCcForm] = useState({
    code: `CC-OP-${Math.floor(10 + Math.random() * 89)}`,
    name: '',
    department: DEPARTMENTS[0],
    annualBudget: 2500000,
    actualSpend: 0,
    ownerName: '',
  });

  const [assetForm, setAssetForm] = useState({
    assetCode: `AST-${Math.floor(200 + Math.random() * 790)}`,
    name: '',
    assetClass: 'Plant & Machinery' as FixedAsset['assetClass'],
    location: 'Main Production Block',
    purchaseDate: new Date().toISOString().slice(0, 10),
    acquisitionCost: 1250000,
    depreciationRatePct: 15,
    usefulLifeYears: 10,
  });

  const [taxForm, setTaxForm] = useState({
    taxType: 'GST_OUTPUT' as TaxComplianceEntry['taxType'],
    linkedDocNo: 'INV-2026-880',
    partyName: '',
    partyTaxId: '27AAACC4120B1Z5',
    taxableAmount: 250000,
    taxRatePct: 18,
    filingPeriod: 'Dec 2026',
  });

  const [bankForm, setBankForm] = useState({
    accountCode: `BNK-${Math.floor(100 + Math.random() * 890)}`,
    bankName: '',
    accountNumberMasked: 'XXXXXX9042',
    ifscCode: 'HDFC0000240',
    accountType: 'CURRENT' as BankAccountRecord['accountType'],
    bookBalance: 1500000,
    bankStatementBalance: 1500000,
  });

  const [transferForm, setTransferForm] = useState({
    fromAccountCode: bankAccounts[0]?.accountCode ?? '',
    toAccountCode: bankAccounts[1]?.accountCode ?? bankAccounts[0]?.accountCode ?? '',
    amount: 250000,
    purpose: 'Working capital liquidity sweep',
  });

  const [pcForm, setPcForm] = useState({
    code: `PC-${Math.floor(20 + Math.random() * 79)}`,
    name: '',
    segment: 'Domestic Operations',
    targetRevenue: 15000000,
    actualRevenue: 11200000,
    targetMarginPct: 22,
    actualMarginPct: 20.5,
    ownerName: '',
  });

  const [ioForm, setIoForm] = useState({
    orderCode: `IO-${new Date().getFullYear()}-${Math.floor(100 + Math.random() * 890)}`,
    title: '',
    orderType: 'CapEx Audit' as InternalOrder['orderType'],
    costCenterCode: costCenters[0]?.code ?? 'CC-PP-01',
    budgetAmount: 500000,
    actualCost: 0,
  });

  const canFiAdd = can('fi', 'add');
  const canFiApprove = can('fi', 'approve');
  const canCoAdd = can('co', 'add');

  const totalReceivables = arInvoices.filter((a) => a.status === 'UNPAID').reduce((s, a) => s + a.totalReceivable, 0);
  const totalPayables = apInvoices.filter((a) => a.status !== 'PAID').reduce((s, a) => s + a.totalPayable, 0);
  const totalBudget = costCenters.reduce((s, c) => s + c.annualBudget, 0);
  const totalSpend = costCenters.reduce((s, c) => s + c.actualSpend, 0);

  return (
    <div className="space-y-6">
      <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <Landmark className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Finance & Accounting & Cost Management — Finance, GST Invoicing & Controlling
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Auto-linked General Ledger, Accounts Payable (GRN), Accounts Receivable (SD Dispatch GST Invoices), and Cost Center Budgets
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <DocumentAttachmentsButton module="fi" recordRef="FI-CO-LEDGER" />
          {!isGuestMode && (
            <button
              type="button"
              onClick={() => {
                const orgId = activeOrganisation?.organisation_id || 'ORG';
                exportTableToExcel(
                  'GL Journal',
                  ['Entry No', 'Date', 'Account', 'Cost Center', 'Debit', 'Credit', 'Source', 'Narration'],
                  glEntries.map((g) => [g.entryNumber, g.postingDate, `${g.accountCode} ${g.accountName}`, g.costCenterCode, g.debit, g.credit, g.sourceModule, g.narration]),
                  `SAP_FI_GL_${orgId}.xlsx`
                );
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export GL Excel
            </button>
          )}
          {canFiAdd && (tab === 'gl' || tab === 'ap' || tab === 'ar' || tab === 'statements') && (
            <button
              type="button"
              onClick={() => setShowGlModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Post Journal Entry
            </button>
          )}
          {canFiAdd && tab === 'aa' && (
            <button
              type="button"
              onClick={() => setShowAssetModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Fixed Asset
            </button>
          )}
          {canFiAdd && tab === 'tax' && (
            <button
              type="button"
              onClick={() => setShowTaxModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Tax Entry
            </button>
          )}
          {canFiAdd && tab === 'tr' && (
            <button
              type="button"
              onClick={() => setShowBankModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Bank Account
            </button>
          )}
          {canCoAdd && tab === 'co' && (
            <button
              type="button"
              onClick={() => setShowCcModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Cost Center
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Open Receivables (AR)</div>
          <div className="text-xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 tabular-data">
            ₹{totalReceivables.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{arInvoices.length} total tax invoices</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Open Payables (AP)</div>
          <div className="text-xl font-bold text-amber-600 dark:text-amber-400 mt-1 tabular-data">
            ₹{totalPayables.toLocaleString('en-IN')}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">{apInvoices.length} vendor bills logged</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">GL Postings</div>
          <div className="text-xl font-bold text-slate-900 dark:text-white mt-1 tabular-data">{glEntries.length}</div>
          <div className="text-[11px] text-slate-500 mt-1">Auto-synced from WM, SD, PS & Payroll</div>
        </div>
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">Cost Center Utilization</div>
          <div className="text-xl font-bold text-sky-600 dark:text-sky-400 mt-1 tabular-data">
            {totalBudget ? Math.round((totalSpend / totalBudget) * 100) : 0}%
          </div>
          <div className="text-[11px] text-slate-500 mt-1">₹{totalSpend.toLocaleString('en-IN')} / ₹{totalBudget.toLocaleString('en-IN')}</div>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'gl' as const, label: `General Ledger (${glEntries.length})`, icon: BookOpen },
          { id: 'ap' as const, label: `Accounts Payable (${apInvoices.length})`, icon: Landmark },
          { id: 'ar' as const, label: `AR & GST Invoices (${arInvoices.length})`, icon: Receipt },
          { id: 'statements' as const, label: 'Financial Statements (P&L & BS)', icon: BarChart3 },
          { id: 'aa' as const, label: `Asset Accounting (${fixedAssets.length})`, icon: Layers },
          { id: 'tax' as const, label: `Tax & GST (${taxEntries.length})`, icon: Scale },
          { id: 'eway' as const, label: 'E-Way Bill A4 Print', icon: FileText },
          { id: 'tr' as const, label: `Treasury & Bank (${bankAccounts.length})`, icon: Vault },
          { id: 'co' as const, label: `Controlling (${costCenters.length + profitCenters.length})`, icon: Building2 },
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

      {/* E-Way Bill Management (Integrated A4 Printing & GST Validation) */}
      {tab === 'eway' && <EwayBillPrintView />}

      {/* GL */}
      {tab === 'gl' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Entry No.</th>
                <th className="py-2.5 px-3">Date</th>
                <th className="py-2.5 px-3">Account</th>
                <th className="py-2.5 px-3">Cost Center</th>
                <th className="py-2.5 px-3 text-right">Debit</th>
                <th className="py-2.5 px-3 text-right">Credit</th>
                <th className="py-2.5 px-3">Source & Narration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {glEntries.map((g) => (
                <tr key={g.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{g.entryNumber}</td>
                  <td className="py-2.5 px-3 tabular-data text-slate-500">{g.postingDate}</td>
                  <td className="py-2.5 px-3">
                    <span className="font-mono text-slate-500">{g.accountCode}</span> · {g.accountName}
                  </td>
                  <td className="py-2.5 px-3 font-mono">{g.costCenterCode}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                    {g.debit > 0 ? `₹${g.debit.toLocaleString('en-IN')}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold text-emerald-600 dark:text-emerald-400">
                    {g.credit > 0 ? `₹${g.credit.toLocaleString('en-IN')}` : '—'}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                    <span className="font-semibold text-[#0A6ED1] dark:text-sky-400">{g.sourceModule}</span> · {g.narration}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* AP */}
      {tab === 'ap' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Bill No.</th>
                <th className="py-2.5 px-3">PO / GRN Ref</th>
                <th className="py-2.5 px-3">Vendor</th>
                <th className="py-2.5 px-3 text-right">Total Payable</th>
                <th className="py-2.5 px-3">Due Date</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Settlement</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {apInvoices.map((ap) => (
                <tr key={ap.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{ap.billNumber}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">
                    {ap.poNumber} {ap.grnNumber ? `· ${ap.grnNumber}` : ''}
                  </td>
                  <td className="py-2.5 px-3">{ap.vendorName}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{ap.totalPayable.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-3 tabular-data">{ap.dueDate}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${ap.status === 'PAID' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {ap.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canFiApprove && ap.status !== 'PAID' && (
                      <button
                        type="button"
                        onClick={() => markApPaid(ap.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        Release Payment
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* AR & GST Tax Invoices */}
      {tab === 'ar' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Invoice No.</th>
                <th className="py-2.5 px-3">SO / Challan</th>
                <th className="py-2.5 px-3">Customer & GSTIN</th>
                <th className="py-2.5 px-3 text-right">Taxable + GST</th>
                <th className="py-2.5 px-3 text-right">Total</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {arInvoices.map((ar) => (
                <tr key={ar.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{ar.invoiceNumber}</td>
                  <td className="py-2.5 px-3 font-mono text-slate-500">{ar.soNumber} · {ar.challanNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{ar.customerName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{ar.customerGstin}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data text-slate-500">
                    ₹{ar.taxableAmount.toLocaleString('en-IN')} + ₹{ar.gstAmount.toLocaleString('en-IN')}
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-bold">₹{ar.totalReceivable.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${ar.status === 'COLLECTED' ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {ar.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-right space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setInvoicePreview(ar)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3 h-3" />
                      View GST
                    </button>
                    {!isGuestMode && (
                      <button
                        type="button"
                        onClick={() => downloadGstInvoicePdf(ar, activeOrganisation)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0"
                      >
                        <Download className="w-3 h-3" />
                        PDF
                      </button>
                    )}
                    {canFiApprove && ar.status === 'UNPAID' && (
                      <button
                        type="button"
                        onClick={() => markArCollected(ar.id)}
                        className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                      >
                        Collect
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Financial Statements (P&L & Balance Sheet) */}
      {tab === 'statements' && (() => {
        const salesRevenue = arInvoices.reduce((s, a) => s + a.taxableAmount, 0);
        const purchasesCogs = apInvoices.reduce((s, a) => s + a.amount, 0);
        const payrollAndOpex = glEntries
          .filter((g) => g.debit > 0 && (g.sourceModule === 'PAYROLL' || g.accountCode.startsWith('5') || g.accountCode.startsWith('6')))
          .reduce((s, g) => s + g.debit, 0);
        const netProfit = salesRevenue - purchasesCogs - payrollAndOpex;

        const cashBank = bankAccounts.reduce((s, b) => s + b.bookBalance, 0);
        const inventoryVal = stockBatches.reduce((s, b) => s + b.qty * b.unitCost, 0);
        const fixedAssetsNbv = fixedAssets.reduce((s, f) => s + f.netBookValue, 0);
        const totalAssets = cashBank + totalReceivables + inventoryVal + fixedAssetsNbv;

        const statutoryTaxNet = taxEntries.reduce((s, t) => s + (t.taxType === 'GST_INPUT' ? -t.taxAmount : t.taxAmount), 0);
        const totalLiabilitiesAndEquity = totalPayables + Math.max(0, statutoryTaxNet) + Math.max(0, totalAssets - totalPayables - Math.max(0, statutoryTaxNet));

        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div>
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Live Trial Statements — Profit &amp; Loss and Balance Sheet
                </h3>
                <p className="text-[11px] text-slate-500">
                  Auto-consolidated from AR Invoices, AP Vendor Bills, GL Payroll/OpEx Postings, WM Inventory Valuation, Fixed Assets &amp; Treasury
                </p>
              </div>
              {!isGuestMode && (
                <button
                  type="button"
                  onClick={() => {
                    const orgId = activeOrganisation?.organisation_id || 'ORG';
                    exportTableToExcel(
                      'Financial Statements',
                      ['Statement', 'Line Item', 'Amount (INR)'],
                      [
                        ['P&L', 'Gross Sales Revenue (Excl. GST)', salesRevenue],
                        ['P&L', 'Less: Procurement & Vendor COGS', -purchasesCogs],
                        ['P&L', 'Less: Payroll, Depreciation & OpEx', -payrollAndOpex],
                        ['P&L', 'Net Operating Profit / (Loss)', netProfit],
                        ['Balance Sheet', 'Cash & Bank Balances (TR)', cashBank],
                        ['Balance Sheet', 'Trade Receivables (AR)', totalReceivables],
                        ['Balance Sheet', 'Inventory Valuation (WM/IM)', inventoryVal],
                        ['Balance Sheet', 'Property, Plant & Equipment (AA NBV)', fixedAssetsNbv],
                        ['Balance Sheet', 'Total Assets', totalAssets],
                        ['Balance Sheet', 'Trade Payables (AP)', totalPayables],
                        ['Balance Sheet', 'Net Statutory Tax Payable', Math.max(0, statutoryTaxNet)],
                      ],
                      `Financial_Statements_${orgId}.xlsx`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export Statements Excel
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 text-xs">
                <div className="text-xs font-bold uppercase tracking-wider text-[#0A6ED1] dark:text-sky-400 border-b border-slate-200 dark:border-slate-800 pb-2">
                  Profit &amp; Loss Statement (Income Summary)
                </div>
                <div className="space-y-2 tabular-data">
                  <div className="flex justify-between"><span>Sales Revenue (AR Taxable Value)</span><span className="font-semibold">₹{salesRevenue.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between text-rose-600 dark:text-rose-400"><span>Less: Vendor Purchases / COGS (AP)</span><span>-₹{purchasesCogs.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between text-rose-600 dark:text-rose-400"><span>Less: Payroll, Depreciation &amp; OpEx (GL)</span><span>-₹{payrollAndOpex.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm font-bold">
                    <span>Net Operating Profit</span>
                    <span className={netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}>
                      ₹{netProfit.toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3 text-xs">
                <div className="text-xs font-bold uppercase tracking-wider text-[#0A6ED1] dark:text-sky-400 border-b border-slate-200 dark:border-slate-800 pb-2">
                  Balance Sheet Position
                </div>
                <div className="space-y-2 tabular-data">
                  <div className="flex justify-between"><span>Cash &amp; Bank Liquidity (TR)</span><span className="font-semibold">₹{cashBank.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between"><span>Open Accounts Receivable (AR)</span><span className="font-semibold">₹{totalReceivables.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between"><span>Warehouse Stock Valuation (WM)</span><span className="font-semibold">₹{inventoryVal.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between"><span>Fixed Assets Net Book Value (AA)</span><span className="font-semibold">₹{fixedAssetsNbv.toLocaleString('en-IN')}</span></div>
                  <div className="flex justify-between pt-2 border-t border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-white">
                    <span>Total Assets</span>
                    <span>₹{totalAssets.toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between text-slate-600 dark:text-slate-300 pt-1">
                    <span>Liabilities (Open AP + Statutory Tax)</span>
                    <span>₹{(totalPayables + Math.max(0, statutoryTaxNet)).toLocaleString('en-IN')}</span>
                  </div>
                  <div className="flex justify-between font-bold text-emerald-600 dark:text-emerald-400">
                    <span>Shareholders&apos; Equity &amp; Retained Earnings</span>
                    <span>₹{(totalLiabilitiesAndEquity - totalPayables - Math.max(0, statutoryTaxNet)).toLocaleString('en-IN')}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Asset Accounting (AA) */}
      {tab === 'aa' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Fixed Assets Register &amp; Depreciation (Finance & Accounting (Fixed Assets))</h3>
              <p className="text-[11px] text-slate-500">
                Total Gross Cost: ₹{fixedAssets.reduce((s, a) => s + a.acquisitionCost, 0).toLocaleString('en-IN')} · Net Book Value: ₹{fixedAssets.reduce((s, a) => s + a.netBookValue, 0).toLocaleString('en-IN')}
              </p>
            </div>
            {canFiApprove && (
              <button
                type="button"
                onClick={() => runDepreciation()}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded whitespace-nowrap shrink-0"
              >
                Run Monthly Depreciation (AFAB)
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Asset Code</th>
                  <th className="py-2.5 px-3">Asset Name &amp; Class</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-3 text-right">Acquisition Cost</th>
                  <th className="py-2.5 px-3 text-right">Dep. %</th>
                  <th className="py-2.5 px-3 text-right">Accum. Dep.</th>
                  <th className="py-2.5 px-3 text-right">Net Book Value</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {fixedAssets.length === 0 ? (
                  <tr><td colSpan={8} className="py-8 text-center text-slate-500">No fixed assets capitalized yet.</td></tr>
                ) : (
                  fixedAssets.map((fa) => (
                    <tr key={fa.id}>
                      <td className="py-2.5 px-3 font-mono font-semibold">{fa.assetCode}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-white">{fa.name}</div>
                        <div className="text-[11px] text-slate-500">{fa.assetClass} · Cap: {fa.purchaseDate}</div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{fa.location}</td>
                      <td className="py-2.5 px-3 text-right tabular-data">₹{fa.acquisitionCost.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right tabular-data">{fa.depreciationRatePct}%</td>
                      <td className="py-2.5 px-3 text-right tabular-data text-amber-600 dark:text-amber-400">₹{fa.accumulatedDepreciation.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right tabular-data font-bold">₹{fa.netBookValue.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3">
                        <span className={`font-semibold ${fa.status === 'ACTIVE' ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>{fa.status}</span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Taxation, GST, TDS, TCS, VAT & E-Way / E-Invoice */}
      {tab === 'tax' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Tax Ref</th>
                <th className="py-2.5 px-3">Type &amp; Period</th>
                <th className="py-2.5 px-3">Party &amp; Tax ID</th>
                <th className="py-2.5 px-3 text-right">Taxable Value</th>
                <th className="py-2.5 px-3 text-right">Tax Amount</th>
                <th className="py-2.5 px-3">E-Way Bill / IRN</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {taxEntries.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-500">No statutory tax filings logged yet.</td></tr>
              ) : (
                taxEntries.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold">{t.taxRefNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-[#0A6ED1] dark:text-sky-400">{t.taxType.replace(/_/g, ' ')}</div>
                      <div className="text-[11px] text-slate-500">{t.linkedDocNo} · {t.filingPeriod}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium">{t.partyName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{t.partyTaxId}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data">₹{t.taxableAmount.toLocaleString('en-IN')} ({t.taxRatePct}%)</td>
                    <td className="py-2.5 px-3 text-right tabular-data font-bold">₹{t.taxAmount.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3 font-mono text-[11px]">
                      {t.ewayBillNo ? (
                        <div>
                          <div className="font-semibold text-emerald-600 dark:text-emerald-400">{t.ewayBillNo}</div>
                          <div className="text-slate-500 truncate max-w-[140px]">{t.irnNumber}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not generated</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-semibold">{t.status.replace(/_/g, ' ')}</td>
                    <td className="py-2.5 px-3 text-right">
                      {can('fi', 'edit') && !t.ewayBillNo && (
                        <button
                          type="button"
                          onClick={() => generateEwayEinvoice(t.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                        >
                          Generate E-Way / IRN
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Treasury & Cash Management (TR) */}
      {tab === 'tr' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Bank Reconciliation &amp; Corporate Liquidity (SAP TR)</h3>
              <p className="text-[11px] text-slate-500">
                Total Book Liquidity: ₹{bankAccounts.reduce((s, b) => s + b.bookBalance, 0).toLocaleString('en-IN')} across {bankAccounts.length} bank accounts
              </p>
            </div>
            {canFiApprove && bankAccounts.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  setTransferForm((f) => ({
                    ...f,
                    fromAccountCode: bankAccounts[0].accountCode,
                    toAccountCode: bankAccounts[1].accountCode,
                  }));
                  setShowTransferModal(true);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
              >
                Execute Inter-Bank Transfer
              </button>
            )}
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2.5 px-3">Account Code</th>
                  <th className="py-2.5 px-3">Bank &amp; IFSC</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3 text-right">Book Balance</th>
                  <th className="py-2.5 px-3 text-right">Statement Balance</th>
                  <th className="py-2.5 px-3">Last Reconciled</th>
                  <th className="py-2.5 px-3 text-right">Reconciliation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {bankAccounts.map((b) => {
                  const matched = b.bookBalance === b.bankStatementBalance;
                  return (
                    <tr key={b.id}>
                      <td className="py-2.5 px-3 font-mono font-semibold">{b.accountCode}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 dark:text-white">{b.bankName}</div>
                        <div className="text-[11px] font-mono text-slate-500">{b.accountNumberMasked} · {b.ifscCode}</div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{b.accountType}</td>
                      <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{b.bookBalance.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{b.bankStatementBalance.toLocaleString('en-IN')}</td>
                      <td className="py-2.5 px-3 tabular-data text-slate-500">{b.lastReconciledDate}</td>
                      <td className="py-2.5 px-3 text-right">
                        {matched ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Matched</span>
                        ) : can('fi', 'edit') ? (
                          <button
                            type="button"
                            onClick={() => reconcileBankAccount(b.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-amber-600 text-white rounded whitespace-nowrap shrink-0"
                          >
                            Reconcile Statement
                          </button>
                        ) : (
                          <span className="text-amber-600 font-semibold">Variance</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {treasuryTransfers.length > 0 && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
              <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200">
                Treasury Fund Transfers Log
              </div>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <th className="py-2 px-3">Transfer No.</th>
                    <th className="py-2 px-3">Route</th>
                    <th className="py-2 px-3 text-right">Amount</th>
                    <th className="py-2 px-3">Purpose</th>
                    <th className="py-2 px-3">FI Journal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {treasuryTransfers.map((trf) => (
                    <tr key={trf.id}>
                      <td className="py-2 px-3 font-mono font-semibold">{trf.transferNo}</td>
                      <td className="py-2 px-3 font-mono">{trf.fromAccountCode} → {trf.toAccountCode}</td>
                      <td className="py-2 px-3 text-right tabular-data font-semibold">₹{trf.amount.toLocaleString('en-IN')}</td>
                      <td className="py-2 px-3 text-slate-600 dark:text-slate-300">{trf.purpose}</td>
                      <td className="py-2 px-3 font-mono text-[#0A6ED1] dark:text-sky-400">{trf.fiJournalEntryNo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Controlling: Cost Centers, Profit Centers & Internal Orders */}
      {tab === 'co' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {costCenters.map((cc) => {
              const pct = cc.annualBudget ? Math.min(100, Math.round((cc.actualSpend / cc.annualBudget) * 100)) : 0;
              return (
                <div key={cc.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#0A6ED1] dark:text-sky-400">{cc.code}</div>
                      <div className="text-sm font-bold text-slate-900 dark:text-white">{cc.name}</div>
                      <div className="text-[11px] text-slate-500">{cc.department} · Owner: {cc.ownerName}</div>
                    </div>
                    <div className="text-right tabular-data">
                      <div className="text-sm font-bold">{pct}%</div>
                      <div className="text-[11px] text-slate-500">Utilized</div>
                    </div>
                  </div>
                  <div className="h-2 bg-slate-100 dark:bg-slate-800 rounded-sm overflow-hidden">
                    <div
                      className={`h-full ${pct > 85 ? 'bg-rose-600' : pct > 65 ? 'bg-amber-500' : 'bg-[#0A6ED1]'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-xs tabular-data text-slate-600 dark:text-slate-300">
                    <span>Actual Spend: <strong>₹{cc.actualSpend.toLocaleString('en-IN')}</strong></span>
                    <span>Budget: <strong>₹{cc.annualBudget.toLocaleString('en-IN')}</strong></span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Profit Centers */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Profit Centers ({profitCenters.length})
                </h3>
                <p className="text-[11px] text-slate-500">Revenue &amp; operating margin accountability by business segment</p>
              </div>
              {canCoAdd && (
                <button
                  type="button"
                  onClick={() => setShowPcModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3 h-3" /> New Profit Center
                </button>
              )}
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-3">Code &amp; Name</th>
                  <th className="py-2 px-3">Segment &amp; Owner</th>
                  <th className="py-2 px-3 text-right">Target Revenue</th>
                  <th className="py-2 px-3 text-right">Actual Revenue</th>
                  <th className="py-2 px-3 text-right">Actual Margin</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {profitCenters.map((pc) => (
                  <tr key={pc.id}>
                    <td className="py-2 px-3">
                      <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{pc.code}</span> · {pc.name}
                    </td>
                    <td className="py-2 px-3 text-slate-500">{pc.segment} · {pc.ownerName}</td>
                    <td className="py-2 px-3 text-right tabular-data">₹{pc.targetRevenue.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right tabular-data font-semibold">₹{pc.actualRevenue.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right tabular-data font-bold text-emerald-600 dark:text-emerald-400">{pc.actualMarginPct}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Internal Orders */}
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                  Internal Orders ({internalOrders.length})
                </h3>
                <p className="text-[11px] text-slate-500">Short-term project, audit &amp; event cost tracking linked to Cost Centers</p>
              </div>
              {canCoAdd && (
                <button
                  type="button"
                  onClick={() => setShowIoModal(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Plus className="w-3 h-3" /> New Internal Order
                </button>
              )}
            </div>
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-2 px-3">Order Code</th>
                  <th className="py-2 px-3">Title &amp; Type</th>
                  <th className="py-2 px-3">Cost Center</th>
                  <th className="py-2 px-3 text-right">Budget</th>
                  <th className="py-2 px-3 text-right">Actual Cost</th>
                  <th className="py-2 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {internalOrders.map((io) => (
                  <tr key={io.id}>
                    <td className="py-2 px-3 font-mono font-semibold">{io.orderCode}</td>
                    <td className="py-2 px-3">
                      <div className="font-medium">{io.title}</div>
                      <div className="text-[11px] text-slate-500">{io.orderType}</div>
                    </td>
                    <td className="py-2 px-3 font-mono">{io.costCenterCode}</td>
                    <td className="py-2 px-3 text-right tabular-data">₹{io.budgetAmount.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 text-right tabular-data font-semibold">₹{io.actualCost.toLocaleString('en-IN')}</td>
                    <td className="py-2 px-3 font-semibold text-emerald-600 dark:text-emerald-400">{io.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* GST Invoice Modal Preview */}
      {invoicePreview && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-lg p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <div className="text-xs font-mono text-[#0A6ED1]">TAX INVOICE (GST)</div>
                <h3 className="text-base font-bold">{invoicePreview.invoiceNumber}</h3>
              </div>
              <button type="button" onClick={() => setInvoicePreview(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-2 border border-slate-200 dark:border-slate-800 rounded p-4 bg-slate-50 dark:bg-slate-950">
              <div className="flex justify-between"><span className="text-slate-500">Supplier:</span><strong>{activeOrganisation?.name} ({activeOrganisation?.gstin})</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Billed To:</span><strong>{invoicePreview.customerName}</strong></div>
              <div className="flex justify-between"><span className="text-slate-500">Customer GSTIN:</span><span className="font-mono">{invoicePreview.customerGstin}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">SO / Challan:</span><span className="font-mono">{invoicePreview.soNumber} / {invoicePreview.challanNumber}</span></div>
              <hr className="border-slate-200 dark:border-slate-800 my-2" />
              <div className="flex justify-between"><span>Taxable Value</span><span className="tabular-data">₹{invoicePreview.taxableAmount.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between"><span>GST (12%)</span><span className="tabular-data">₹{invoicePreview.gstAmount.toLocaleString('en-IN')}</span></div>
              <div className="flex justify-between text-sm font-bold pt-2 border-t border-slate-200 dark:border-slate-800">
                <span>Grand Total</span>
                <span className="tabular-data">₹{invoicePreview.totalReceivable.toLocaleString('en-IN')}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setInvoicePreview(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Close</button>
              {!isGuestMode && (
                <button
                  type="button"
                  onClick={() => downloadGstInvoicePdf(invoicePreview, activeOrganisation)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PDF
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: GL Entry */}
      {showGlModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Post General Ledger Entry</h3>
              <button type="button" onClick={() => setShowGlModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Account Code</label>
                <input value={glForm.accountCode} onChange={(e) => setGlForm({ ...glForm, accountCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Cost Center</label>
                <select value={glForm.costCenterCode} onChange={(e) => setGlForm({ ...glForm, costCenterCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {costCenters.map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Account Name</label>
                <input value={glForm.accountName} onChange={(e) => setGlForm({ ...glForm, accountName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Debit (₹)</label>
                <input type="number" value={glForm.debit} onChange={(e) => setGlForm({ ...glForm, debit: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Credit (₹)</label>
                <input type="number" value={glForm.credit} onChange={(e) => setGlForm({ ...glForm, credit: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Narration</label>
                <input value={glForm.narration} onChange={(e) => setGlForm({ ...glForm, narration: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowGlModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { createGlEntry(glForm); setShowGlModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Post Journal</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cost Center */}
      {showCcModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Create Cost Center</h3>
              <button type="button" onClick={() => setShowCcModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Cost Center Code</label>
                <input value={ccForm.code} onChange={(e) => setCcForm({ ...ccForm, code: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Annual Budget (₹)</label>
                <input type="number" value={ccForm.annualBudget} onChange={(e) => setCcForm({ ...ccForm, annualBudget: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Cost Center Name</label>
                <input value={ccForm.name} onChange={(e) => setCcForm({ ...ccForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Department</label>
                <select value={ccForm.department} onChange={(e) => setCcForm({ ...ccForm, department: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {DEPARTMENTS.map((d) => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Budget Owner</label>
                <input value={ccForm.ownerName} onChange={(e) => setCcForm({ ...ccForm, ownerName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCcModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!ccForm.name.trim()) return;
                  createCostCenter(ccForm);
                  setShowCcModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Cost Center
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Fixed Asset */}
      {showAssetModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Capitalize Fixed Asset (Finance & Accounting (Fixed Assets))</h3>
              <button type="button" onClick={() => setShowAssetModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Asset Code</label><input value={assetForm.assetCode} onChange={(e) => setAssetForm({ ...assetForm, assetCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Asset Class</label>
                <select value={assetForm.assetClass} onChange={(e) => setAssetForm({ ...assetForm, assetClass: e.target.value as FixedAsset['assetClass'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="Plant & Machinery">Plant &amp; Machinery</option>
                  <option value="QC Analytical Lab">QC Analytical Lab</option>
                  <option value="IT Infrastructure">IT Infrastructure</option>
                  <option value="Building & HVAC">Building &amp; HVAC</option>
                  <option value="Vehicles">Vehicles</option>
                </select>
              </div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Asset Description</label><input value={assetForm.name} onChange={(e) => setAssetForm({ ...assetForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Cost (₹)</label><input type="number" value={assetForm.acquisitionCost} onChange={(e) => setAssetForm({ ...assetForm, acquisitionCost: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Dep. Rate (%/yr)</label><input type="number" value={assetForm.depreciationRatePct} onChange={(e) => setAssetForm({ ...assetForm, depreciationRatePct: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Location</label><input value={assetForm.location} onChange={(e) => setAssetForm({ ...assetForm, location: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Useful Life (Yrs)</label><input type="number" value={assetForm.usefulLifeYears} onChange={(e) => setAssetForm({ ...assetForm, usefulLifeYears: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAssetModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!assetForm.name.trim()) return; createFixedAsset(assetForm); setShowAssetModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Capitalize Asset</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Tax Entry */}
      {showTaxModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Log Statutory Tax Entry</h3>
              <button type="button" onClick={() => setShowTaxModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Tax Type</label>
                <select value={taxForm.taxType} onChange={(e) => setTaxForm({ ...taxForm, taxType: e.target.value as TaxComplianceEntry['taxType'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="GST_OUTPUT">GST OUTPUT</option>
                  <option value="GST_INPUT">GST INPUT</option>
                  <option value="TDS">TDS</option>
                  <option value="TCS">TCS</option>
                  <option value="VAT">VAT</option>
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Linked Doc Ref</label><input value={taxForm.linkedDocNo} onChange={(e) => setTaxForm({ ...taxForm, linkedDocNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Party Name</label><input value={taxForm.partyName} onChange={(e) => setTaxForm({ ...taxForm, partyName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Taxable Amount (₹)</label><input type="number" value={taxForm.taxableAmount} onChange={(e) => setTaxForm({ ...taxForm, taxableAmount: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Rate (%)</label><input type="number" value={taxForm.taxRatePct} onChange={(e) => setTaxForm({ ...taxForm, taxRatePct: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">GSTIN / PAN</label><input value={taxForm.partyTaxId} onChange={(e) => setTaxForm({ ...taxForm, partyTaxId: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Filing Period</label><input value={taxForm.filingPeriod} onChange={(e) => setTaxForm({ ...taxForm, filingPeriod: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTaxModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!taxForm.partyName.trim()) return; createTaxEntry(taxForm); setShowTaxModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Tax Entry</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Bank Account */}
      {showBankModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Register Bank Account (SAP TR)</h3>
              <button type="button" onClick={() => setShowBankModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Account Code</label><input value={bankForm.accountCode} onChange={(e) => setBankForm({ ...bankForm, accountCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Type</label>
                <select value={bankForm.accountType} onChange={(e) => setBankForm({ ...bankForm, accountType: e.target.value as BankAccountRecord['accountType'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="CURRENT">CURRENT</option>
                  <option value="OD_CC">OD_CC</option>
                  <option value="ESCROW">ESCROW</option>
                </select>
              </div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Bank &amp; Branch Name</label><input value={bankForm.bankName} onChange={(e) => setBankForm({ ...bankForm, bankName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Masked Account No.</label><input value={bankForm.accountNumberMasked} onChange={(e) => setBankForm({ ...bankForm, accountNumberMasked: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">IFSC Code</label><input value={bankForm.ifscCode} onChange={(e) => setBankForm({ ...bankForm, ifscCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Book Balance (₹)</label><input type="number" value={bankForm.bookBalance} onChange={(e) => setBankForm({ ...bankForm, bookBalance: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Statement Balance (₹)</label><input type="number" value={bankForm.bankStatementBalance} onChange={(e) => setBankForm({ ...bankForm, bankStatementBalance: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowBankModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!bankForm.bankName.trim()) return; createBankAccount(bankForm); setShowBankModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Account</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Treasury Transfer */}
      {showTransferModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Execute Inter-Bank Fund Transfer</h3>
              <button type="button" onClick={() => setShowTransferModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">From Account</label>
                <select value={transferForm.fromAccountCode} onChange={(e) => setTransferForm({ ...transferForm, fromAccountCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {bankAccounts.map((b) => <option key={b.id} value={b.accountCode}>{b.accountCode} — {b.bankName}</option>)}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">To Account</label>
                <select value={transferForm.toAccountCode} onChange={(e) => setTransferForm({ ...transferForm, toAccountCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {bankAccounts.map((b) => <option key={b.id} value={b.accountCode}>{b.accountCode} — {b.bankName}</option>)}
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Amount (₹)</label><input type="number" min={1} value={transferForm.amount} onChange={(e) => setTransferForm({ ...transferForm, amount: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Purpose</label><input value={transferForm.purpose} onChange={(e) => setTransferForm({ ...transferForm, purpose: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTransferModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { executeTreasuryTransfer(transferForm); setShowTransferModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Transfer &amp; Post GL</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Profit Center */}
      {showPcModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Create Profit Center</h3>
              <button type="button" onClick={() => setShowPcModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Code</label><input value={pcForm.code} onChange={(e) => setPcForm({ ...pcForm, code: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Segment</label><input value={pcForm.segment} onChange={(e) => setPcForm({ ...pcForm, segment: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Profit Center Name</label><input value={pcForm.name} onChange={(e) => setPcForm({ ...pcForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Target Revenue (₹)</label><input type="number" value={pcForm.targetRevenue} onChange={(e) => setPcForm({ ...pcForm, targetRevenue: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Owner</label><input value={pcForm.ownerName} onChange={(e) => setPcForm({ ...pcForm, ownerName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowPcModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!pcForm.name.trim()) return; createProfitCenter(pcForm); setShowPcModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Save Profit Center</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Internal Order */}
      {showIoModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Release Internal Order (CO)</h3>
              <button type="button" onClick={() => setShowIoModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Order Code</label><input value={ioForm.orderCode} onChange={(e) => setIoForm({ ...ioForm, orderCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Order Type</label>
                <select value={ioForm.orderType} onChange={(e) => setIoForm({ ...ioForm, orderType: e.target.value as InternalOrder['orderType'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="R&D Initiative">R&amp;D Initiative</option>
                  <option value="Marketing Event">Marketing Event</option>
                  <option value="CapEx Audit">CapEx Audit</option>
                  <option value="Maintenance Job">Maintenance Job</option>
                </select>
              </div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Order Title</label><input value={ioForm.title} onChange={(e) => setIoForm({ ...ioForm, title: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Cost Center</label>
                <select value={ioForm.costCenterCode} onChange={(e) => setIoForm({ ...ioForm, costCenterCode: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  {costCenters.map((c) => <option key={c.id} value={c.code}>{c.code}</option>)}
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Budget (₹)</label><input type="number" value={ioForm.budgetAmount} onChange={(e) => setIoForm({ ...ioForm, budgetAmount: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowIoModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button type="button" onClick={() => { if (!ioForm.title.trim()) return; createInternalOrder(ioForm); setShowIoModal(false); }} className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded">Release Order</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
