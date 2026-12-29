import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  LogOut,
  Plus,
  Printer,
  QrCode,
  RotateCcw,
  ShieldCheck,
  Truck,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { DocumentAttachmentsButton } from './DocumentAttachmentsButton';
import { QrCodeSvg } from './QrCodeSvg';
import { sub4 } from '../../utils/precisionCalc';
import type { MaterialGatePass, VehicleLog, VisitorPass } from '../../types/erp';

type GateTab = 'material' | 'visitors' | 'vehicles';

export const SecurityGateView: React.FC = () => {
  const {
    activeOrganisation,
    activeOrgId,
    isGuestMode,
    can,
    isFieldHidden,
    visitorPasses,
    vehicleLogs,
    materialGatePasses,
    createVisitorPass,
    checkoutVisitor,
    createVehicleLog,
    updateVehicleWeighbridge,
    exitVehicle,
    verifyMaterialGatePass,
    createMaterialGatePass,
    returnMaterialGatePass,
  } = useErp();

  const [tab, setTab] = useState<GateTab>('material');
  const [gpDirFilter, setGpDirFilter] = useState<'ALL' | 'INWARD' | 'OUTWARD'>('ALL');
  const [showVisitorModal, setShowVisitorModal] = useState(false);
  const [showVehicleModal, setShowVehicleModal] = useState(false);
  const [showGpModal, setShowGpModal] = useState(false);
  const [printTarget, setPrintTarget] = useState<MaterialGatePass | null>(null);
  const [printVisitorTarget, setPrintVisitorTarget] = useState<VisitorPass | null>(null);
  const [printWeighTarget, setPrintWeighTarget] = useState<VehicleLog | null>(null);
  const [weighOutTarget, setWeighOutTarget] = useState<VehicleLog | null>(null);
  const [weighOutForm, setWeighOutForm] = useState({
    grossWeightKg: 0,
    tareWeightKg: '' as string | number,
    weighbridgeOperator: '',
    securitySignOffBy: '',
    qaSignOffStatus: 'PENDING' as 'PENDING' | 'APPROVED' | 'REJECTED',
    qaSignOffBy: '',
    poInvoiceEwayNo: '',
    gatePassRef: '',
    materialDescription: '',
  });
  const [checkoutTarget, setCheckoutTarget] = useState<VisitorPass | null>(null);
  const [hostSignOffInput, setHostSignOffInput] = useState('');

  // Webcam state for Visitor photo capture
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    if (!showVisitorModal) stopCamera();
    return () => stopCamera();
  }, [showVisitorModal]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Webcam unavailable in this browser. Please upload a photo instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: 320, height: 240 } });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError('Camera permission denied or unavailable. Use photo upload fallback.');
    }
  };

  const captureSnapshot = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    const maxW = 320;
    const scale = Math.min(1, maxW / video.videoWidth);
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setVisitorForm((f) => ({ ...f, photoDataUrl: dataUrl }));
    stopCamera();
  };

  const handlePhotoUpload = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxW = 320;
        const scale = Math.min(1, maxW / Math.max(1, img.width));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setVisitorForm((f) => ({ ...f, photoDataUrl: canvas.toDataURL('image/jpeg', 0.78) }));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const [gpForm, setGpForm] = useState({
    passType: 'RGP' as NonNullable<MaterialGatePass['passType']>,
    direction: 'OUTWARD_DISPATCH' as MaterialGatePass['direction'],
    linkedDocNo: '',
    partyName: '',
    materialSummary: '',
    qtyText: '1 Lot',
    ewayBillNo: '',
    ewayBillValidUntil: '',
    transporterName: '',
    transporterGstin: '',
    lrDocketNo: '',
    vehicleNumber: '',
    driverName: '',
    driverMobile: '',
    sealNumber: '',
    returnDueDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  });

  const [visitorForm, setVisitorForm] = useState({
    visitorName: '',
    mobile: '',
    company: '',
    hostEmployee: '',
    hostDepartment: 'Quality Assurance (QA)',
    purpose: 'Vendor Quality Audit / Delivery',
    idProofType: 'Aadhaar / Gov ID',
    idProofNumber: '',
    carryInAssets: '',
    photoDataUrl: '',
  });

  const [vehicleForm, setVehicleForm] = useState({
    vehicleNumber: 'MH-04-GH-8821',
    transporterName: '',
    driverName: '',
    driverLicenseNo: '',
    driverMobile: '',
    movementType: 'INWARD' as 'INWARD' | 'OUTWARD',
    linkedRefNo: '',
    gatePassRef: '',
    poInvoiceEwayNo: '',
    materialDescription: '',
    grossWeightKg: 14200,
    tareWeightKg: '' as string | number,
    weighbridgeOperator: '',
    qaSignOffStatus: 'PENDING' as 'PENDING' | 'APPROVED' | 'REJECTED',
  });

  const canAdd = can('gate', 'add');
  const canEdit = can('gate', 'edit');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            Security & Site Gate Management
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            PASSEX / Gate &amp; Material Pass System — auto-synced with MM Purchase Orders &amp; SD Dispatches · Visitor Passes &amp; Weighbridge Vehicle Logs
          </p>
        </div>
        {canAdd && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => setShowGpModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-emerald-600 text-white rounded hover:bg-emerald-700 whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              New Gate Pass (RGP/NRGP)
            </button>
            <button type="button" onClick={() => setShowVisitorModal(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              Issue Visitor Pass
            </button>
            <button type="button" onClick={() => setShowVehicleModal(true)} className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded hover:bg-[#085CAF] whitespace-nowrap shrink-0">
              <Plus className="w-3.5 h-3.5" />
              Log Vehicle Entry
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
        {[
          { id: 'material' as const, label: `Material Gate Passes (${materialGatePasses.length})`, icon: ShieldCheck },
          { id: 'visitors' as const, label: `Visitor Passes (${visitorPasses.length})`, icon: UserCheck },
          { id: 'vehicles' as const, label: `Vehicle & Weighbridge (${vehicleLogs.length})`, icon: Truck },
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

      {/* Material Gate Passes */}
      {tab === 'material' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {(['ALL', 'INWARD', 'OUTWARD'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() => setGpDirFilter(dir)}
                className={`px-3 py-1.5 rounded border font-semibold whitespace-nowrap ${
                  gpDirFilter === dir
                    ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                    : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                {dir === 'ALL' ? 'All Gate Passes' : dir === 'INWARD' ? 'Inward (PO)' : 'Outward (Dispatch / RGP / NRGP)'}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {materialGatePasses
            .filter((gp) => {
              if (gpDirFilter === 'INWARD') return gp.direction === 'INWARD_PO';
              if (gpDirFilter === 'OUTWARD') return gp.direction === 'OUTWARD_DISPATCH';
              return true;
            })
            .map((gp) => (
            <div key={gp.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md p-4 flex items-start justify-between gap-4">
              <div className="space-y-1.5 text-xs min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{gp.gatePassNo}</span>
                  {gp.passType && (
                    <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
                      {gp.passType}
                    </span>
                  )}
                  <span className="text-slate-400">·</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{gp.direction.replace(/_/g, ' ')}</span>
                </div>
                <div className="text-sm font-bold text-slate-900 dark:text-white">{gp.materialSummary}</div>
                <div className="text-slate-600 dark:text-slate-300">
                  Party: {gp.partyName} · Linked Doc: <span className="font-mono">{gp.linkedDocNo || '—'}</span>
                </div>
                <div className="text-slate-500">
                  Qty: <strong className="tabular-data">{gp.qtyText}</strong> · Vehicle: <span className="font-mono">{gp.vehicleNumber || 'TBD'}</span>
                </div>
                {(gp.ewayBillNo || gp.transporterName || gp.lrDocketNo || (!isFieldHidden('sealNumber') && gp.sealNumber)) && (
                  <div className="text-[11px] text-slate-500 space-y-0.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    {gp.ewayBillNo && (
                      <div>E-Way Bill: <span className="font-mono text-slate-700 dark:text-slate-300">{gp.ewayBillNo}</span>{gp.ewayBillValidUntil ? ` (Valid till ${gp.ewayBillValidUntil})` : ''}</div>
                    )}
                    {gp.transporterName && (
                      <div>Transporter: {gp.transporterName}{gp.transporterGstin ? ` · GSTIN ${gp.transporterGstin}` : ''}</div>
                    )}
                    <div className="flex flex-wrap gap-x-3">
                      {gp.lrDocketNo && <span>LR: <span className="font-mono">{gp.lrDocketNo}</span></span>}
                      {gp.driverName && <span>Driver: {gp.driverName}{gp.driverMobile ? ` (${gp.driverMobile})` : ''}</span>}
                      {!isFieldHidden('sealNumber') && gp.sealNumber && <span>Seal: <span className="font-mono">{gp.sealNumber}</span></span>}
                    </div>
                  </div>
                )}
                <div className="pt-1.5 flex flex-wrap items-center gap-2">
                  <span className={`font-bold ${gp.status === 'EXPECTED' ? 'text-amber-600' : 'text-emerald-600 dark:text-emerald-400'}`}>
                    {gp.status.replace(/_/g, ' ')}
                  </span>
                  {canEdit && gp.status === 'EXPECTED' && (
                    <button
                      type="button"
                      onClick={() => verifyMaterialGatePass(gp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                    >
                      <CheckCircle2 className="w-3 h-3" />
                      Verify Gate
                    </button>
                  )}
                  {canEdit && gp.passType === 'RGP' && gp.status !== 'RETURNED_CLOSED' && (
                    <button
                      type="button"
                      onClick={() => returnMaterialGatePass(gp.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-sky-600 text-white rounded whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Mark Returned
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPrintTarget(gp)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                  >
                    <Printer className="w-3 h-3" />
                    Print Slip
                  </button>
                  <DocumentAttachmentsButton module="gate" recordRef={gp.gatePassNo} compact />
                </div>
              </div>
              <div className="shrink-0 text-center">
                <QrCodeSvg value={`${gp.gatePassNo}|${activeOrgId}|${gp.ewayBillNo || 'NA'}|${gp.status}`} size={72} />
                <div className="text-[10px] text-slate-400 mt-1 flex items-center justify-center gap-1">
                  <QrCode className="w-2.5 h-2.5" /> Scannable QR
                </div>
              </div>
            </div>
          ))}
          </div>
        </div>
      )}

      {/* Visitors */}
      {tab === 'visitors' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Pass No.</th>
                <th className="py-2.5 px-3">Visitor & Organization</th>
                <th className="py-2.5 px-3">Host & Purpose</th>
                <th className="py-2.5 px-3">Check-In</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {visitorPasses.map((v) => (
                <tr key={v.id}>
                  <td className="py-2.5 px-3 font-mono font-semibold text-[#0A6ED1] dark:text-sky-400">
                    <div>{v.passNo}</div>
                    {v.idProofType && <div className="text-[10px] font-normal text-slate-400">{v.idProofType}</div>}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2.5">
                      {v.photoDataUrl ? (
                        <img
                          src={v.photoDataUrl}
                          alt={v.visitorName}
                          className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-[10px] font-bold text-slate-500 shrink-0">
                          {v.visitorName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">{v.visitorName}</div>
                        <div className="text-[11px] text-slate-500">
                          {v.company}{v.mobile ? ` · ${v.mobile}` : ''}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3">
                    <div>Host: <strong>{v.hostEmployee}</strong>{v.hostDepartment ? ` (${v.hostDepartment})` : ''}</div>
                    <div className="text-[11px] text-slate-500">{v.purpose}</div>
                    {v.carryInAssets && (
                      <div className="text-[10px] text-slate-400">Assets: {v.carryInAssets}</div>
                    )}
                  </td>
                  <td className="py-2.5 px-3 tabular-data text-slate-500">
                    <div>{new Date(v.checkInTime).toLocaleTimeString()}</div>
                    {v.checkOutTime && <div className="text-[10px] text-emerald-600">Out: {new Date(v.checkOutTime).toLocaleTimeString()}</div>}
                  </td>
                  <td className="py-2.5 px-3 font-semibold">
                    <span className={v.status === 'INSIDE_PREMISES' ? 'text-amber-600' : 'text-emerald-600'}>
                      {v.status.replace(/_/g, ' ')}
                    </span>
                    {v.hostSignOffBy && <div className="text-[10px] font-normal text-slate-400">Sign: {v.hostSignOffBy}</div>}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setPrintVisitorTarget(v)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                      >
                        <Printer className="w-3 h-3" /> Print Slip
                      </button>
                      {canEdit && v.status === 'INSIDE_PREMISES' && (
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutTarget(v);
                            setHostSignOffInput(v.hostEmployee || '');
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                        >
                          <LogOut className="w-3 h-3" /> Check Out
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Vehicles & Weighbridge */}
      {tab === 'vehicles' && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase text-slate-500">
                <th className="py-2.5 px-3">Slip / Log No.</th>
                <th className="py-2.5 px-3">Vehicle, Transporter & Driver</th>
                <th className="py-2.5 px-3">Movement / Docs / Material</th>
                <th className="py-2.5 px-3 text-right">Gross / Tare / Net (KG)</th>
                <th className="py-2.5 px-3">Sign-Off / Status</th>
                <th className="py-2.5 px-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {vehicleLogs.map((vl) => {
                const computedNet =
                  vl.netWeightKg !== undefined
                    ? vl.netWeightKg
                    : vl.tareWeightKg !== undefined
                    ? Math.max(0, sub4(vl.grossWeightKg, vl.tareWeightKg))
                    : undefined;
                return (
                  <tr key={vl.id}>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold text-[#0A6ED1]">{vl.slipNo || vl.logNo}</div>
                      <div className="text-[10px] font-mono text-slate-400">{vl.logNo}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-mono font-bold">{vl.vehicleNumber}</div>
                      <div className="text-[11px] text-slate-500">{vl.driverName}{vl.driverMobile ? ` · ${vl.driverMobile}` : ''}</div>
                      {vl.transporterName && <div className="text-[10px] text-slate-400">{vl.transporterName}</div>}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold">{vl.movementType}</span>
                      {(vl.poInvoiceEwayNo || vl.linkedRefNo) && (
                        <> · <span className="font-mono">{vl.poInvoiceEwayNo || vl.linkedRefNo}</span></>
                      )}
                      {vl.gatePassRef && (
                        <div className="text-[10px] font-mono text-slate-400">GP: {vl.gatePassRef}</div>
                      )}
                      {vl.materialDescription && (
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">{vl.materialDescription}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-data">
                      <div className="text-[11px] text-slate-500">G: <span className="font-semibold text-slate-900 dark:text-slate-100">{vl.grossWeightKg.toLocaleString('en-IN')}</span></div>
                      <div className="text-[11px] text-slate-500">T: <span className="font-semibold text-slate-900 dark:text-slate-100">{vl.tareWeightKg !== undefined ? vl.tareWeightKg.toLocaleString('en-IN') : '—'}</span></div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">
                        N: {computedNet !== undefined ? `${computedNet.toLocaleString('en-IN')} kg` : 'Pending'}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 font-semibold">
                      <span className={vl.status === 'EXITED' ? 'text-emerald-600' : 'text-amber-600'}>{vl.status}</span>
                      <div className="text-[10px] font-normal text-slate-500">
                        QA: {vl.qaSignOffStatus || 'PENDING'}
                      </div>
                      {vl.weighbridgeOperator && (
                        <div className="text-[10px] font-normal text-slate-400">WB: {vl.weighbridgeOperator}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => setPrintWeighTarget(vl)}
                          className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                        >
                          <Printer className="w-3 h-3" /> Print Weighbridge Slip
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setWeighOutTarget(vl);
                              setWeighOutForm({
                                grossWeightKg: vl.grossWeightKg,
                                tareWeightKg: vl.tareWeightKg ?? '',
                                weighbridgeOperator: vl.weighbridgeOperator || '',
                                securitySignOffBy: vl.securitySignOffBy || '',
                                qaSignOffStatus: vl.qaSignOffStatus || 'PENDING',
                                qaSignOffBy: vl.qaSignOffBy || '',
                                poInvoiceEwayNo: vl.poInvoiceEwayNo || vl.linkedRefNo || '',
                                gatePassRef: vl.gatePassRef || '',
                                materialDescription: vl.materialDescription || '',
                              });
                            }}
                            className="px-2 py-1 text-[11px] font-semibold border border-[#0A6ED1] text-[#0A6ED1] rounded whitespace-nowrap shrink-0"
                          >
                            Weigh / Update
                          </button>
                        )}
                        {canEdit && vl.status !== 'EXITED' && (
                          <button
                            type="button"
                            onClick={() => exitVehicle(vl.id)}
                            className="px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded whitespace-nowrap shrink-0"
                          >
                            Log Gate Exit
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {showVisitorModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Issue Visitor Photo Gate Pass</h3>
              <button type="button" onClick={() => { stopCamera(); setShowVisitorModal(false); }} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div><label className="block font-semibold mb-1">Visitor Name *</label><input value={visitorForm.visitorName} onChange={(e) => setVisitorForm({ ...visitorForm, visitorName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Mobile Number</label><input value={visitorForm.mobile} onChange={(e) => setVisitorForm({ ...visitorForm, mobile: e.target.value })} placeholder="+91 ..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                <div><label className="block font-semibold mb-1">Company / Organisation *</label><input value={visitorForm.company} onChange={(e) => setVisitorForm({ ...visitorForm, company: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Purpose of Visit</label><input value={visitorForm.purpose} onChange={(e) => setVisitorForm({ ...visitorForm, purpose: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Host Employee *</label><input value={visitorForm.hostEmployee} onChange={(e) => setVisitorForm({ ...visitorForm, hostEmployee: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div><label className="block font-semibold mb-1">Host Department</label><input value={visitorForm.hostDepartment} onChange={(e) => setVisitorForm({ ...visitorForm, hostDepartment: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
                <div>
                  <label className="block font-semibold mb-1">ID Proof Type</label>
                  <select value={visitorForm.idProofType} onChange={(e) => setVisitorForm({ ...visitorForm, idProofType: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                    <option value="Aadhaar / Gov ID">Aadhaar / Gov ID</option>
                    <option value="PAN Card">PAN Card</option>
                    <option value="Driving License">Driving License</option>
                    <option value="Passport">Passport</option>
                    <option value="Company ID">Company ID</option>
                  </select>
                </div>
                <div><label className="block font-semibold mb-1">ID Proof Number</label><input value={visitorForm.idProofNumber} onChange={(e) => setVisitorForm({ ...visitorForm, idProofNumber: e.target.value })} placeholder="Last 4 digits / Ref" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
                <div className="sm:col-span-2"><label className="block font-semibold mb-1">Electronic / Asset Carry-in List</label><input value={visitorForm.carryInAssets} onChange={(e) => setVisitorForm({ ...visitorForm, carryInAssets: e.target.value })} placeholder="e.g., Laptop (Serial #), Mobile, Tool Kit" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              </div>

              {/* Photo Capture / Upload Panel */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-md p-3 flex flex-col items-center justify-between gap-2 bg-slate-50 dark:bg-slate-950/60">
                <div className="text-[11px] font-bold uppercase text-slate-500">Visitor Photo</div>
                <div className="w-full aspect-[4/3] bg-slate-200 dark:bg-slate-800 rounded overflow-hidden flex items-center justify-center">
                  {cameraActive ? (
                    <video ref={videoRef} muted playsInline className="w-full h-full object-cover" />
                  ) : visitorForm.photoDataUrl ? (
                    <img src={visitorForm.photoDataUrl} alt="Visitor preview" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  ) : (
                    <Camera className="w-8 h-8 text-slate-400" />
                  )}
                </div>
                {cameraError && <div className="text-[10px] text-rose-600 text-center">{cameraError}</div>}
                <div className="w-full flex flex-col gap-1.5">
                  {cameraActive ? (
                    <button type="button" onClick={captureSnapshot} className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-emerald-600 text-white rounded">
                      <Camera className="w-3.5 h-3.5" /> Snap Photo
                    </button>
                  ) : (
                    <button type="button" onClick={() => void startCamera()} className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded">
                      <Camera className="w-3.5 h-3.5" /> Open Webcam
                    </button>
                  )}
                  <label className="w-full inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold border border-slate-300 dark:border-slate-700 rounded cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                    <Upload className="w-3.5 h-3.5" /> Upload Image
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handlePhotoUpload(e.target.files?.[0])} />
                  </label>
                  {visitorForm.photoDataUrl && (
                    <button type="button" onClick={() => setVisitorForm((f) => ({ ...f, photoDataUrl: '' }))} className="text-[10px] text-rose-600 hover:underline">
                      Clear Photo
                    </button>
                  )}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => { stopCamera(); setShowVisitorModal(false); }} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!visitorForm.visitorName.trim()) return;
                  createVisitorPass(visitorForm);
                  stopCamera();
                  setShowVisitorModal(false);
                  setTab('visitors');
                  setVisitorForm({
                    visitorName: '',
                    mobile: '',
                    company: '',
                    hostEmployee: '',
                    hostDepartment: 'Quality Assurance (QA)',
                    purpose: 'Vendor Quality Audit / Delivery',
                    idProofType: 'Aadhaar / Gov ID',
                    idProofNumber: '',
                    carryInAssets: '',
                    photoDataUrl: '',
                  });
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Issue Visitor Pass
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkout Host Sign-off Modal */}
      {checkoutTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-sm p-5 space-y-4 text-xs">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2.5">
              <h3 className="text-sm font-bold">Visitor Check-Out Sign-Off</h3>
              <button type="button" onClick={() => setCheckoutTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <div className="font-mono font-bold text-[#0A6ED1]">{checkoutTarget.passNo}</div>
              <div className="font-semibold text-slate-900 dark:text-white">{checkoutTarget.visitorName} ({checkoutTarget.company})</div>
              {checkoutTarget.carryInAssets && (
                <div className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">Verify Carry-In Assets: {checkoutTarget.carryInAssets}</div>
              )}
            </div>
            <div>
              <label className="block font-semibold mb-1">Host Sign-Off By *</label>
              <input value={hostSignOffInput} onChange={(e) => setHostSignOffInput(e.target.value)} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setCheckoutTarget(null)} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  checkoutVisitor(checkoutTarget.id, hostSignOffInput);
                  setCheckoutTarget(null);
                }}
                className="px-3.5 py-1.5 font-semibold bg-emerald-600 text-white rounded"
              >
                Confirm Check-Out
              </button>
            </div>
          </div>
        </div>
      )}

      {showVehicleModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Log Vehicle Entry & Weighbridge Slip</h3>
              <button type="button" onClick={() => setShowVehicleModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Vehicle Reg. No. *</label><input value={vehicleForm.vehicleNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div>
                <label className="block font-semibold mb-1">Movement Type</label>
                <select value={vehicleForm.movementType} onChange={(e) => setVehicleForm({ ...vehicleForm, movementType: e.target.value as 'INWARD' | 'OUTWARD' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="INWARD">INWARD (RM / Goods Receipt)</option>
                  <option value="OUTWARD">OUTWARD (FG / Scrap Dispatch)</option>
                </select>
              </div>
              <div><label className="block font-semibold mb-1">Transporter Name</label><input value={vehicleForm.transporterName} onChange={(e) => setVehicleForm({ ...vehicleForm, transporterName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Driver Name *</label><input value={vehicleForm.driverName} onChange={(e) => setVehicleForm({ ...vehicleForm, driverName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Driver License No.</label><input value={vehicleForm.driverLicenseNo} onChange={(e) => setVehicleForm({ ...vehicleForm, driverLicenseNo: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block font-semibold mb-1">Driver Mobile</label><input value={vehicleForm.driverMobile} onChange={(e) => setVehicleForm({ ...vehicleForm, driverMobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block font-semibold mb-1">Gate Entry / Exit Pass Ref</label><input value={vehicleForm.gatePassRef} onChange={(e) => setVehicleForm({ ...vehicleForm, gatePassRef: e.target.value })} placeholder="GP-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block font-semibold mb-1">PO / Invoice / E-Way Bill No.</label><input value={vehicleForm.poInvoiceEwayNo} onChange={(e) => setVehicleForm({ ...vehicleForm, poInvoiceEwayNo: e.target.value, linkedRefNo: e.target.value })} placeholder="PO-2026-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div className="sm:col-span-2"><label className="block font-semibold mb-1">Material / Product Description</label><input value={vehicleForm.materialDescription} onChange={(e) => setVehicleForm({ ...vehicleForm, materialDescription: e.target.value })} placeholder="e.g., API Drums / Finished Goods Cartons" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Gross Weight (KG)</label><input type="number" step="0.01" value={vehicleForm.grossWeightKg} onChange={(e) => setVehicleForm({ ...vehicleForm, grossWeightKg: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
              <div><label className="block font-semibold mb-1">Tare Weight (KG) — Optional at Entry</label><input type="number" step="0.01" value={vehicleForm.tareWeightKg} onChange={(e) => setVehicleForm({ ...vehicleForm, tareWeightKg: e.target.value })} placeholder="Capture at weigh-out" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
              <div className="sm:col-span-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded px-3 py-2 flex items-center justify-between">
                <span className="font-semibold text-slate-600 dark:text-slate-300">Auto-Calculated Net Weight (Gross − Tare)</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-data">
                  {vehicleForm.tareWeightKg !== ''
                    ? `${Math.max(0, sub4(vehicleForm.grossWeightKg, Number(vehicleForm.tareWeightKg) || 0)).toLocaleString('en-IN')} kg`
                    : 'Pending Tare Weighment'}
                </span>
              </div>
              <div><label className="block font-semibold mb-1">Weighbridge Operator</label><input value={vehicleForm.weighbridgeOperator} onChange={(e) => setVehicleForm({ ...vehicleForm, weighbridgeOperator: e.target.value })} placeholder="Auto-filled with current user" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">Security / QA Sign-Off</label>
                <select value={vehicleForm.qaSignOffStatus} onChange={(e) => setVehicleForm({ ...vehicleForm, qaSignOffStatus: e.target.value as 'PENDING' | 'APPROVED' | 'REJECTED' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="PENDING">PENDING</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowVehicleModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!vehicleForm.driverName.trim()) return;
                  const tareNum = vehicleForm.tareWeightKg === '' ? undefined : Number(vehicleForm.tareWeightKg);
                  createVehicleLog({
                    vehicleNumber: vehicleForm.vehicleNumber,
                    transporterName: vehicleForm.transporterName || undefined,
                    driverName: vehicleForm.driverName,
                    driverLicenseNo: vehicleForm.driverLicenseNo || undefined,
                    driverMobile: vehicleForm.driverMobile || undefined,
                    movementType: vehicleForm.movementType,
                    linkedRefNo: vehicleForm.poInvoiceEwayNo || vehicleForm.linkedRefNo,
                    gatePassRef: vehicleForm.gatePassRef || undefined,
                    poInvoiceEwayNo: vehicleForm.poInvoiceEwayNo || undefined,
                    materialDescription: vehicleForm.materialDescription || undefined,
                    grossWeightKg: Number(vehicleForm.grossWeightKg) || 0,
                    tareWeightKg: tareNum,
                    netWeightKg: tareNum !== undefined ? Math.max(0, sub4(vehicleForm.grossWeightKg, tareNum)) : undefined,
                    weighbridgeOperator: vehicleForm.weighbridgeOperator || undefined,
                    qaSignOffStatus: vehicleForm.qaSignOffStatus,
                  });
                  setShowVehicleModal(false);
                  setTab('vehicles');
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Record Weighbridge Entry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Weigh-Out / Update Weighbridge Slip */}
      {weighOutTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-lg p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <div>
                <h3 className="text-sm font-bold">Weigh-Out & Sign-Off ({weighOutTarget.slipNo || weighOutTarget.logNo})</h3>
                <div className="text-[11px] font-mono text-slate-500">{weighOutTarget.vehicleNumber} · {weighOutTarget.driverName}</div>
              </div>
              <button type="button" onClick={() => setWeighOutTarget(null)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><label className="block font-semibold mb-1">Gross Weight (KG)</label><input type="number" step="0.01" value={weighOutForm.grossWeightKg} onChange={(e) => setWeighOutForm({ ...weighOutForm, grossWeightKg: Number(e.target.value) })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
              <div><label className="block font-semibold mb-1">Tare Weight (KG)</label><input type="number" step="0.01" value={weighOutForm.tareWeightKg} onChange={(e) => setWeighOutForm({ ...weighOutForm, tareWeightKg: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 tabular-data" /></div>
              <div className="col-span-2 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded px-3 py-2 flex items-center justify-between">
                <span className="font-semibold">Net Weight (Gross − Tare)</span>
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-data">
                  {weighOutForm.tareWeightKg !== ''
                    ? `${Math.max(0, sub4(weighOutForm.grossWeightKg, Number(weighOutForm.tareWeightKg) || 0)).toLocaleString('en-IN')} kg`
                    : '—'}
                </span>
              </div>
              <div><label className="block font-semibold mb-1">Gate Pass Ref</label><input value={weighOutForm.gatePassRef} onChange={(e) => setWeighOutForm({ ...weighOutForm, gatePassRef: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div><label className="block font-semibold mb-1">PO / Invoice / E-Way No.</label><input value={weighOutForm.poInvoiceEwayNo} onChange={(e) => setWeighOutForm({ ...weighOutForm, poInvoiceEwayNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" /></div>
              <div className="col-span-2"><label className="block font-semibold mb-1">Material Description</label><input value={weighOutForm.materialDescription} onChange={(e) => setWeighOutForm({ ...weighOutForm, materialDescription: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div><label className="block font-semibold mb-1">Weighbridge Operator</label><input value={weighOutForm.weighbridgeOperator} onChange={(e) => setWeighOutForm({ ...weighOutForm, weighbridgeOperator: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" /></div>
              <div>
                <label className="block font-semibold mb-1">QA Sign-Off Status</label>
                <select value={weighOutForm.qaSignOffStatus} onChange={(e) => setWeighOutForm({ ...weighOutForm, qaSignOffStatus: e.target.value as 'PENDING' | 'APPROVED' | 'REJECTED' })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950">
                  <option value="PENDING">PENDING</option>
                  <option value="APPROVED">APPROVED</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setWeighOutTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={async () => {
                  await updateVehicleWeighbridge({
                    logId: weighOutTarget.id,
                    grossWeightKg: Number(weighOutForm.grossWeightKg) || 0,
                    tareWeightKg: weighOutForm.tareWeightKg === '' ? undefined : Number(weighOutForm.tareWeightKg),
                    weighbridgeOperator: weighOutForm.weighbridgeOperator || undefined,
                    securitySignOffBy: weighOutForm.securitySignOffBy || undefined,
                    qaSignOffStatus: weighOutForm.qaSignOffStatus,
                    qaSignOffBy: weighOutForm.qaSignOffBy || undefined,
                    poInvoiceEwayNo: weighOutForm.poInvoiceEwayNo || undefined,
                    gatePassRef: weighOutForm.gatePassRef || undefined,
                    materialDescription: weighOutForm.materialDescription || undefined,
                  });
                  setWeighOutTarget(null);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Save Weighbridge Update
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Create RGP / NRGP / Compliance Gate Pass */}
      {showGpModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-3">
              <h3 className="text-sm font-bold">Create Material Gate Pass (RGP / NRGP / Compliance)</h3>
              <button type="button" onClick={() => setShowGpModal(false)} className="text-slate-400"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">Pass Type</label>
                <select
                  value={gpForm.passType}
                  onChange={(e) => {
                    const pt = e.target.value as NonNullable<MaterialGatePass['passType']>;
                    const dir: MaterialGatePass['direction'] = 'OUTWARD_DISPATCH';
                    setGpForm({ ...gpForm, passType: pt, direction: dir });
                  }}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                >
                  <option value="RGP">RGP (Returnable Gate Pass)</option>
                  <option value="NRGP">NRGP (Non-Returnable Gate Pass)</option>
                  <option value="SCRAP">SCRAP Removal</option>
                  <option value="JOB_WORK">JOB WORK Dispatch</option>
                  <option value="VISITOR">Visitor / Sample Pass</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Linked Ref (PO / SO / WO)</label>
                <input value={gpForm.linkedDocNo} onChange={(e) => setGpForm({ ...gpForm, linkedDocNo: e.target.value })} placeholder="PO-2026-..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Party / Vendor / Customer *</label>
                <input value={gpForm.partyName} onChange={(e) => setGpForm({ ...gpForm, partyName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Qty Summary *</label>
                <input value={gpForm.qtyText} onChange={(e) => setGpForm({ ...gpForm, qtyText: e.target.value })} placeholder="e.g., 2 Drums / 100 KG" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Material Description *</label>
                <input value={gpForm.materialSummary} onChange={(e) => setGpForm({ ...gpForm, materialSummary: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">E-Way Bill No.</label>
                <input value={gpForm.ewayBillNo} onChange={(e) => setGpForm({ ...gpForm, ewayBillNo: e.target.value })} placeholder="271000..." className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">E-Way Valid Until</label>
                <input type="date" value={gpForm.ewayBillValidUntil} onChange={(e) => setGpForm({ ...gpForm, ewayBillValidUntil: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Transporter Name</label>
                <input value={gpForm.transporterName} onChange={(e) => setGpForm({ ...gpForm, transporterName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Transporter GSTIN</label>
                <input value={gpForm.transporterGstin} onChange={(e) => setGpForm({ ...gpForm, transporterGstin: e.target.value.toUpperCase() })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">LR / Docket No.</label>
                <input value={gpForm.lrDocketNo} onChange={(e) => setGpForm({ ...gpForm, lrDocketNo: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Vehicle No.</label>
                <input value={gpForm.vehicleNumber} onChange={(e) => setGpForm({ ...gpForm, vehicleNumber: e.target.value.toUpperCase() })} placeholder="MH-12-AB-1234" className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Driver Name</label>
                <input value={gpForm.driverName} onChange={(e) => setGpForm({ ...gpForm, driverName: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
              </div>
              <div>
                <label className="block font-semibold mb-1">Driver Mobile</label>
                <input value={gpForm.driverMobile} onChange={(e) => setGpForm({ ...gpForm, driverMobile: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
              </div>
              {!isFieldHidden('sealNumber') && (
                <div>
                  <label className="block font-semibold mb-1">Container / Lock Seal No.</label>
                  <input value={gpForm.sealNumber} onChange={(e) => setGpForm({ ...gpForm, sealNumber: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono" />
                </div>
              )}
              {gpForm.passType === 'RGP' && (
                <div>
                  <label className="block font-semibold mb-1">Expected Return Date</label>
                  <input type="date" value={gpForm.returnDueDate} onChange={(e) => setGpForm({ ...gpForm, returnDueDate: e.target.value })} className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950" />
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowGpModal(false)} className="px-3 py-1.5 text-xs border border-slate-300 dark:border-slate-700 rounded">Cancel</button>
              <button
                type="button"
                onClick={() => {
                  if (!gpForm.partyName.trim() || !gpForm.materialSummary.trim()) return;
                  createMaterialGatePass(gpForm);
                  setShowGpModal(false);
                }}
                className="px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Issue Gate Pass
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Printable Gate Pass Slip with Real Scannable QR */}
      {printTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="relative bg-white text-slate-900 border border-slate-300 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-5 print:border-0 print:shadow-none print:max-w-full">
            {isGuestMode && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden select-none"
              >
                <span className="-rotate-35 text-7xl font-black tracking-[0.28em] text-rose-600/20 border-4 border-rose-600/20 px-8 py-2 rounded-lg">
                  DEMO
                </span>
              </div>
            )}
            <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-4">
              <div>
                <div className="text-xs font-mono font-bold text-[#0A6ED1]">{activeOrganisation?.organisation_id ?? activeOrgId}</div>
                <h3 className="text-lg font-bold">{activeOrganisation?.name ?? 'Enterprise Plant'}</h3>
                <div className="text-[11px] text-slate-600">
                  {activeOrganisation?.city ? `${activeOrganisation.city} · ` : ''}
                  {activeOrganisation?.gstin ? `GSTIN: ${activeOrganisation.gstin}` : 'Security Gate Compliance Slip'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 border border-slate-900 inline-block">
                  {printTarget.passType || 'GATE PASS'} — {printTarget.status.replace(/_/g, ' ')}
                </div>
                <div className="font-mono text-sm font-bold mt-1">{printTarget.gatePassNo}</div>
                <div className="text-[11px] text-slate-500">{printTarget.direction.replace(/_/g, ' ')}</div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs items-start">
              <div className="sm:col-span-2 grid grid-cols-2 gap-x-4 gap-y-2">
                <div><span className="text-slate-500 block text-[10px] uppercase">Party / Consignee</span><strong>{printTarget.partyName}</strong></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Linked Reference</span><span className="font-mono">{printTarget.linkedDocNo || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">E-Way Bill No.</span><span className="font-mono font-semibold">{printTarget.ewayBillNo || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Valid Until</span><span className="font-mono">{printTarget.ewayBillValidUntil || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Transporter</span><span>{printTarget.transporterName || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Transporter GSTIN</span><span className="font-mono">{printTarget.transporterGstin || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">LR / Docket No.</span><span className="font-mono">{printTarget.lrDocketNo || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Vehicle No.</span><span className="font-mono font-bold">{printTarget.vehicleNumber || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Driver</span><span>{printTarget.driverName || '—'} {printTarget.driverMobile ? `(${printTarget.driverMobile})` : ''}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Seal No.</span><span className="font-mono">{printTarget.sealNumber || '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Check-Out / Return</span><span className="font-mono text-[10px]">{printTarget.securityCheckOutAt ? new Date(printTarget.securityCheckOutAt).toLocaleString() : '—'}</span></div>
                <div><span className="text-slate-500 block text-[10px] uppercase">Returned At</span><span className="font-mono text-[10px]">{printTarget.securityReturnAt ? new Date(printTarget.securityReturnAt).toLocaleString() : (printTarget.returnDueDate ? `Due ${printTarget.returnDueDate}` : '—')}</span></div>
              </div>
              <div className="flex flex-col items-center justify-center border border-slate-300 rounded p-3">
                <QrCodeSvg value={`${printTarget.gatePassNo}|${activeOrgId}|${printTarget.ewayBillNo || 'NA'}|${printTarget.status}`} size={108} />
                <div className="text-[10px] font-mono text-slate-600 mt-2 text-center break-all">
                  {printTarget.gatePassNo} · {activeOrgId}
                </div>
              </div>
            </div>

            <div className="border border-slate-300 rounded overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-[10px] uppercase text-slate-600">
                    <th className="py-2 px-3">Material Description</th>
                    <th className="py-2 px-3 text-right">Quantity</th>
                  </tr>
                </thead>
                <tbody>
                  {printTarget.lineItems && printTarget.lineItems.length > 0 ? (
                    printTarget.lineItems.map((li, idx) => (
                      <tr key={idx} className="border-t border-slate-200">
                        <td className="py-2 px-3">{li.description}</td>
                        <td className="py-2 px-3 text-right font-mono">{li.qty} {li.uom}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td className="py-2 px-3">{printTarget.materialSummary}</td>
                      <td className="py-2 px-3 text-right font-mono font-semibold">{printTarget.qtyText}</td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-8 text-[11px] text-center">
              <div className="border-t border-slate-400 pt-1">Prepared By</div>
              <div className="border-t border-slate-400 pt-1">Authorised Approver</div>
              <div className="border-t border-slate-400 pt-1">Security Officer Sign &amp; Stamp</div>
            </div>

            <div className="flex justify-end gap-2 print:hidden pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setPrintTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Gate Pass Slip
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal: A6 / Thermal Compatible Printable Photo Visitor Slip */}
      {printVisitorTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
          <div className="relative bg-white text-slate-900 border-2 border-slate-800 rounded-md w-full max-w-md max-h-[94vh] overflow-y-auto p-5 space-y-3 text-xs print:border print:shadow-none print:max-w-[105mm]">
            {isGuestMode && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden select-none"
              >
                <span className="-rotate-35 text-6xl font-black tracking-[0.25em] text-rose-600/20 border-4 border-rose-600/20 px-6 py-1.5 rounded-lg">
                  DEMO
                </span>
              </div>
            )}
            <div className="text-center border-b-2 border-slate-900 pb-2.5">
              <div className="text-[10px] font-mono font-bold text-[#0A6ED1]">{activeOrganisation?.organisation_id ?? activeOrgId}</div>
              <h3 className="text-base font-bold uppercase tracking-tight">{activeOrganisation?.name ?? 'Enterprise Plant'}</h3>
              <div className="text-[10px] font-bold tracking-widest uppercase text-slate-700 mt-0.5">
                Visitor Entry Pass (A6 / Thermal)
              </div>
            </div>

            <div className="flex items-start gap-3">
              <div className="w-24 h-28 border border-slate-400 rounded overflow-hidden bg-slate-100 flex items-center justify-center shrink-0">
                {printVisitorTarget.photoDataUrl ? (
                  <img src={printVisitorTarget.photoDataUrl} alt={printVisitorTarget.visitorName} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[10px] text-slate-400 text-center px-1">No Photo</span>
                )}
              </div>
              <div className="flex-1 space-y-1 text-[11px] min-w-0">
                <div className="font-mono font-bold text-sm text-[#0A6ED1]">{printVisitorTarget.passNo}</div>
                <div><span className="text-slate-500">Name:</span> <strong>{printVisitorTarget.visitorName}</strong></div>
                <div><span className="text-slate-500">Company:</span> {printVisitorTarget.company}</div>
                {printVisitorTarget.mobile && <div><span className="text-slate-500">Mobile:</span> <span className="font-mono">{printVisitorTarget.mobile}</span></div>}
                <div><span className="text-slate-500">ID Proof:</span> {printVisitorTarget.idProofType || 'Gov ID'} {printVisitorTarget.idProofNumber ? `(${printVisitorTarget.idProofNumber})` : ''}</div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 border-y border-slate-300 py-2.5 items-center">
              <div className="col-span-2 space-y-1 text-[11px]">
                <div><span className="text-slate-500">Host:</span> <strong>{printVisitorTarget.hostEmployee}</strong></div>
                {printVisitorTarget.hostDepartment && <div><span className="text-slate-500">Dept:</span> {printVisitorTarget.hostDepartment}</div>}
                <div><span className="text-slate-500">Purpose:</span> {printVisitorTarget.purpose}</div>
                <div><span className="text-slate-500">In-Time:</span> <span className="font-mono">{new Date(printVisitorTarget.checkInTime).toLocaleString()}</span></div>
                {printVisitorTarget.carryInAssets && (
                  <div><span className="text-slate-500">Assets:</span> {printVisitorTarget.carryInAssets}</div>
                )}
              </div>
              <div className="flex flex-col items-center">
                <QrCodeSvg value={`${printVisitorTarget.passNo}|${activeOrgId}|${printVisitorTarget.visitorName}|${printVisitorTarget.status}`} size={72} />
                <span className="text-[9px] font-mono text-slate-500 mt-0.5">{printVisitorTarget.status}</span>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded p-2 text-[9.5px] text-slate-700 leading-snug">
              <strong>Safety / GMP / Security Rules:</strong> Display this badge visibly at all times. Photography in production/QC zones is prohibited. Escort required in GMP areas. Return this slip at the main gate on exit for checkout validation.
            </div>

            <div className="grid grid-cols-3 gap-3 pt-6 text-[10px] text-center">
              <div className="border-t border-slate-500 pt-1">Visitor Sign</div>
              <div className="border-t border-slate-500 pt-1">Security ({printVisitorTarget.securityOfficer?.split(' ')[0] || 'Gate'})</div>
              <div className="border-t border-slate-500 pt-1">Host ({printVisitorTarget.hostSignOffBy?.split(' ')[0] || 'Sign'})</div>
            </div>

            <div className="flex justify-end gap-2 print:hidden pt-2 border-t border-slate-200">
              <button type="button" onClick={() => setPrintVisitorTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                Close
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
              >
                <Printer className="w-3.5 h-3.5" /> Print Visitor Slip
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Printable Weighbridge Slip (A4 / Half-Page Thermal / Laser Ready) */}
      {printWeighTarget && (() => {
        const slipId = printWeighTarget.slipNo || printWeighTarget.logNo;
        const netKg =
          printWeighTarget.netWeightKg !== undefined
            ? printWeighTarget.netWeightKg
            : printWeighTarget.tareWeightKg !== undefined
            ? Math.max(0, sub4(printWeighTarget.grossWeightKg, printWeighTarget.tareWeightKg))
            : undefined;
        return (
          <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 print:static print:bg-white print:p-0">
            <div className="relative bg-white text-slate-900 border-2 border-slate-800 rounded-md w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4 print:border print:shadow-none print:max-w-full">
              {isGuestMode && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center overflow-hidden select-none"
                >
                  <span className="-rotate-35 text-7xl font-black tracking-[0.28em] text-rose-600/20 border-4 border-rose-600/20 px-8 py-2 rounded-lg">
                    DEMO
                  </span>
                </div>
              )}
              <div className="flex items-start justify-between gap-4 border-b-2 border-slate-900 pb-3">
                <div>
                  <div className="text-xs font-mono font-bold text-[#0A6ED1]">{activeOrganisation?.organisation_id ?? activeOrgId}</div>
                  <h3 className="text-lg font-bold">{activeOrganisation?.name ?? 'Enterprise Plant'}</h3>
                  <div className="text-[11px] text-slate-600">
                    {activeOrganisation?.city ? `${activeOrganisation.city} · ` : ''}
                    {activeOrganisation?.gstin ? `GSTIN: ${activeOrganisation.gstin} · ` : ''}
                    Electronic Weighbridge Slip ({printWeighTarget.movementType})
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs font-bold uppercase tracking-wider px-2 py-0.5 border border-slate-900 inline-block">
                    WEIGHBRIDGE SLIP
                  </div>
                  <div className="font-mono text-sm font-bold mt-1">{slipId}</div>
                  <div className="text-[10px] font-mono text-slate-500">Log: {printWeighTarget.logNo} · {printWeighTarget.status}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs items-start">
                <div className="sm:col-span-2 grid grid-cols-2 gap-x-4 gap-y-2">
                  <div><span className="text-slate-500 block text-[10px] uppercase">Vehicle Reg. No.</span><span className="font-mono font-bold text-sm">{printWeighTarget.vehicleNumber}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">Movement Type</span><strong>{printWeighTarget.movementType}</strong></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">Transporter</span><span>{printWeighTarget.transporterName || '—'}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">Driver & Contact</span><span>{printWeighTarget.driverName}{printWeighTarget.driverMobile ? ` (${printWeighTarget.driverMobile})` : ''}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">Driver License No.</span><span className="font-mono">{printWeighTarget.driverLicenseNo || '—'}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">Gate Pass Ref</span><span className="font-mono">{printWeighTarget.gatePassRef || '—'}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">PO / Invoice / E-Way</span><span className="font-mono">{printWeighTarget.poInvoiceEwayNo || printWeighTarget.linkedRefNo || '—'}</span></div>
                  <div><span className="text-slate-500 block text-[10px] uppercase">QA Sign-Off Status</span><strong>{printWeighTarget.qaSignOffStatus || 'PENDING'}{printWeighTarget.qaSignOffBy ? ` (${printWeighTarget.qaSignOffBy})` : ''}</strong></div>
                  <div className="col-span-2"><span className="text-slate-500 block text-[10px] uppercase">Material / Product Description</span><strong>{printWeighTarget.materialDescription || '—'}</strong></div>
                </div>
                <div className="flex flex-col items-center justify-center border border-slate-300 rounded p-3">
                  <QrCodeSvg value={`${slipId}|${printWeighTarget.vehicleNumber}|${activeOrgId}|NET:${netKg ?? 'PEND'}KG`} size={100} />
                  <div className="text-[9.5px] font-mono text-slate-600 mt-1.5 text-center break-all">
                    {slipId} · {printWeighTarget.vehicleNumber}
                  </div>
                </div>
              </div>

              <div className="border border-slate-400 rounded overflow-hidden">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-400 text-[10px] uppercase">
                      <th className="py-2 px-3 text-left">Weighment Parameter</th>
                      <th className="py-2 px-3 text-right">Weight (KG)</th>
                      <th className="py-2 px-3 text-left">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-300 tabular-data">
                    <tr>
                      <td className="py-2 px-3 font-semibold">Gross Weight</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{printWeighTarget.grossWeightKg.toLocaleString('en-IN')} kg</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{new Date(printWeighTarget.entryTime).toLocaleString()}</td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-semibold">Tare Weight</td>
                      <td className="py-2 px-3 text-right font-mono font-bold">{printWeighTarget.tareWeightKg !== undefined ? `${printWeighTarget.tareWeightKg.toLocaleString('en-IN')} kg` : 'Pending'}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{printWeighTarget.weighOutTime ? new Date(printWeighTarget.weighOutTime).toLocaleString() : '—'}</td>
                    </tr>
                    <tr className="bg-slate-50 font-bold text-sm">
                      <td className="py-2.5 px-3">Net Weight (Gross − Tare)</td>
                      <td className="py-2.5 px-3 text-right font-mono">{netKg !== undefined ? `${netKg.toLocaleString('en-IN')} kg` : 'Pending'}</td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">{printWeighTarget.exitTime ? `Exit: ${new Date(printWeighTarget.exitTime).toLocaleString()}` : 'Inside Premises'}</td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-3 gap-4 pt-8 text-[11px] text-center">
                <div className="border-t border-slate-600 pt-1.5">Driver Signature<div className="text-[10px] text-slate-500">{printWeighTarget.driverName}</div></div>
                <div className="border-t border-slate-600 pt-1.5">Weighbridge Operator<div className="text-[10px] text-slate-500">{printWeighTarget.weighbridgeOperator || 'Operator'}</div></div>
                <div className="border-t border-slate-600 pt-1.5">Security Officer<div className="text-[10px] text-slate-500">{printWeighTarget.securitySignOffBy || 'Gate Security'}</div></div>
              </div>

              <div className="flex justify-end gap-2 print:hidden pt-2 border-t border-slate-200">
                <button type="button" onClick={() => setPrintWeighTarget(null)} className="px-3 py-1.5 text-xs border border-slate-300 rounded">
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold bg-[#0A6ED1] text-white rounded"
                >
                  <Printer className="w-3.5 h-3.5" /> Print Weighbridge Slip
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
