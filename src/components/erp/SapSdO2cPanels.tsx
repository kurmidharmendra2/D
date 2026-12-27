import React, { useMemo, useState } from 'react';
import { parseApiResponse } from '../../utils/safeFetchJson';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  CreditCard,
  Globe,
  Package,
  Plus,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  Undo2,
  Users,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { SdConditionType, SdReturnOrderRecord } from '../../types/erp';

// ----------------------------------------------------------------------------
// 1. EXECUTIVE COCKPIT, REVENUE ASSURANCE & AI PREDICTIVE SALES ENGINE
// ----------------------------------------------------------------------------
export const SdCockpitAiPanel: React.FC = () => {
  const {
    activeOrgId,
    authToken,
    salesOrders,
    arInvoices,
    sdDeliveries,
    sdReturnOrders,
    customers,
  } = useErp();

  const [question, setQuestion] = useState('Which customers have overdue payments?');
  const [aiAnswer, setAiAnswer] = useState<string>('');
  const [asking, setAsking] = useState(false);

  const metrics = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const monthPrefix = today.slice(0, 7);
    const salesToday = salesOrders.filter((o) => o.orderDate === today).reduce((s, o) => s + o.totalAmount, 0);
    const salesMonth = salesOrders.filter((o) => o.orderDate.startsWith(monthPrefix)).reduce((s, o) => s + o.totalAmount, 0);
    const totalOrderVal = salesOrders.reduce((s, o) => s + o.totalAmount, 0);
    const pendingSo = salesOrders.filter((o) => o.status !== 'DISPATCHED').length;
    const pendingPgi = sdDeliveries.filter((d) => d.pgiStatus === 'PENDING').length;
    const unbilled = sdDeliveries.filter((d) => d.pgiStatus === 'POSTED' && d.billingStatus !== 'BILLED');
    const overdue = arInvoices.filter((a) => a.status !== 'COLLECTED' && a.dueDate < today);
    const outstandingAr = arInvoices.filter((a) => a.status !== 'COLLECTED').reduce((s, a) => s + a.totalReceivable, 0);
    const overdueAr = overdue.reduce((s, a) => s + a.totalReceivable, 0);
    const billed = arInvoices.reduce((s, a) => s + a.taxableAmount, 0);
    const retVal = sdReturnOrders.reduce((s, r) => s + r.creditNoteAmount, 0);
    const grossMarginPct = billed > 0 ? Number((((billed * 0.28 - retVal) / billed) * 100).toFixed(1)) : 0;
    const highDisc = salesOrders.filter((o) => (o.discountPct ?? 0) > 15).length;
    const creditHeld = salesOrders.filter((o) => o.creditBlocked).length;
    const forecast = Number((Math.max(salesMonth, totalOrderVal * 0.35) * 1.08).toFixed(2));
    return {
      salesToday,
      salesMonth,
      pendingSo,
      pendingPgi,
      unbilledCount: unbilled.length,
      overdueCount: overdue.length,
      outstandingAr,
      overdueAr,
      grossMarginPct,
      highDisc,
      creditHeld,
      forecast,
      customersCount: customers.length,
    };
  }, [salesOrders, arInvoices, sdDeliveries, sdReturnOrders, customers]);

  const askAi = async () => {
    if (!question.trim() || !authToken) return;
    setAsking(true);
    try {
      const res = await fetch('/api/sd/ai-query', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ orgId: activeOrgId, question }),
      });
      const json = await parseApiResponse<{ answer?: string; error?: string }>(res);
      setAiAnswer(json.answer || json.error || 'No response.');
    } catch {
      setAiAnswer('Unable to reach Sales Intelligence endpoint right now.');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Live KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: 'Sales Today', val: `₹${metrics.salesToday.toLocaleString('en-IN')}`, tone: 'text-slate-900 dark:text-white' },
          { label: 'Sales This Month', val: `₹${metrics.salesMonth.toLocaleString('en-IN')}`, tone: 'text-[#0A6ED1] dark:text-sky-400' },
          { label: '30-Day Forecast (+8%)', val: `₹${metrics.forecast.toLocaleString('en-IN')}`, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Est. Gross Margin', val: `${metrics.grossMarginPct}%`, tone: 'text-emerald-600 dark:text-emerald-400' },
          { label: 'Pending Sales Orders', val: `${metrics.pendingSo}`, tone: 'text-amber-600' },
          { label: 'Pending PGI', val: `${metrics.pendingPgi}`, tone: 'text-amber-600' },
          { label: 'Outstanding AR', val: `₹${metrics.outstandingAr.toLocaleString('en-IN')}`, tone: 'text-slate-900 dark:text-white' },
          { label: 'Overdue AR', val: `₹${metrics.overdueAr.toLocaleString('en-IN')}`, tone: metrics.overdueAr > 0 ? 'text-rose-600' : 'text-emerald-600' },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-3">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{k.label}</div>
            <div className={`text-lg font-bold tabular-data mt-1 ${k.tone}`}>{k.val}</div>
          </div>
        ))}
      </div>

      {/* Revenue Assurance System */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white border-b border-slate-100 dark:border-slate-800 pb-2">
          <BarChart3 className="w-4 h-4 text-[#0A6ED1]" /> Revenue Assurance System (Live Leak Checks)
        </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-slate-500">Unbilled Deliveries</div>
            <div className={`text-base font-bold mt-0.5 ${metrics.unbilledCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {metrics.unbilledCount}
            </div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-slate-500">Overdue Invoices</div>
            <div className={`text-base font-bold mt-0.5 ${metrics.overdueCount > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {metrics.overdueCount}
            </div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-slate-500">High Discount (&gt;15%) Orders</div>
            <div className={`text-base font-bold mt-0.5 ${metrics.highDisc > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
              {metrics.highDisc}
            </div>
          </div>
          <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
            <div className="text-slate-500">Credit-Blocked Orders</div>
            <div className={`text-base font-bold mt-0.5 ${metrics.creditHeld > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
              {metrics.creditHeld}
            </div>
          </div>
        </div>
      </div>

      {/* Explainable AI Predictive Sales Engine */}
      <div className="bg-sky-50/70 dark:bg-sky-950/20 border border-sky-200 dark:border-sky-900 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0A6ED1] dark:text-sky-400">
          <Sparkles className="w-4 h-4" />
          AI Predictive Sales Engine (Advisory-Only · Explainable Live Query · Never Auto-Approves FI/QC)
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            'Which customers have overdue payments?',
            'Which orders are pending dispatch?',
            'Which customers are approaching their credit limit?',
            'What is the gross margin and forecast?',
            'Which batches are nearing expiry?',
          ].map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuestion(preset)}
              className="px-2 py-1 text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded hover:border-[#0A6ED1]"
            >
              {preset}
            </button>
          ))}
        </div>
        <div className="flex gap-2 text-xs">
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about sales, overdue AR, credit risk, margins, or expiring batches..."
            className="flex-1 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
          />
          <button
            type="button"
            disabled={asking}
            onClick={() => void askAi()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold rounded disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" /> {asking ? 'Analyzing...' : 'Ask'}
          </button>
        </div>
        {aiAnswer && (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded p-3 text-xs text-slate-800 dark:text-slate-200">
            {aiAnswer}
          </div>
        )}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 2. CUSTOMER 360° INTELLIGENCE & CREDIT CONTROL
// ----------------------------------------------------------------------------
export const SdCustomer360Panel: React.FC = () => {
  const {
    can,
    customers,
    salesOrders,
    arInvoices,
    sdCustomerPayments,
    sdReturnOrders,
    serviceTickets,
    updateCustomerStatusOrCredit,
    approveSdCreditRelease,
    recordSdCustomerPayment,
  } = useErp();

  const canApproveSd = can('sd', 'approve');
  const canApproveFi = can('fi', 'approve');
  const canEditFi = can('fi', 'edit');

  const [selCustId, setSelCustId] = useState(customers[0]?.id ?? '');
  const cust = customers.find((c) => c.id === selCustId) ?? customers[0];

  const cOrders = cust ? salesOrders.filter((o) => o.customerId === cust.id) : [];
  const cInvoices = cust ? arInvoices.filter((a) => a.customerName === cust.name) : [];
  const cPayments = cust ? sdCustomerPayments.filter((p) => p.customerName === cust.name) : [];
  const cReturns = cust ? sdReturnOrders.filter((r) => r.customerId === cust.id) : [];
  const cTickets = cust ? serviceTickets.filter((t) => t.customerName === cust.name) : [];

  const openSoVal = cOrders.filter((o) => o.status !== 'DISPATCHED').reduce((s, o) => s + o.totalAmount, 0);
  const unpaidAr = cInvoices.filter((a) => a.status !== 'COLLECTED').reduce((s, a) => s + a.totalReceivable, 0);
  const exposure = openSoVal + unpaidAr;
  const utilPct = cust && cust.creditLimit > 0 ? Number(((exposure / cust.creditLimit) * 100).toFixed(1)) : 0;

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#0A6ED1]" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Customer 360° Intelligence &amp; Credit Control</h3>
          </div>
          <select
            value={cust?.id ?? ''}
            onChange={(e) => setSelCustId(e.target.value)}
            className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
          >
            {customers.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.name} [{c.status}]</option>)}
          </select>
        </div>

        {cust && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 text-xs">
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
                <div className="text-slate-500">Credit Limit</div>
                <div className="font-bold text-sm mt-0.5">₹{cust.creditLimit.toLocaleString('en-IN')}</div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
                <div className="text-slate-500">Exposure ({utilPct}%)</div>
                <div className={`font-bold text-sm mt-0.5 ${utilPct > 85 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  ₹{exposure.toLocaleString('en-IN')}
                </div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
                <div className="text-slate-500">Orders / Invoices</div>
                <div className="font-bold text-sm mt-0.5">{cOrders.length} / {cInvoices.length}</div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5">
                <div className="text-slate-500">Returns / Complaints</div>
                <div className="font-bold text-sm mt-0.5">{cReturns.length} / {cTickets.length}</div>
              </div>
              <div className="border border-slate-200 dark:border-slate-800 rounded p-2.5 flex flex-col justify-between">
                <div className="text-slate-500">Account Status</div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <span className={`font-bold ${cust.status === 'ACTIVE' ? 'text-emerald-600' : 'text-rose-600'}`}>{cust.status}</span>
                  {canApproveSd && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateCustomerStatusOrCredit({
                          customerId: cust.id,
                          status: cust.status === 'ACTIVE' ? 'CREDIT_HOLD' : 'ACTIVE',
                          reason: cust.status === 'ACTIVE' ? 'Manual risk hold' : undefined,
                        })
                      }
                      className="px-2 py-0.5 text-[10px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      {cust.status === 'ACTIVE' ? 'Block' : 'Unblock'}
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Credit-Blocked Sales Orders */}
            {cOrders.some((o) => o.creditBlocked) && (
              <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded p-3 space-y-2 text-xs">
                <div className="font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" /> Credit-Blocked Sales Orders
                </div>
                {cOrders.filter((o) => o.creditBlocked).map((o) => (
                  <div key={o.id} className="flex items-center justify-between">
                    <span className="font-mono">{o.soNumber} — ₹{o.totalAmount.toLocaleString('en-IN')} ({o.creditBlockReason})</span>
                    {canApproveFi && (
                      <button
                        type="button"
                        onClick={() =>
                          void approveSdCreditRelease({
                            soId: o.id,
                            overrideReason: 'Executive credit override approved after collateral review',
                          })
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                      >
                        Approve Credit Release
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {/* Open Invoices & Quick Receipt */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Invoices &amp; Payment Receipts ({cPayments.length} recorded)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                      <th className="py-1.5 px-2">Invoice</th>
                      <th className="py-1.5 px-2">SO Ref</th>
                      <th className="py-1.5 px-2 text-right">Amount</th>
                      <th className="py-1.5 px-2">Due Date</th>
                      <th className="py-1.5 px-2">Status</th>
                      <th className="py-1.5 px-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {cInvoices.length === 0 ? (
                      <tr><td colSpan={6} className="py-3 text-center text-slate-400">No invoices for this customer yet.</td></tr>
                    ) : (
                      cInvoices.map((inv) => (
                        <tr key={inv.id}>
                          <td className="py-1.5 px-2 font-mono font-semibold">{inv.invoiceNumber}</td>
                          <td className="py-1.5 px-2 font-mono">{inv.soNumber}</td>
                          <td className="py-1.5 px-2 text-right tabular-data">₹{inv.totalReceivable.toLocaleString('en-IN')}</td>
                          <td className="py-1.5 px-2 font-mono">{inv.dueDate}</td>
                          <td className={`py-1.5 px-2 font-semibold ${inv.status === 'COLLECTED' ? 'text-emerald-600' : 'text-amber-600'}`}>{inv.status}</td>
                          <td className="py-1.5 px-2 text-right">
                            {canEditFi && inv.status !== 'COLLECTED' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  void recordSdCustomerPayment({
                                    invoiceNumber: inv.invoiceNumber,
                                    amount: inv.totalReceivable,
                                    paymentMode: 'NEFT',
                                    bankRef: `UTR-${Date.now().toString().slice(-6)}`,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
                              >
                                <CreditCard className="w-3 h-3" /> Record Full Payment
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">—</span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 3. PRICING CONDITIONS, ATP CHECKER, INQUIRIES & CONTRACTS
// ----------------------------------------------------------------------------
export const SdPricingAtpPanel: React.FC = () => {
  const {
    can,
    customers,
    stockBatches,
    sdEnterpriseAreas,
    sdPricingConditions,
    sdInquiries,
    sdContracts,
    upsertSdPricingCondition,
    createSdInquiry,
    convertInquiryToQuotation,
    createSdSalesContract,
  } = useErp();

  const canEdit = can('sd', 'edit');
  const canAdd = can('sd', 'add');
  const fgCodes = Array.from(new Set(stockBatches.filter((b) => b.materialType === 'FG').map((b) => b.materialCode)));

  const [condType, setCondType] = useState<SdConditionType>('K004');
  const [condVal, setCondVal] = useState(5);
  const [condMat, setCondMat] = useState(fgCodes[0] ?? 'FG-301');

  const [inqMat, setInqMat] = useState(fgCodes[0] ?? 'FG-301');
  const [inqQty, setInqQty] = useState(250);

  return (
    <div className="space-y-5">
      {/* Enterprise Structure */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white mb-2">
          Enterprise Structure (Sales Org / Channel / Division / Shipping Point)
        </h3>
        <div className="flex flex-wrap gap-2 text-xs font-mono">
          {sdEnterpriseAreas.map((a) => (
            <div key={a.id} className="px-3 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-slate-50 dark:bg-slate-950">
              <strong>{a.salesOrg}/{a.distributionChannel}/{a.division}</strong> · Plant {a.plantCode} · {a.shippingPoint} · {a.status}
            </div>
          ))}
        </div>
      </div>

      {/* Pricing Conditions */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
          Condition-Technique Pricing Records (PR00, K004, K005, KF00, INSU, PACK)
        </h3>
        {canEdit && (
          <div className="flex flex-wrap items-end gap-2 text-xs">
            <select value={condType} onChange={(e) => setCondType(e.target.value as SdConditionType)} className="px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono">
              {(['PR00', 'K004', 'K005', 'K007', 'KF00', 'INSU', 'PACK', 'ZSUR'] as SdConditionType[]).map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <input value={condMat} onChange={(e) => setCondMat(e.target.value)} placeholder="Material Code" className="w-28 px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
            <input type="number" value={condVal} onChange={(e) => setCondVal(Number(e.target.value))} className="w-20 px-2 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
            <button
              type="button"
              onClick={() =>
                void upsertSdPricingCondition({
                  conditionType: condType,
                  description: `${condType} Rule (${condMat || 'ALL'})`,
                  materialCode: condMat || undefined,
                  valueType: condType === 'PR00' ? 'FIXED_PRICE' : condType === 'KF00' ? 'FIXED_AMOUNT' : 'PERCENT_DISCOUNT',
                  value: condVal,
                })
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#0A6ED1] text-white font-semibold rounded"
            >
              <Plus className="w-3.5 h-3.5" /> Save Condition
            </button>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-1.5 px-2">Type</th>
                <th className="py-1.5 px-2">Description</th>
                <th className="py-1.5 px-2">Material</th>
                <th className="py-1.5 px-2 text-right">Value</th>
                <th className="py-1.5 px-2">Valid From</th>
                <th className="py-1.5 px-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sdPricingConditions.length === 0 ? (
                <tr><td colSpan={6} className="py-3 text-center text-slate-400">No custom condition records yet.</td></tr>
              ) : (
                sdPricingConditions.map((c) => (
                  <tr key={c.id}>
                    <td className="py-1.5 px-2 font-mono font-bold text-[#0A6ED1]">{c.conditionType}</td>
                    <td className="py-1.5 px-2">{c.description}</td>
                    <td className="py-1.5 px-2 font-mono">{c.materialCode || 'ALL'}</td>
                    <td className="py-1.5 px-2 text-right font-mono">{c.value} ({c.valueType})</td>
                    <td className="py-1.5 px-2 font-mono">{c.validFrom}</td>
                    <td className="py-1.5 px-2 font-semibold text-emerald-600">{c.status}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Inquiries & Sales Contracts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold">Customer Inquiries (Stage 1 O2C)</h3>
            {canAdd && customers[0] && (
              <div className="flex items-center gap-1.5 text-xs">
                <input value={inqMat} onChange={(e) => setInqMat(e.target.value)} className="w-24 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                <input type="number" value={inqQty} onChange={(e) => setInqQty(Number(e.target.value))} className="w-16 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                <button
                  type="button"
                  onClick={() =>
                    void createSdInquiry({
                      customerId: customers[0].id,
                      materialCode: inqMat,
                      materialName: inqMat,
                      requestedQty: inqQty,
                    })
                  }
                  className="px-2.5 py-1 bg-[#0A6ED1] text-white font-semibold rounded"
                >
                  + Inquiry
                </button>
              </div>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            {sdInquiries.length === 0 ? (
              <p className="text-slate-400">No inquiries yet.</p>
            ) : (
              sdInquiries.map((inq) => (
                <div key={inq.id} className="flex items-center justify-between border border-slate-100 dark:border-slate-800 rounded px-2.5 py-1.5">
                  <div>
                    <div className="font-mono font-semibold">{inq.inquiryNo} · {inq.materialCode} x {inq.requestedQty}</div>
                    <div className="text-[11px] text-slate-500">{inq.customerName} · {inq.status}</div>
                  </div>
                  {canAdd && inq.status !== 'CONVERTED' && (
                    <button
                      type="button"
                      onClick={() => void convertInquiryToQuotation({ inquiryId: inq.id, unitPrice: 145 })}
                      className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                    >
                      → Quote
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold">Sales Contracts &amp; Rebates</h3>
            {canAdd && customers[0] && (
              <button
                type="button"
                onClick={() =>
                  void createSdSalesContract({
                    customerId: customers[0].id,
                    materialCode: fgCodes[0] ?? 'FG-301',
                    materialName: fgCodes[0] ?? 'Finished Good',
                    targetQty: 2000,
                    contractRate: 138,
                    rebatePct: 2.5,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
              >
                + New Contract
              </button>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            {sdContracts.length === 0 ? (
              <p className="text-slate-400">No contracts yet.</p>
            ) : (
              sdContracts.map((c) => (
                <div key={c.id} className="flex items-center justify-between border border-slate-100 dark:border-slate-800 rounded px-2.5 py-1.5">
                  <div>
                    <div className="font-mono font-semibold">{c.contractNo} · {c.materialCode}</div>
                    <div className="text-[11px] text-slate-500">{c.customerName} · Valid till {c.validTo}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">₹{c.targetValue.toLocaleString('en-IN')}</div>
                    <div className="text-[10px] text-emerald-600">Rebate {c.rebatePct}%</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 4. OUTBOUND DELIVERY, WM PICK/PACK (FEFO), CONTROLLED PGI (601) & REVERSAL (602)
// ----------------------------------------------------------------------------
export const SdDeliveryPgiPanel: React.FC = () => {
  const {
    can,
    salesOrders,
    sdDeliveries,
    sdGstEinvoiceLogs,
    createSdDelivery,
    completeSdPickingAndPacking,
    postSdPgiAndBilling,
    reverseSdPgi,
  } = useErp();

  const canAddSd = can('sd', 'add');
  const canEditSd = can('sd', 'edit');
  const canApproveSd = can('sd', 'approve');
  const canEditWm = can('wm', 'edit');

  const openOrders = salesOrders.filter((o) => o.status !== 'DISPATCHED');

  return (
    <div className="space-y-5">
      <div className="bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800 rounded-md px-4 py-2.5 text-xs text-sky-900 dark:text-sky-200">
        <strong>E-Way Bill A4 Print Integration:</strong> E-Way Bill A4 printing is centralized inside{' '}
        <strong>Finance & Accounting → E-Way Bill A4 Print</strong> and stays linked with SD Delivery &amp; GST Invoice numbers. Government E-Invoice IRP status is honestly flagged as{' '}
        <span className="font-mono font-semibold">PENDING_EXTERNAL_API</span> until live IRP credentials are configured.
      </div>

      {/* Delivery Due List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-bold flex items-center gap-2">
          <Package className="w-4 h-4 text-[#0A6ED1]" /> Delivery Due List ({openOrders.length} open Sales Orders)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">SO No.</th>
                <th className="py-2 px-2">Customer</th>
                <th className="py-2 px-2">Product</th>
                <th className="py-2 px-2 text-right">Remaining Qty</th>
                <th className="py-2 px-2">Credit</th>
                <th className="py-2 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {openOrders.length === 0 ? (
                <tr><td colSpan={6} className="py-3 text-center text-slate-400">No open Sales Orders awaiting delivery.</td></tr>
              ) : (
                openOrders.map((so) => {
                  const rem = Math.max(0, so.qty - (so.deliveredQty ?? 0));
                  return (
                    <tr key={so.id}>
                      <td className="py-2 px-2 font-mono font-semibold">{so.soNumber}</td>
                      <td className="py-2 px-2">{so.customerName}</td>
                      <td className="py-2 px-2">{so.productName}</td>
                      <td className="py-2 px-2 text-right font-mono">{rem} {so.uom}</td>
                      <td className={`py-2 px-2 font-semibold ${so.creditBlocked ? 'text-rose-600' : 'text-emerald-600'}`}>
                        {so.creditBlocked ? 'CREDIT BLOCK' : 'OK'}
                      </td>
                      <td className="py-2 px-2 text-right">
                        {canAddSd && rem > 0 && (
                          <button
                            type="button"
                            onClick={() => void createSdDelivery({ soId: so.id, deliveryQty: rem })}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
                          >
                            Create Delivery
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Outbound Deliveries (Pick -> Pack -> PGI 601 -> Billing -> 602 Reversal) */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <h3 className="text-sm font-bold">Outbound Deliveries · WM FEFO Pick/Pack · Controlled PGI (601 / 602)</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Delivery</th>
                <th className="py-2 px-2">SO / Customer</th>
                <th className="py-2 px-2">Batch (FEFO)</th>
                <th className="py-2 px-2">Pick / Pack</th>
                <th className="py-2 px-2">PGI / MATDOC</th>
                <th className="py-2 px-2">Invoice / E-Inv</th>
                <th className="py-2 px-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sdDeliveries.length === 0 ? (
                <tr><td colSpan={7} className="py-3 text-center text-slate-400">Create a delivery above to run Pick, Pack &amp; PGI.</td></tr>
              ) : (
                sdDeliveries.map((d) => {
                  const einv = sdGstEinvoiceLogs.find((e) => e.invoiceNumber === d.invoiceNumber);
                  return (
                    <tr key={d.id}>
                      <td className="py-2 px-2 font-mono font-bold text-[#0A6ED1]">{d.deliveryNo}</td>
                      <td className="py-2 px-2">
                        <div className="font-mono">{d.soNumber}</div>
                        <div className="text-[11px] text-slate-500">{d.customerName}</div>
                      </td>
                      <td className="py-2 px-2 font-mono">{d.batchNumber || '—'}</td>
                      <td className="py-2 px-2 font-mono text-[11px]">{d.pickingStatus} / {d.packingStatus}{d.handlingUnitId ? ` (${d.handlingUnitId})` : ''}</td>
                      <td className="py-2 px-2 font-mono text-[11px]">{d.pgiStatus}{d.pgiMatDocNo ? ` · ${d.pgiMatDocNo}` : ''}</td>
                      <td className="py-2 px-2 font-mono text-[11px]">
                        {d.invoiceNumber || '—'}
                        {einv && <div className="text-[10px] text-amber-600">{einv.status}</div>}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <div className="inline-flex items-center gap-1.5 justify-end">
                          {canEditWm && d.pickingStatus === 'OPEN' && d.pgiStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => void completeSdPickingAndPacking({ deliveryId: d.id })}
                              className="px-2 py-1 text-[11px] font-semibold bg-amber-600 text-white rounded"
                            >
                              Pick &amp; Pack
                            </button>
                          )}
                          {canEditSd && d.packingStatus === 'PACKED' && d.pgiStatus === 'PENDING' && (
                            <button
                              type="button"
                              onClick={() => void postSdPgiAndBilling({ deliveryId: d.id, vehicleNumber: 'MH-04-SD-9010' })}
                              className="px-2 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                            >
                              Post PGI &amp; Bill
                            </button>
                          )}
                          {canApproveSd && d.pgiStatus === 'POSTED' && (
                            <button
                              type="button"
                              onClick={() => void reverseSdPgi(d.id)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-rose-300 text-rose-600 rounded"
                            >
                              <RotateCcw className="w-3 h-3" /> Rev 602
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ----------------------------------------------------------------------------
// 5. DISPATCH CONTROL TOWER, RETURNS (QA GATE) & EXPORT SALES
// ----------------------------------------------------------------------------
export const SdControlTowerReturnsExportPanel: React.FC = () => {
  const {
    can,
    customers,
    salesOrders,
    sdDeliveries,
    sdReturnOrders,
    sdExportDocs,
    updateSdShipmentPod,
    createSdReturnOrder,
    processSdReturnDisposition,
    createSdExportDoc,
  } = useErp();

  const canEditSd = can('sd', 'edit');
  const canAddSd = can('sd', 'add');
  const canApproveQm = can('qm', 'approve');

  const [retDisp, setRetDisp] = useState<SdReturnOrderRecord['disposition']>('UNRESTRICTED');

  return (
    <div className="space-y-5">
      {/* Intelligent Dispatch Control Tower */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold border-b border-slate-100 dark:border-slate-800 pb-2">
          <Truck className="w-4 h-4 text-[#0A6ED1]" /> Intelligent Dispatch Control Tower &amp; POD Tracking
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] uppercase text-slate-500">
                <th className="py-2 px-2">Delivery</th>
                <th className="py-2 px-2">Customer</th>
                <th className="py-2 px-2">Vehicle / Transporter</th>
                <th className="py-2 px-2">Promised</th>
                <th className="py-2 px-2">POD Status</th>
                <th className="py-2 px-2 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {sdDeliveries.length === 0 ? (
                <tr><td colSpan={6} className="py-3 text-center text-slate-400">No active dispatches yet.</td></tr>
              ) : (
                sdDeliveries.map((d) => (
                  <tr key={d.id}>
                    <td className="py-2 px-2 font-mono font-semibold">{d.deliveryNo}</td>
                    <td className="py-2 px-2">{d.customerName}</td>
                    <td className="py-2 px-2 font-mono">{d.vehicleNumber || 'TBD'} · {d.transporterName || 'Unassigned'}</td>
                    <td className="py-2 px-2 font-mono">{d.promisedDate}</td>
                    <td className={`py-2 px-2 font-bold ${d.podStatus === 'DELIVERED' ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {d.podStatus} {d.podSignedBy ? `(${d.podSignedBy})` : ''}
                    </td>
                    <td className="py-2 px-2 text-right">
                      {canEditSd && d.pgiStatus === 'POSTED' && d.podStatus !== 'DELIVERED' && (
                        <button
                          type="button"
                          onClick={() => void updateSdShipmentPod({ deliveryId: d.id, podStatus: 'DELIVERED', podSignedBy: 'Receiver Verified' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
                        >
                          <CheckCircle2 className="w-3 h-3" /> Confirm POD
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Returns & Export */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Undo2 className="w-4 h-4 text-[#0A6ED1]" /> Returns &amp; Pharma QA Gate
            </h3>
            {canAddSd && customers[0] && (
              <button
                type="button"
                onClick={() =>
                  void createSdReturnOrder({
                    customerId: customers[0].id,
                    invoiceNumber: sdDeliveries[0]?.invoiceNumber || 'INV-REF',
                    materialCode: sdDeliveries[0]?.materialCode || 'FG-301',
                    materialName: sdDeliveries[0]?.materialName || 'Finished Product',
                    batchNumber: sdDeliveries[0]?.batchNumber || 'RET-B-01',
                    returnQty: 10,
                    reason: 'Transit carton damage',
                    creditNoteAmount: 1450,
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
              >
                + Log Return (QI)
              </button>
            )}
          </div>
          <div className="space-y-2 text-xs">
            {sdReturnOrders.length === 0 ? (
              <p className="text-slate-400">No returns logged.</p>
            ) : (
              sdReturnOrders.map((r) => (
                <div key={r.id} className="border border-slate-100 dark:border-slate-800 rounded p-2.5 space-y-1.5">
                  <div className="flex justify-between font-mono font-bold">
                    <span>{r.returnNo} · {r.batchNumber}</span>
                    <span>{r.status} ({r.disposition})</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">{r.customerName} · {r.returnQty} {r.uom} · CN ₹{r.creditNoteAmount}</span>
                    {canApproveQm && r.status === 'RECEIVED_QI' && (
                      <div className="flex items-center gap-1">
                        <select
                          value={retDisp}
                          onChange={(e) => setRetDisp(e.target.value as SdReturnOrderRecord['disposition'])}
                          className="px-1.5 py-0.5 text-[10px] border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                        >
                          <option value="UNRESTRICTED">UNRESTRICTED</option>
                          <option value="BLOCKED">BLOCKED</option>
                          <option value="REJECTED">REJECTED</option>
                          <option value="DESTRUCTION">DESTRUCTION</option>
                        </select>
                        <button
                          type="button"
                          onClick={() => void processSdReturnDisposition({ returnId: r.id, disposition: retDisp })}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold bg-emerald-600 text-white rounded"
                        >
                          <ShieldCheck className="w-3 h-3" /> QA Decide
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
            <h3 className="text-sm font-bold flex items-center gap-1.5">
              <Globe className="w-4 h-4 text-[#0A6ED1]" /> Export Documentation (LUT / LC / SB)
            </h3>
            {canAddSd && (
              <button
                type="button"
                onClick={() =>
                  void createSdExportDoc({
                    soNumber: salesOrders[0]?.soNumber || 'SO-EXP-01',
                    customerName: customers[0]?.name || 'Global Pharma Buyer',
                    currency: 'USD',
                    exchangeRate: 83.5,
                    foreignAmount: 12000,
                    incoterms: 'CIF',
                    lutBondRef: 'LUT-2026-IN',
                    destinationCountry: 'DE',
                    gstTreatment: 'ZERO_RATED_LUT',
                  })
                }
                className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
              >
                + Export Doc
              </button>
            )}
          </div>
          <div className="space-y-1.5 text-xs">
            {sdExportDocs.length === 0 ? (
              <p className="text-slate-400">No export documents filed yet.</p>
            ) : (
              sdExportDocs.map((e) => (
                <div key={e.id} className="border border-slate-100 dark:border-slate-800 rounded px-2.5 py-1.5 flex justify-between">
                  <div>
                    <div className="font-mono font-bold">{e.exportDocNo} · {e.soNumber}</div>
                    <div className="text-[11px] text-slate-500">{e.incoterms} · {e.destinationCountry} · {e.gstTreatment}</div>
                  </div>
                  <div className="text-right font-mono">
                    <div className="font-bold">{e.currency} {e.foreignAmount.toLocaleString('en-IN')}</div>
                    <div className="text-[10px] text-slate-500">₹{e.inrAmount.toLocaleString('en-IN')}</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
