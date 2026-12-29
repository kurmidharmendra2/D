import React, { useState } from 'react';
import {
  FileSpreadsheet,
  Headphones,
  Megaphone,
  Navigation,
  Plus,
  Printer,
  ShoppingBag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { UniversalPrintModal } from './PrintDocuments';
import { UniversalScanButton } from './UniversalScannerModal';
import {
  SdCockpitAiPanel,
  SdControlTowerReturnsExportPanel,
  SdCustomer360Panel,
  SdDeliveryPgiPanel,
  SdPricingAtpPanel,
} from './SapSdO2cPanels';
import type { SalesOrder, ServiceTicket } from '../../types/erp';

type SdTab =
  | 'orders'
  | 'dispatches'
  | 'tm'
  | 'crm'
  | 'quotations'
  | 'customers'
  | 'campaigns'
  | 'cockpit_ai'
  | 'customer_360'
  | 'pricing_atp'
  | 'delivery_pgi'
  | 'tower_returns';

export const SapSdView: React.FC = () => {
  const {
    activeOrganisation,
    industryProfile,
    can,
    campaigns,
    customers,
    quotations,
    salesOrders,
    dispatches,
    transportShipments,
    serviceTickets,
    stockBatches,
    createCustomer,
    createQuotation,
    createSalesOrder,
    dispatchSalesOrder,
    createTransportShipment,
    advanceShipmentStatus,
    createServiceTicket,
    resolveServiceTicket,
  } = useErp();

  const [tab, setTab] = useState<SdTab>('orders');
  const [showSoModal, setShowSoModal] = useState(false);
  const [dispatchTarget, setDispatchTarget] = useState<SalesOrder | null>(null);
  const [showCustomerModal, setShowCustomerModal] = useState(false);
  const [showTmModal, setShowTmModal] = useState(false);
  const [showCrmModal, setShowCrmModal] = useState(false);
  const [vehicleNo, setVehicleNo] = useState('MH-04-JK-4410');
  const [printSlip, setPrintSlip] = useState<{
    title: string;
    docNo: string;
    fields: Array<{ label: string; value: string }>;
  } | null>(null);

  const [tmForm, setTmForm] = useState({
    linkedChallanNo: dispatches[0]?.challanNumber ?? 'DC-2026-001',
    carrierName: 'BlueDart Surface Express',
    routeOrigin: 'Bhiwandi Central Hub',
    routeDestination: 'Delhi NCR Depot',
    vehicleNumber: 'MH-04-TM-8821',
    freightCost: 18500,
    estimatedDeliveryDate: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
  });

  const [crmForm, setCrmForm] = useState({
    customerName: customers[0]?.name ?? 'Apex Healthcare Distributors',
    linkedInvoiceNo: dispatches[0]?.invoiceNumber ?? '',
    subject: 'Cold-chain transit temperature log copy request',
    priority: 'MEDIUM' as ServiceTicket['priority'],
    assignedTo: 'Customer Care Desk',
  });

  const fgOptions = stockBatches.filter((b) => b.materialType === 'FG');

  const [soForm, setSoForm] = useState({
    customerId: customers[0]?.id ?? '',
    productCode: fgOptions[0]?.materialCode ?? 'FG-301',
    productName: fgOptions[0]?.materialName ?? 'Paracetamol 500mg Tablets (10x10)',
    qty: 400,
    uom: 'Boxes',
    unitPrice: 145,
  });

  const [custForm, setCustForm] = useState({
    code: `CUST-${Math.floor(110 + Math.random() * 880)}`,
    name: '',
    gstin: '27AAACC4120B1Z5',
    city: 'Mumbai',
    email: '',
    creditLimit: 1500000,
    status: 'ACTIVE' as const,
  });

  const canAdd = can('sd', 'add');
  const canEdit = can('sd', 'edit');

  const statusTone = (status: string) => {
    if (
      status === 'DISPATCHED' ||
      status === 'ACTIVE' ||
      status === 'CONVERTED_TO_SO' ||
      status === 'READY_TO_DISPATCH' ||
      status === 'DELIVERED' ||
      status === 'RESOLVED'
    ) {
      return 'text-emerald-600 dark:text-emerald-400';
    }
    if (
      status === 'AWAITING_PRODUCTION' ||
      status === 'CONFIRMED' ||
      status === 'OPEN' ||
      status === 'PLANNED' ||
      status === 'IN_TRANSIT' ||
      status === 'ASSIGNED' ||
      status === 'IN_PROGRESS'
    ) {
      return 'text-amber-600 dark:text-amber-400';
    }
    return 'text-rose-600 dark:text-rose-400';
  };

  return (
    <div className="space-y-6">
      <div className="erp-card erp-header-wash px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-blue-600 to-blue-800 text-white flex items-center justify-center shrink-0 shadow-sm">
            <ShoppingBag className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold font-display text-slate-900 dark:text-white tracking-tight">
              Sales & Distribution — Sales, Distribution & Marketing
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Sales Orders verify {industryProfile.typeLabels.FG} stock in Warehouse — shortfalls trigger orders in {industryProfile.productionLabel}; Dispatches generate Gate Passes &amp; GST Invoices
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <UniversalScanButton preferredType="PRODUCT" />
          {canAdd && (
            <>
              <button
                type="button"
                onClick={() => setShowCustomerModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Customer
              </button>
            {tab === 'tm' && (
              <button
                type="button"
                onClick={() => setShowTmModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Assign Shipment
              </button>
            )}
            {tab === 'crm' && (
              <button
                type="button"
                onClick={() => setShowCrmModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Open Service Ticket
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowSoModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              New Sales Order
            </button>
            </>
          )}
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'orders' as const, label: `Sales Orders (${salesOrders.length})`, icon: ShoppingBag },
          { id: 'dispatches' as const, label: `Dispatch Challans (${dispatches.length})`, icon: Truck },
          { id: 'tm' as const, label: `Transportation (TM) (${transportShipments.length})`, icon: Navigation },
          { id: 'crm' as const, label: `CRM Service Tickets (${serviceTickets.length})`, icon: Headphones },
          { id: 'quotations' as const, label: `Quotations (${quotations.length})`, icon: FileSpreadsheet },
          { id: 'customers' as const, label: `Customers (${customers.length})`, icon: Users },
          { id: 'campaigns' as const, label: `Marketing (${campaigns.length})`, icon: Megaphone },
          { id: 'cockpit_ai' as const, label: 'O2C Cockpit & AI', icon: FileSpreadsheet },
          { id: 'customer_360' as const, label: 'Customer 360° & Credit', icon: Users },
          { id: 'pricing_atp' as const, label: 'Pricing, ATP & Contracts', icon: ShoppingBag },
          { id: 'delivery_pgi' as const, label: 'Delivery, WM & PGI', icon: Truck },
          { id: 'tower_returns' as const, label: 'Control Tower, Returns & Export', icon: Navigation },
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

      {/* Sales Orders */}
      {tab === 'orders' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">SO Number</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 text-right">Qty & Value</th>
                <th className="py-2.5 px-3">WM Stock Check</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Dispatch</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {salesOrders.map((so) => (
                <tr key={so.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{so.soNumber}</td>
                  <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{so.customerName}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-slate-900 dark:text-white">{so.productName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{so.productCode}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data">
                    <div className="font-semibold text-slate-900 dark:text-white">₹{so.totalAmount.toLocaleString('en-IN')}</div>
                    <div className="text-[11px] text-slate-500">{so.qty} {so.uom}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={so.stockCheckResult === 'SUFFICIENT_STOCK' ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-amber-600 dark:text-amber-400 font-medium'}>
                      {so.stockCheckResult.replace(/_/g, ' ')}
                    </span>
                    {so.linkedProductionOrderNo && (
                      <div className="text-[11px] font-mono text-slate-500">PP: {so.linkedProductionOrderNo}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(so.status)}`}>{so.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setPrintSlip({
                            title: 'Sales Order Confirmation',
                            docNo: so.soNumber,
                            fields: [
                              { label: 'SO Number', value: so.soNumber },
                              { label: 'Customer', value: so.customerName },
                              { label: 'Product', value: `${so.productCode} — ${so.productName}` },
                              { label: 'Quantity', value: `${so.qty} ${so.uom}` },
                              { label: 'Total Amount', value: `INR ${so.totalAmount.toLocaleString('en-IN')}` },
                              { label: 'Stock Check', value: so.stockCheckResult.replace(/_/g, ' ') },
                              { label: 'Status', value: so.status.replace(/_/g, ' ') },
                            ],
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                      >
                        <Printer className="w-3 h-3" /> Print
                      </button>
                      {canEdit && so.status !== 'DISPATCHED' ? (
                        <button
                          type="button"
                          onClick={() => setDispatchTarget(so)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] hover:bg-[#085CAF] text-white rounded whitespace-nowrap shrink-0"
                        >
                          Dispatch & Invoice
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{so.status === 'DISPATCHED' ? 'Invoiced' : '—'}</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Dispatches */}
      {tab === 'dispatches' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Challan No.</th>
                <th className="py-2.5 px-3">SO & Customer</th>
                <th className="py-2.5 px-3">Product & Batch</th>
                <th className="py-2.5 px-3 text-right">Dispatched</th>
                <th className="py-2.5 px-3">Vehicle / Gate Pass</th>
                <th className="py-2.5 px-3">AR Invoice</th>
                <th className="py-2.5 px-3 text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {dispatches.map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{d.challanNumber}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-medium">{d.customerName}</div>
                    <div className="text-[11px] font-mono text-slate-500">{d.soNumber}</div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>{d.productName}</div>
                    <div className="text-[11px] font-mono text-slate-500">Batch: {d.batchNumber}</div>
                  </td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">
                    {d.qtyDispatched} {d.uom}
                  </td>
                  <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-300">
                    {d.vehicleNumber} · {d.gatePassNo}
                  </td>
                  <td className="py-2.5 px-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                    {d.invoiceNumber}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        setPrintSlip({
                          title: 'Dispatch Delivery Challan',
                          docNo: d.challanNumber,
                          fields: [
                            { label: 'Challan No.', value: d.challanNumber },
                            { label: 'Sales Order', value: d.soNumber },
                            { label: 'Customer', value: d.customerName },
                            { label: 'Product', value: d.productName },
                            { label: 'Batch No.', value: d.batchNumber },
                            { label: 'Qty Dispatched', value: `${d.qtyDispatched} ${d.uom}` },
                            { label: 'Vehicle No.', value: d.vehicleNumber },
                            { label: 'Gate Pass', value: d.gatePassNo },
                            { label: 'AR Invoice', value: d.invoiceNumber },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                    >
                      <Printer className="w-3 h-3" /> Print / PDF
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Transportation Management (TM) */}
      {tab === 'tm' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Shipment No.</th>
                <th className="py-2.5 px-3">Challan &amp; Carrier</th>
                <th className="py-2.5 px-3">Route</th>
                <th className="py-2.5 px-3">Vehicle / ETA</th>
                <th className="py-2.5 px-3 text-right">Freight Cost</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Transit Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {transportShipments.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">No transport shipments logged yet.</td>
                </tr>
              ) : (
                transportShipments.map((shp) => (
                  <tr key={shp.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{shp.shipmentNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{shp.carrierName}</div>
                      <div className="text-[11px] font-mono text-slate-500">Ref: {shp.linkedChallanNo}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">
                      {shp.routeOrigin} → {shp.routeDestination}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-slate-500">
                      <div>{shp.vehicleNumber}</div>
                      <div className="text-[11px]">ETA: {shp.estimatedDeliveryDate}</div>
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{shp.freightCost.toLocaleString('en-IN')}</td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${statusTone(shp.status)}`}>{shp.status.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {canEdit && shp.status !== 'DELIVERED' ? (
                        <button
                          type="button"
                          onClick={() => advanceShipmentStatus(shp.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                        >
                          {shp.status === 'ASSIGNED' ? 'Mark In Transit' : 'Confirm Delivered'}
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{shp.status === 'DELIVERED' ? 'Completed' : '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* CRM Service Tickets */}
      {tab === 'crm' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Ticket No.</th>
                <th className="py-2.5 px-3">Customer &amp; Ref</th>
                <th className="py-2.5 px-3">Subject</th>
                <th className="py-2.5 px-3">Priority</th>
                <th className="py-2.5 px-3">Assigned Desk</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Resolution</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {serviceTickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-500">No CRM service tickets logged yet.</td>
                </tr>
              ) : (
                serviceTickets.map((t) => (
                  <tr key={t.id}>
                    <td className="py-2.5 px-3 font-mono font-semibold text-slate-900 dark:text-white">{t.ticketNo}</td>
                    <td className="py-2.5 px-3">
                      <div className="font-medium text-slate-900 dark:text-white">{t.customerName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{t.linkedInvoiceNo || 'General Account'} · {t.createdAt}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-700 dark:text-slate-300">{t.subject}</td>
                    <td className="py-2.5 px-3">
                      <span className={`font-mono text-[11px] font-bold ${t.priority === 'CRITICAL' || t.priority === 'HIGH' ? 'text-rose-600 dark:text-rose-400' : 'text-slate-600 dark:text-slate-300'}`}>
                        {t.priority}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 dark:text-slate-300">{t.assignedTo}</td>
                    <td className="py-2.5 px-3">
                      <span className={`font-semibold ${statusTone(t.status)}`}>{t.status.replace(/_/g, ' ')}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {canEdit && t.status !== 'RESOLVED' ? (
                        <button
                          type="button"
                          onClick={() => resolveServiceTicket(t.id)}
                          className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                        >
                          Resolve
                        </button>
                      ) : (
                        <span className="text-[11px] text-slate-400">{t.status === 'RESOLVED' ? 'Closed' : '—'}</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Quotations */}
      {tab === 'quotations' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Quote No.</th>
                <th className="py-2.5 px-3">Customer</th>
                <th className="py-2.5 px-3">Product</th>
                <th className="py-2.5 px-3 text-right">Qty / Rate</th>
                <th className="py-2.5 px-3">Valid Until</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {quotations.map((qt) => (
                <tr key={qt.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{qt.quoteNumber}</td>
                  <td className="py-2.5 px-3">{qt.customerName}</td>
                  <td className="py-2.5 px-3">{qt.productName}</td>
                  <td className="py-2.5 px-3 text-right tabular-data">
                    {qt.qty} {qt.uom} @ ₹{qt.unitPrice}
                  </td>
                  <td className="py-2.5 px-3 tabular-data">{qt.validUntil}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(qt.status)}`}>{qt.status.replace(/_/g, ' ')}</span>
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    {canAdd && qt.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() =>
                          createSalesOrder({
                            customerId: qt.customerId,
                            productCode: qt.productCode,
                            productName: qt.productName,
                            qty: qt.qty,
                            uom: qt.uom,
                            unitPrice: qt.unitPrice,
                            quotationId: qt.id,
                          })
                        }
                        className="px-2.5 py-1 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded whitespace-nowrap shrink-0"
                      >
                        Convert to SO
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {canAdd && (
                <tr>
                  <td colSpan={7} className="py-2 px-3 bg-slate-50/50 dark:bg-slate-950/30 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (!customers[0]) return;
                        createQuotation({
                          customerId: customers[0].id,
                          customerName: customers[0].name,
                          productCode: soForm.productCode,
                          productName: soForm.productName,
                          qty: 300,
                          uom: 'Boxes',
                          unitPrice: 150,
                          validUntil: new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10),
                        });
                      }}
                      className="text-xs font-semibold text-[#0A6ED1] dark:text-sky-400 hover:underline"
                    >
                      + Quick Issue Quotation to {customers[0]?.name || 'Primary Customer'}
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Customers */}
      {tab === 'customers' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2.5 px-3">Code</th>
                <th className="py-2.5 px-3">Customer & GSTIN</th>
                <th className="py-2.5 px-3">City</th>
                <th className="py-2.5 px-3 text-right">Credit Limit</th>
                <th className="py-2.5 px-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {customers.map((c) => (
                <tr key={c.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold">{c.code}</td>
                  <td className="py-2.5 px-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{c.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">{c.gstin} · {c.email}</div>
                  </td>
                  <td className="py-2.5 px-3">{c.city}</td>
                  <td className="py-2.5 px-3 text-right tabular-data font-semibold">₹{c.creditLimit.toLocaleString('en-IN')}</td>
                  <td className="py-2.5 px-3">
                    <span className={`font-semibold ${statusTone(c.status)}`}>{c.status}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Marketing Campaigns */}
      {tab === 'campaigns' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {campaigns.map((cmp) => (
            <div key={cmp.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-[#0A6ED1] dark:text-sky-400">{cmp.campaignCode}</span>
                <span className={`text-xs font-semibold ${statusTone(cmp.status)}`}>{cmp.status}</span>
              </div>
              <div className="text-sm font-bold text-slate-900 dark:text-white mt-1">{cmp.name}</div>
              <div className="text-xs text-slate-500 mt-0.5">{cmp.channel}</div>
              <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Budget</div>
                  <div className="font-bold tabular-data">₹{cmp.budget.toLocaleString('en-IN')}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Leads</div>
                  <div className="font-bold tabular-data">{cmp.leadsGenerated}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 uppercase">Conversions</div>
                  <div className="font-bold tabular-data text-emerald-600 dark:text-emerald-400">{cmp.conversions}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Additive Sales & Distribution Enterprise O2C Panels */}
      {tab === 'cockpit_ai' && <SdCockpitAiPanel />}
      {tab === 'customer_360' && <SdCustomer360Panel />}
      {tab === 'pricing_atp' && <SdPricingAtpPanel />}
      {tab === 'delivery_pgi' && <SdDeliveryPgiPanel />}
      {tab === 'tower_returns' && <SdControlTowerReturnsExportPanel />}

      {/* Modal: New Sales Order */}
      {showSoModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Create Sales Order (Auto FG Stock Check)</h3>
              <button type="button" onClick={() => setShowSoModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Customer</label>
                <select
                  value={soForm.customerId}
                  onChange={(e) => setSoForm({ ...soForm, customerId: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Product Code</label>
                  <input
                    value={soForm.productCode}
                    onChange={(e) => setSoForm({ ...soForm, productCode: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">UOM</label>
                  <input
                    value={soForm.uom}
                    onChange={(e) => setSoForm({ ...soForm, uom: e.target.value })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold mb-1">Product Name</label>
                <input
                  value={soForm.productName}
                  onChange={(e) => setSoForm({ ...soForm, productName: e.target.value })}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold mb-1">Order Qty</label>
                  <input
                    type="number"
                    value={soForm.qty}
                    onChange={(e) => setSoForm({ ...soForm, qty: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-semibold mb-1">Unit Price (₹)</label>
                  <input
                    type="number"
                    value={soForm.unitPrice}
                    onChange={(e) => setSoForm({ ...soForm, unitPrice: Number(e.target.value) })}
                    className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowSoModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  createSalesOrder(soForm);
                  setShowSoModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Confirm SO & Check FG Stock
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Dispatch */}
      {dispatchTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Dispatch & GST Invoice</h3>
              <button type="button" onClick={() => setDispatchTarget(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <p className="text-slate-600 dark:text-slate-300">
                Dispatching <strong>{dispatchTarget.soNumber}</strong> ({dispatchTarget.qty} {dispatchTarget.uom}) deducts FEFO Unrestricted FG stock, creates an Outward Gate Pass, and generates a GST Tax Invoice in Finance & Accounting.
              </p>
              <div>
                <label className="block font-semibold mb-1">Transport Vehicle Number</label>
                <input
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDispatchTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  dispatchSalesOrder(dispatchTarget.id, vehicleNo);
                  setDispatchTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded"
              >
                Confirm Dispatch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Add Customer */}
      {showCustomerModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Register New Customer</h3>
              <button type="button" onClick={() => setShowCustomerModal(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Code</label>
                <input value={custForm.code} onChange={(e) => setCustForm({ ...custForm, code: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">City</label>
                <input value={custForm.city} onChange={(e) => setCustForm({ ...custForm, city: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Customer Name</label>
                <input value={custForm.name} onChange={(e) => setCustForm({ ...custForm, name: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">GSTIN</label>
                <input value={custForm.gstin} onChange={(e) => setCustForm({ ...custForm, gstin: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Email</label>
                <input value={custForm.email} onChange={(e) => setCustForm({ ...custForm, email: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCustomerModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!custForm.name.trim()) return;
                  createCustomer(custForm);
                  setShowCustomerModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Customer
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: Assign Shipment (TM) */}
      {showTmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Assign Freight Shipment (SAP TM)</h3>
              <button type="button" onClick={() => setShowTmModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Challan Ref</label>
                <input value={tmForm.linkedChallanNo} onChange={(e) => setTmForm({ ...tmForm, linkedChallanNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Vehicle No.</label>
                <input value={tmForm.vehicleNumber} onChange={(e) => setTmForm({ ...tmForm, vehicleNumber: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Carrier / Transporter</label>
                <input value={tmForm.carrierName} onChange={(e) => setTmForm({ ...tmForm, carrierName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Route Origin</label>
                <input value={tmForm.routeOrigin} onChange={(e) => setTmForm({ ...tmForm, routeOrigin: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Destination</label>
                <input value={tmForm.routeDestination} onChange={(e) => setTmForm({ ...tmForm, routeDestination: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Freight Cost (₹)</label>
                <input type="number" value={tmForm.freightCost} onChange={(e) => setTmForm({ ...tmForm, freightCost: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Estimated Delivery</label>
                <input type="date" value={tmForm.estimatedDeliveryDate} onChange={(e) => setTmForm({ ...tmForm, estimatedDeliveryDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowTmModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  createTransportShipment(tmForm);
                  setShowTmModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Dispatch Carrier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: CRM Service Ticket */}
      {showCrmModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-md p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Open Customer Service Ticket (CRM)</h3>
              <button type="button" onClick={() => setShowCrmModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Customer</label>
                <input value={crmForm.customerName} onChange={(e) => setCrmForm({ ...crmForm, customerName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Linked Invoice / SO</label>
                <input value={crmForm.linkedInvoiceNo} onChange={(e) => setCrmForm({ ...crmForm, linkedInvoiceNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Priority</label>
                <select value={crmForm.priority} onChange={(e) => setCrmForm({ ...crmForm, priority: e.target.value as ServiceTicket['priority'] })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="LOW">LOW</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="HIGH">HIGH</option>
                  <option value="CRITICAL">CRITICAL</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Subject / Complaint</label>
                <input value={crmForm.subject} onChange={(e) => setCrmForm({ ...crmForm, subject: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="col-span-2">
                <label className="block font-semibold mb-1">Assigned Support Owner</label>
                <input value={crmForm.assignedTo} onChange={(e) => setCrmForm({ ...crmForm, assignedTo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCrmModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!crmForm.subject.trim()) return;
                  createServiceTicket(crmForm);
                  setShowCrmModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Create Ticket
              </button>
            </div>
          </div>
        </div>
      )}

      {printSlip && (
        <UniversalPrintModal
          title={printSlip.title}
          docNo={printSlip.docNo}
          fields={printSlip.fields}
          org={activeOrganisation}
          onClose={() => setPrintSlip(null)}
        />
      )}
    </div>
  );
};
