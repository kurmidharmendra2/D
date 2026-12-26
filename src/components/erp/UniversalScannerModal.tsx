import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  ClipboardCheck,
  FileText,
  Flashlight,
  FlashlightOff,
  PackageCheck,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  ShieldAlert,
  Truck,
  Wrench,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type {
  BprRecord,
  CalibrationRecord,
  EquipmentAsset,
  GoodsReceiptNote,
  ModuleKey,
  PmMaintenanceSchedule,
  ProductionOrder,
  ScanDeviceType,
  ScanEntityType,
  SopDocument,
  StoreType,
  WarehouseStockBatch,
} from '../../types/erp';
import { STORE_TYPES } from '../../types/erp';
import { UniversalLabelPrintModal, type PrintableLabelData } from './UniversalLabelPrintModal';
import {
  WeighingBalanceCaptureBox,
  type VerifiedBalanceCapturePayload,
} from './WeighingBalanceCaptureBox';

export function detectScanDeviceType(): ScanDeviceType {
  if (typeof window === 'undefined') return 'DESKTOP';
  const ua = navigator.userAgent.toLowerCase();
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return 'TABLET';
  if (/mobi|iphone|ipod|android/i.test(ua) || window.innerWidth < 768) return 'MOBILE';
  return 'DESKTOP';
}

/**
 * Listens globally for Bluetooth/USB HID / Zebra / Honeywell handheld scanner
 * keyboard-wedge bursts (rapid character entry followed by Enter) without
 * requiring the user to open the camera modal.
 */
export function useHandheldWedgeListener(opts: {
  enabled: boolean;
  onScan: (code: string) => void;
}) {
  const { enabled, onScan } = opts;
  const bufferRef = useRef('');
  const lastKeyTimeRef = useRef(0);
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      // Never hijack typing inside editable forms/textareas/inputs (except explicit data-scan-input)
      const isScanInput = Boolean(target?.getAttribute?.('data-scan-input'));
      if (!isScanInput && (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable)) {
        return;
      }

      const now = Date.now();
      const delta = now - lastKeyTimeRef.current;
      lastKeyTimeRef.current = now;

      if (e.key === 'Enter') {
        const code = bufferRef.current.trim();
        bufferRef.current = '';
        if (code.length >= 4 && delta < 120) {
          e.preventDefault();
          onScanRef.current(code);
        }
        return;
      }

      if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
        if (delta > 80) {
          bufferRef.current = e.key;
        } else {
          bufferRef.current += e.key;
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled]);
}

interface ScanResolutionState {
  entityType: ScanEntityType;
  scannedCode: string;
  deviceType: ScanDeviceType;
  entity: unknown;
  guardrails: Record<string, boolean | number | null | undefined>;
  extras: Record<string, unknown>;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.QR_CODE,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.DATA_MATRIX,
];

export const UniversalScannerModal: React.FC<{
  open: boolean;
  onClose: () => void;
  preferredType?: ScanEntityType;
  initialCode?: string;
  initialDeviceType?: ScanDeviceType;
  onNavigateModule?: (mod: ModuleKey) => void;
}> = ({
  open,
  onClose,
  preferredType,
  initialCode,
  initialDeviceType,
  onNavigateModule,
}) => {
  const {
    activeOrganisation,
    industryProfile,
    can,
    isSuperSuperAdmin,
    activeOrgId,
    resolveScanCode,
    logScanAction,
    transferStockStore,
    dispenseMaterial,
    recordStockCount,
    createBreakdownTicket,
    notify,
  } = useErp();

  const showPotencyLodAr =
    activeOrganisation?.schemaConfig?.featureFlags?.showPotencyLodAr ?? industryProfile.showPotencyLodAr;
  const requireWeighingBalance = Boolean(
    activeOrganisation?.schemaConfig?.featureFlags?.requireWeighingBalance ??
      industryProfile.requireWeighingBalance
  );

  const [manualCode, setManualCode] = useState('');
  const [resolving, setResolving] = useState(false);
  const [scanError, setScanError] = useState<{ message: string; crossTenant?: boolean } | null>(null);
  const [resolution, setResolution] = useState<ScanResolutionState | null>(null);
  const [labelPreview, setLabelPreview] = useState<PrintableLabelData | null>(null);

  // Camera state
  const scannerRegionId = useRef(`erp-qr-reader-${Math.random().toString(36).slice(2, 8)}`).current;
  const qrInstanceRef = useRef<Html5Qrcode | null>(null);
  const mountedRef = useRef(true);
  const startSeqRef = useRef(0);
  const stopInFlightRef = useRef<Promise<void> | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameras, setCameras] = useState<Array<{ id: string; label: string }>>([]);
  const [selectedCameraIdx, setSelectedCameraIdx] = useState(0);
  const [torchOn, setTorchOn] = useState(false);
  const [torchSupported, setTorchSupported] = useState(false);
  const [autoStartCamera, setAutoStartCamera] = useState(() => {
    const dev = detectScanDeviceType();
    return dev === 'MOBILE' || dev === 'TABLET';
  });

  // Quick action inline forms
  const [actionPane, setActionPane] = useState<
    null | 'TRANSFER' | 'DISPENSE' | 'ADJUST' | 'BREAKDOWN' | 'SOPS'
  >(null);
  const [transferStore, setTransferStore] = useState<StoreType>('APPROVED_STORE');
  const [transferBin, setTransferBin] = useState('APP-A1-01');
  const [transferQty, setTransferQty] = useState('');
  const [dispenseQty, setDispenseQty] = useState('');
  const [dispensePo, setDispensePo] = useState('');
  const [scannerBalanceCapture, setScannerBalanceCapture] =
    useState<VerifiedBalanceCapturePayload | null>(null);
  const [scannerBalanceValid, setScannerBalanceValid] = useState(false);
  const [adjustQty, setAdjustQty] = useState('');
  const [breakdownIssue, setBreakdownIssue] = useState('');
  const [breakdownPriority, setBreakdownPriority] = useState<'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const stopCamera = useCallback(async () => {
    startSeqRef.current += 1;
    if (stopInFlightRef.current) {
      await stopInFlightRef.current;
      return;
    }
    const task = (async () => {
      const inst = qrInstanceRef.current;
      qrInstanceRef.current = null;
      if (inst) {
        try {
          if (inst.isScanning) await inst.stop();
        } catch {
          // Ignore stop errors when stream is already stopped or removed
        }
        try {
          const el = document.getElementById(scannerRegionId);
          if (el) inst.clear();
        } catch {
          // Ignore clear errors on detached DOM
        }
      }
      if (mountedRef.current) {
        setCameraActive(false);
        setTorchOn(false);
        setTorchSupported(false);
      }
    })();
    stopInFlightRef.current = task;
    try {
      await task;
    } finally {
      stopInFlightRef.current = null;
    }
  }, [scannerRegionId]);

  const performLookup = useCallback(
    async (rawCode: string, deviceOverride?: ScanDeviceType) => {
      const clean = rawCode.trim();
      if (!clean) return;
      await stopCamera();
      setResolving(true);
      setScanError(null);
      setActionPane(null);
      const dev = deviceOverride || initialDeviceType || detectScanDeviceType();
      try {
        const res = await resolveScanCode({
          code: clean,
          deviceType: dev,
          preferredType,
        });
        if (!res.ok) {
          setResolution(null);
          setScanError({
            message: res.error || 'Code not found.',
            crossTenant: res.crossTenant,
          });
          return;
        }
        setResolution({
          entityType: res.entityType || 'MATERIAL',
          scannedCode: clean,
          deviceType: dev,
          entity: res.entity,
          guardrails: res.guardrails || {},
          extras: res.extras || {},
        });
      } finally {
        setResolving(false);
      }
    },
    [stopCamera, resolveScanCode, preferredType, initialDeviceType]
  );

  const startCamera = useCallback(
    async (cameraIdOrFacing?: string) => {
      setCameraError(null);
      await stopCamera();
      const mySeq = ++startSeqRef.current;

      const hostEl = document.getElementById(scannerRegionId);
      if (!hostEl || !mountedRef.current) return;

      let inst: Html5Qrcode | null = null;
      try {
        const devices = await Html5Qrcode.getCameras().catch(() => []);
        if (mySeq !== startSeqRef.current || !mountedRef.current) return;
        if (devices.length > 0) setCameras(devices);

        if (!document.getElementById(scannerRegionId)) return;

        inst = new Html5Qrcode(scannerRegionId, {
          formatsToSupport: SUPPORTED_FORMATS,
          verbose: false,
        });
        qrInstanceRef.current = inst;

        const target: string | { facingMode: string } =
          cameraIdOrFacing ||
          (devices.length > 0
            ? devices[selectedCameraIdx]?.id || devices[0].id
            : { facingMode: 'environment' });

        await inst.start(
          target,
          { fps: 10, qrbox: { width: 220, height: 180 }, aspectRatio: 1.333 },
          (decodedText) => {
            if (mySeq !== startSeqRef.current || !mountedRef.current) return;
            void performLookup(decodedText, detectScanDeviceType());
          },
          () => {
            // Frame scan miss ignored silently
          }
        );

        // If modal closed or another start/stop happened while video.play() resolved, tear down cleanly
        if (mySeq !== startSeqRef.current || !mountedRef.current) {
          try {
            if (inst.isScanning) await inst.stop();
          } catch {
            // Ignore
          }
          try {
            if (document.getElementById(scannerRegionId)) inst.clear();
          } catch {
            // Ignore
          }
          if (qrInstanceRef.current === inst) qrInstanceRef.current = null;
          return;
        }

        setCameraActive(true);

        // Probe torch capability safely
        try {
          const caps = inst.getRunningTrackCapabilities?.() as { torch?: boolean } | undefined;
          setTorchSupported(Boolean(caps?.torch));
        } catch {
          setTorchSupported(false);
        }
      } catch (err) {
        if (inst && qrInstanceRef.current === inst) {
          qrInstanceRef.current = null;
        }
        // Suppress abort/interrupted play errors caused by closing the modal or switching cameras
        const msg = err instanceof Error ? err.message : String(err ?? '');
        if (
          mySeq !== startSeqRef.current ||
          !mountedRef.current ||
          /abort|interrupted|removed from the document/i.test(msg)
        ) {
          return;
        }
        setCameraActive(false);
        setCameraError(
          msg
            ? `Camera unavailable (${msg}). Use manual code entry or handheld scanner below.`
            : 'Camera access blocked. Use manual code entry or handheld scanner below.'
        );
      }
    },
    [stopCamera, scannerRegionId, selectedCameraIdx, performLookup]
  );

  const toggleTorch = async () => {
    const inst = qrInstanceRef.current;
    if (!inst || !cameraActive) return;
    try {
      const next = !torchOn;
      await inst.applyVideoConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      setTorchSupported(false);
    }
  };

  const switchCamera = async () => {
    if (cameras.length < 2) return;
    const nextIdx = (selectedCameraIdx + 1) % cameras.length;
    setSelectedCameraIdx(nextIdx);
    await startCamera(cameras[nextIdx].id);
  };

  // Lifecycle when modal opens/closes
  useEffect(() => {
    if (!open) {
      void stopCamera();
      setResolution(null);
      setScanError(null);
      setActionPane(null);
      setManualCode('');
      return;
    }
    if (initialCode) {
      setManualCode(initialCode);
      void performLookup(initialCode, initialDeviceType || 'HANDHELD_SCANNER');
    } else if (autoStartCamera) {
      const timer = setTimeout(() => void startCamera(), 150);
      return () => clearTimeout(timer);
    }
    return () => {
      void stopCamera();
    };
  }, [open, initialCode]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!open) return null;

  const resetToScanner = () => {
    setResolution(null);
    setScanError(null);
    setActionPane(null);
    setManualCode('');
    if (autoStartCamera) {
      setTimeout(() => void startCamera(), 120);
    }
  };

  const recordAction = async (label: string, entityId: string) => {
    if (!resolution) return;
    await logScanAction({
      deviceType: resolution.deviceType,
      entityType: resolution.entityType,
      entityId,
      scannedCode: resolution.scannedCode,
      actionTaken: label,
    });
  };

  const navigateAndLog = async (mod: ModuleKey, label: string, entityId: string) => {
    await recordAction(label, entityId);
    if (onNavigateModule) {
      onNavigateModule(mod);
      onClose();
    } else {
      notify(`Open ${mod.toUpperCase()} module to complete: ${label}`, 'info');
    }
  };

  // Entity-specific rendering
  const renderResolvedEntity = () => {
    if (!resolution) return null;
    const g = resolution.guardrails;

    if (resolution.entityType === 'MATERIAL') {
      const payload = resolution.entity as { batch: WarehouseStockBatch | null; grn: GoodsReceiptNote | null };
      const b = payload.batch;
      const grn = payload.grn;
      const idText = b?.batchNumber || grn?.batchNumber || grn?.grnNumber || resolution.scannedCode;
      const code = b?.materialCode || grn?.materialCode || '—';
      const title = b?.materialName || grn?.materialName || 'Material';
      const qcStatus =
        b?.qcStatus ||
        (grn?.status === 'QC_RELEASED'
          ? 'UNRESTRICTED_USE'
          : grn?.status === 'QC_REJECTED'
          ? 'REJECTED'
          : 'QUALITY_HOLD');
      const expDate = b?.expiryDate || grn?.expiryDate || '—';
      const qty = b?.qty ?? grn?.qtyReceived ?? 0;
      const uom = b?.uom || grn?.uom || '';
      const hasDanger = Boolean(g.isRejected || g.isExpired);
      const hasWarn = Boolean(g.isQuarantined || g.isRetestDue);

      return (
        <div className="space-y-3 text-xs">
          {(hasDanger || hasWarn) && (
            <div
              className={`p-2.5 rounded border flex items-start gap-2 font-medium ${
                hasDanger
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {g.isExpired && <div><strong>EXPIRED:</strong> Material expiry date ({expDate}) has passed. Block operational use.</div>}
                {g.isRejected && <div><strong>REJECTED / BLOCKED:</strong> QC status is {qcStatus}. Do not issue to production.</div>}
                {g.isQuarantined && !g.isRejected && <div><strong>QUARANTINE HOLD:</strong> Awaiting QA release before dispensing or production use.</div>}
                {g.isRetestDue && !g.isExpired && <div><strong>RETEST / EXPIRY SOON:</strong> {String(g.daysToExp)} day(s) remaining before expiry.</div>}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3">
            <div><span className="text-[10px] uppercase text-slate-500 block">SKU / Material Code</span><strong className="font-mono">{code}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Batch / Lot No.</span><strong className="font-mono">{idText}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">QC Status</span><strong className={hasDanger ? 'text-rose-600' : hasWarn ? 'text-amber-600' : 'text-emerald-600'}>{qcStatus.replace(/_/g, ' ')}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">On-Hand Stock</span><strong>{qty.toLocaleString('en-IN')} {uom}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Bin / Store</span><strong className="font-mono">{b?.binLocation || grn?.binLocation || '—'}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Expiry / Retest</span><strong className="font-mono">{expDate}</strong></div>
            {showPotencyLodAr && b?.potencyPct !== undefined && (
              <div><span className="text-[10px] uppercase text-slate-500 block">Potency (%)</span><strong className="font-mono">{b.potencyPct}%</strong></div>
            )}
            {showPotencyLodAr && b?.lodPct !== undefined && (
              <div><span className="text-[10px] uppercase text-slate-500 block">LOD (%)</span><strong className="font-mono">{b.lodPct}%</strong></div>
            )}
            {showPotencyLodAr && (b?.arNumber || grn?.arNumber) && (
              <div><span className="text-[10px] uppercase text-slate-500 block">AR Number</span><strong className="font-mono">{b?.arNumber || grn?.arNumber}</strong></div>
            )}
          </div>

          {/* Privilege-Gated Quick Actions */}
          <div className="flex flex-wrap gap-2">
            {b && (isSuperSuperAdmin || can('wm', 'edit')) && (
              <button
                type="button"
                onClick={() => {
                  setTransferQty(String(b.qty));
                  setTransferBin(b.binLocation);
                  setActionPane('TRANSFER');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Stock Movement / Bin Transfer
              </button>
            )}
            {b && (isSuperSuperAdmin || can('wm', 'edit')) && !hasDanger && !g.isQuarantined && (
              <button
                type="button"
                onClick={() => {
                  setDispenseQty('');
                  setDispensePo('');
                  setActionPane('DISPENSE');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <PackageCheck className="w-3.5 h-3.5" /> Dispensing / Issue to Production
              </button>
            )}
            {(isSuperSuperAdmin || can('qm', 'view') || can('qm', 'add')) && (
              <button
                type="button"
                onClick={() => void navigateAndLog('qm', `Opened QC Sample Log for ${idText}`, idText)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
              >
                <ClipboardCheck className="w-3.5 h-3.5" /> QC Sample Log
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void recordAction(`Printed material status label for ${idText}`, idText);
                setLabelPreview({
                  entityType: 'MATERIAL',
                  code,
                  title,
                  batchOrAssetId: idText,
                  status: qcStatus,
                  location: b?.binLocation || grn?.binLocation,
                  secondaryRef: showPotencyLodAr && (b?.arNumber || grn?.arNumber) ? `AR: ${b?.arNumber || grn?.arNumber}` : grn?.grnNumber,
                  dates: [
                    ...(b?.mfgDate ? [{ label: 'MFG', value: b.mfgDate }] : []),
                    { label: 'EXP', value: expDate },
                  ],
                  metrics: [
                    { label: 'Qty', value: `${qty} ${uom}` },
                    ...(showPotencyLodAr && b?.potencyPct !== undefined ? [{ label: 'Potency', value: `${b.potencyPct}%` }] : []),
                  ],
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
            >
              <Printer className="w-3.5 h-3.5" /> Reprint Status Label
            </button>
          </div>

          {actionPane === 'TRANSFER' && b && (
            <div className="p-3 rounded border border-sky-200 dark:border-sky-800 bg-sky-50/50 dark:bg-sky-950/30 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white">Quick Bin / Store Transfer</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <select
                  value={transferStore}
                  onChange={(e) => setTransferStore(e.target.value as StoreType)}
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                >
                  {STORE_TYPES.map((s) => (
                    <option key={s.key} value={s.key}>{s.label}</option>
                  ))}
                </select>
                <input
                  value={transferBin}
                  onChange={(e) => setTransferBin(e.target.value)}
                  placeholder="Target Bin"
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono"
                />
                <input
                  type="number"
                  value={transferQty}
                  onChange={(e) => setTransferQty(e.target.value)}
                  placeholder="Qty"
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                />
              </div>
              <button
                type="button"
                onClick={async () => {
                  const q = Number(transferQty);
                  if (!q || q <= 0 || !transferBin.trim()) {
                    notify('Enter valid target bin and quantity.', 'error');
                    return;
                  }
                  const res = await transferStockStore({
                    batchId: b.id,
                    toStore: transferStore,
                    toBin: transferBin.trim(),
                    qty: q,
                    reason: `Scanner quick bin transfer (${resolution.deviceType})`,
                  });
                  if (res) {
                    await recordAction(`Transferred ${q} ${b.uom} to ${transferStore}/${transferBin}`, b.batchNumber);
                    setActionPane(null);
                  }
                }}
                className="px-3 py-1.5 rounded bg-[#0A6ED1] text-white font-semibold"
              >
                Confirm Transfer
              </button>
            </div>
          )}

          {actionPane === 'DISPENSE' && b && (
            <div className="p-3 rounded border border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white">
                Quick Dispense / Issue to Production{requireWeighingBalance ? ' (Balance Enforced)' : ''}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="number"
                  step="0.001"
                  value={dispenseQty}
                  onChange={(e) => setDispenseQty(e.target.value)}
                  placeholder={
                    requireWeighingBalance
                      ? `Target Required Qty (max ${b.qty})`
                      : `Qty to Issue (max ${b.qty})`
                  }
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
                />
                <input
                  value={dispensePo}
                  onChange={(e) => setDispensePo(e.target.value)}
                  placeholder="Production Order No."
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded font-mono"
                />
              </div>
              {requireWeighingBalance && (
                <WeighingBalanceCaptureBox
                  key={b.id}
                  materialUom={b.uom}
                  targetQty={Number(dispenseQty) || 0}
                  maxAvailableQty={b.qty}
                  onCaptureChange={(payload, valid) => {
                    setScannerBalanceCapture(payload);
                    setScannerBalanceValid(valid);
                  }}
                />
              )}
              <button
                type="button"
                disabled={requireWeighingBalance && (!scannerBalanceValid || !scannerBalanceCapture)}
                onClick={async () => {
                  if (!dispensePo.trim()) {
                    notify('Enter a valid Production Order No.', 'error');
                    return;
                  }
                  if (requireWeighingBalance) {
                    if (!scannerBalanceCapture || !scannerBalanceValid) {
                      notify('Capture a calibrated, within-tolerance stable weight from the balance.', 'error');
                      return;
                    }
                    const res = await dispenseMaterial(b.id, scannerBalanceCapture.netWeight, dispensePo.trim(), {
                      balanceId: scannerBalanceCapture.balanceId,
                      rawBalanceReading: scannerBalanceCapture.rawBalanceReading,
                      rawBalanceUnit: scannerBalanceCapture.rawBalanceUnit,
                      grossWeight: scannerBalanceCapture.grossWeight,
                      tareWeight: scannerBalanceCapture.tareWeight,
                      netWeight: scannerBalanceCapture.netWeight,
                      targetWeight: scannerBalanceCapture.targetWeight,
                      toleranceValue: scannerBalanceCapture.toleranceValue,
                      captureMode: scannerBalanceCapture.captureMode,
                    });
                    if (res) {
                      await recordAction(
                        `Dispensed ${scannerBalanceCapture.netWeight} ${b.uom} via ${scannerBalanceCapture.balanceId} to ${dispensePo.trim()}`,
                        b.batchNumber
                      );
                      setActionPane(null);
                      setScannerBalanceCapture(null);
                      setScannerBalanceValid(false);
                    }
                    return;
                  }
                  const q = Number(dispenseQty);
                  if (!q || q <= 0) {
                    notify('Enter valid quantity and Production Order No.', 'error');
                    return;
                  }
                  const res = await dispenseMaterial(b.id, q, dispensePo.trim());
                  if (res) {
                    await recordAction(`Dispensed ${q} ${b.uom} to ${dispensePo.trim()}`, b.batchNumber);
                    setActionPane(null);
                  }
                }}
                className="px-3 py-1.5 rounded bg-emerald-600 text-white font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Confirm Issue
              </button>
            </div>
          )}
        </div>
      );
    }

    if (resolution.entityType === 'PRODUCT') {
      const payload = resolution.entity as {
        bpr: BprRecord | null;
        batch: WarehouseStockBatch | null;
        productionOrder: ProductionOrder | null;
      };
      const bpr = payload.bpr;
      const b = payload.batch;
      const po = payload.productionOrder;
      const batchNo = bpr?.batchNumber || b?.batchNumber || po?.batchNumber || resolution.scannedCode;
      const title = bpr?.productName || b?.materialName || po?.productName || 'Finished Good';
      const code = po?.productCode || b?.materialCode || bpr?.bprNumber || '—';
      const status = b?.qcStatus || po?.status || bpr?.status || 'QUALITY_HOLD';
      const mfg = bpr?.mfgDate || b?.mfgDate || po?.scheduledDate || '—';
      const exp = bpr?.expDate || b?.expiryDate || '—';
      const hasDanger = Boolean(g.isRejected || g.isExpired);
      const hasWarn = Boolean(g.isQuarantined);

      return (
        <div className="space-y-3 text-xs">
          {(hasDanger || hasWarn) && (
            <div
              className={`p-2.5 rounded border flex items-start gap-2 font-medium ${
                hasDanger
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
              }`}
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                {g.isExpired && <div><strong>EXPIRED PRODUCT:</strong> Expiry date ({exp}) has passed. Block dispatch.</div>}
                {g.isRejected && <div><strong>REJECTED / BLOCKED:</strong> Product release blocked.</div>}
                {g.isQuarantined && !g.isRejected && <div><strong>QA RELEASE PENDING:</strong> Product is in Quality Hold and cannot be dispatched yet.</div>}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3">
            <div><span className="text-[10px] uppercase text-slate-500 block">Product</span><strong>{title}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Batch No.</span><strong className="font-mono">{batchNo}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">QA / Release Status</span><strong className={hasDanger ? 'text-rose-600' : hasWarn ? 'text-amber-600' : 'text-emerald-600'}>{status.replace(/_/g, ' ')}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Mfg / Exp</span><strong className="font-mono">{mfg} → {exp}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Serialization / BPR</span><strong className="font-mono">{bpr ? `${bpr.bprNumber} (QR Ready)` : 'Pending BPR'}</strong></div>
            <div><span className="text-[10px] uppercase text-slate-500 block">Warehouse Bin</span><strong className="font-mono">{b?.binLocation || 'FG Hold'}</strong></div>
          </div>

          <div className="flex flex-wrap gap-2">
            {(isSuperSuperAdmin || can('pp', 'edit') || can('wm', 'edit')) && (
              <button
                type="button"
                onClick={() => void navigateAndLog('pp', `Opened Pick & Pack for ${batchNo}`, batchNo)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold"
              >
                <PackageCheck className="w-3.5 h-3.5" /> Pick & Pack
              </button>
            )}
            {(isSuperSuperAdmin || can('gate', 'view') || can('sd', 'edit')) && (
              <button
                type="button"
                onClick={() => void navigateAndLog('gate', `Opened Gate Pass / Dispatch Verification for ${batchNo}`, batchNo)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              >
                <Truck className="w-3.5 h-3.5" /> Gate Pass / Dispatch
              </button>
            )}
            {b && (isSuperSuperAdmin || can('wm', 'edit')) && (
              <button
                type="button"
                onClick={() => {
                  setAdjustQty(String(b.qty));
                  setActionPane('ADJUST');
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
              >
                <ArrowLeftRight className="w-3.5 h-3.5" /> Stock Adjustment
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                void recordAction(`Printed FG QR/Barcode label for ${batchNo}`, batchNo);
                setLabelPreview({
                  entityType: 'PRODUCT',
                  code,
                  title,
                  batchOrAssetId: batchNo,
                  status,
                  location: b?.binLocation || 'FG Store',
                  secondaryRef: bpr?.bprNumber || po?.orderNumber,
                  dates: [
                    { label: 'MFG', value: mfg },
                    { label: 'EXP', value: exp },
                  ],
                  metrics: bpr ? [{ label: 'Pack', value: `${bpr.packSize} · ${bpr.packedUnits} units` }] : [],
                  qrPayload: bpr?.qrPayload,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
            >
              <Printer className="w-3.5 h-3.5" /> Print QR/Barcode Label
            </button>
          </div>

          {actionPane === 'ADJUST' && b && (
            <div className="p-3 rounded border border-amber-200 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 space-y-2">
              <div className="font-bold text-slate-900 dark:text-white">Physical Stock Count / Adjustment (Maker-Checker Logged)</div>
              <div className="flex flex-wrap gap-2 items-center">
                <input
                  type="number"
                  value={adjustQty}
                  onChange={(e) => setAdjustQty(e.target.value)}
                  className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded w-36"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const q = Number(adjustQty);
                    if (Number.isNaN(q) || q < 0) return;
                    recordStockCount(b.id, q);
                    await recordAction(`Recorded stock adjustment count=${q} ${b.uom}`, b.batchNumber);
                    setActionPane(null);
                  }}
                  className="px-3 py-1.5 rounded bg-[#0A6ED1] text-white font-semibold"
                >
                  Record Count
                </button>
              </div>
            </div>
          )}
        </div>
      );
    }

    // MACHINE or EQUIPMENT
    const eq = resolution.entity as EquipmentAsset;
    const lastCal = resolution.extras.lastCalibration as CalibrationRecord | null;
    const pmSched = resolution.extras.pmSchedule as PmMaintenanceSchedule | null;
    const linkedSops = (resolution.extras.linkedSops as SopDocument[] | undefined) ?? [];
    const hasDanger = Boolean(g.isBreakdown || g.isCalibrationOverdue);
    const hasWarn = Boolean(g.isMaintenance || g.isCalibrationDueSoon || g.isPmOverdue);

    return (
      <div className="space-y-3 text-xs">
        {(hasDanger || hasWarn) && (
          <div
            className={`p-2.5 rounded border flex items-start gap-2 font-medium ${
              hasDanger
                ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                : 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-200'
            }`}
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              {g.isBreakdown && <div><strong>BREAKDOWN ACTIVE:</strong> Equipment is locked from production until resolved.</div>}
              {g.isCalibrationOverdue && <div><strong>CALIBRATION OVERDUE:</strong> Out-of-calibration asset (USP/WHO/FDA 21 CFR lock). Verify before use.</div>}
              {g.isPmOverdue && !g.isBreakdown && <div><strong>PM OVERDUE:</strong> Preventive maintenance due date ({eq.nextPmDate}) has passed.</div>}
              {g.isCalibrationDueSoon && !g.isCalibrationOverdue && <div><strong>CALIBRATION DUE SOON:</strong> Next due on {eq.calibrationDue}.</div>}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded p-3">
          <div><span className="text-[10px] uppercase text-slate-500 block">Asset ID</span><strong className="font-mono">{eq.equipmentCode}</strong></div>
          <div><span className="text-[10px] uppercase text-slate-500 block">Equipment / Machine</span><strong>{eq.name}</strong></div>
          <div><span className="text-[10px] uppercase text-slate-500 block">Status</span><strong className={hasDanger ? 'text-rose-600' : hasWarn ? 'text-amber-600' : 'text-emerald-600'}>{eq.operationalStatus}</strong></div>
          <div><span className="text-[10px] uppercase text-slate-500 block">Location / Dept</span><strong>{eq.location} · {eq.department}</strong></div>
          <div><span className="text-[10px] uppercase text-slate-500 block">Last / Next PM</span><strong className="font-mono">{eq.lastPmDate || '—'} → {eq.nextPmDate}</strong></div>
          <div><span className="text-[10px] uppercase text-slate-500 block">Calibration Due</span><strong className="font-mono">{eq.calibrationDue} ({eq.calibrationStatus})</strong></div>
          {lastCal && (
            <div className="col-span-2 sm:col-span-3 text-[11px] text-slate-500">
              Last Calibration: <strong className="font-mono">{lastCal.calibrationNo}</strong> ({lastCal.overallResult}) on {lastCal.calibrationDate}
              {pmSched ? ` · Active PM Schedule: ${pmSched.scheduleCode}` : ''}
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {(isSuperSuperAdmin || can('elog', 'add') || can('elog', 'view')) && (
            <button
              type="button"
              onClick={() => void navigateAndLog('elog', `Opened eLog Usage/Line Clearance for ${eq.equipmentCode}`, eq.equipmentCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold"
            >
              <ClipboardCheck className="w-3.5 h-3.5" /> Log Usage / Line Clearance
            </button>
          )}
          {(isSuperSuperAdmin || can('pm', 'edit') || can('pm', 'add')) && (
            <button
              type="button"
              onClick={() => void navigateAndLog('pm', `Opened Calibration / Verification for ${eq.equipmentCode}`, eq.equipmentCode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
            >
              <Wrench className="w-3.5 h-3.5" /> Record Calibration
            </button>
          )}
          {(isSuperSuperAdmin || can('pm', 'add') || can('pm', 'edit')) && (
            <button
              type="button"
              onClick={() => setActionPane('BREAKDOWN')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-semibold"
            >
              <AlertTriangle className="w-3.5 h-3.5" /> Raise Breakdown Ticket
            </button>
          )}
          {(isSuperSuperAdmin || can('qm', 'view') || can('training', 'view')) && (
            <button
              type="button"
              onClick={() => setActionPane(actionPane === 'SOPS' ? null : 'SOPS')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
            >
              <FileText className="w-3.5 h-3.5" /> Linked SOPs ({linkedSops.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              void recordAction(`Printed QR/Barcode label for ${eq.equipmentCode}`, eq.equipmentCode);
              setLabelPreview({
                entityType: eq.assetCategory === 'MACHINE' ? 'MACHINE' : 'EQUIPMENT',
                code: eq.equipmentCode,
                title: eq.name,
                batchOrAssetId: eq.equipmentCode,
                status: eq.operationalStatus === 'BREAKDOWN' ? 'BREAKDOWN' : eq.calibrationStatus,
                location: `${eq.location} (${eq.department})`,
                dates: [
                  { label: 'Next PM', value: eq.nextPmDate },
                  { label: 'Cal Due', value: eq.calibrationDue },
                ],
              });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold"
          >
            <Printer className="w-3.5 h-3.5" /> Print QR/Barcode Label
          </button>
        </div>

        {actionPane === 'BREAKDOWN' && (
          <div className="p-3 rounded border border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30 space-y-2">
            <div className="font-bold text-slate-900 dark:text-white">Raise Breakdown Ticket for {eq.equipmentCode}</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                value={breakdownIssue}
                onChange={(e) => setBreakdownIssue(e.target.value)}
                placeholder="Describe fault / abnormal sound..."
                className="sm:col-span-2 px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
              />
              <select
                value={breakdownPriority}
                onChange={(e) => setBreakdownPriority(e.target.value as 'MEDIUM' | 'HIGH' | 'CRITICAL')}
                className="px-2 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded"
              >
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="CRITICAL">CRITICAL</option>
              </select>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (!breakdownIssue.trim()) {
                  notify('Enter a brief fault summary.', 'error');
                  return;
                }
                createBreakdownTicket(eq.id, breakdownIssue.trim(), breakdownPriority);
                await recordAction(`Raised ${breakdownPriority} breakdown ticket: ${breakdownIssue.trim()}`, eq.equipmentCode);
                setBreakdownIssue('');
                setActionPane(null);
              }}
              className="px-3 py-1.5 rounded bg-rose-600 text-white font-semibold"
            >
              Submit Breakdown Ticket
            </button>
          </div>
        )}

        {actionPane === 'SOPS' && (
          <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1.5">
            <div className="font-bold text-slate-900 dark:text-white">Linked Department SOPs</div>
            {linkedSops.length === 0 ? (
              <div className="text-slate-500">No SOPs currently linked to {eq.department}.</div>
            ) : (
              linkedSops.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 py-1 border-b border-slate-200/70 dark:border-slate-800 last:border-0">
                  <div>
                    <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">{s.sopNumber}</span>{' '}
                    <span className="font-medium">{s.title}</span>
                  </div>
                  <span className="text-[10px] font-semibold text-slate-500">{s.status}</span>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="fixed inset-0 z-[75] bg-slate-950/65 flex items-center justify-center p-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md w-full max-w-2xl shadow-2xl overflow-hidden max-h-[92vh] flex flex-col">
          <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded bg-[#0A6ED1]/10 text-[#0A6ED1] dark:text-sky-400 flex items-center justify-center shrink-0">
                <ScanLine className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {resolution ? `${resolution.entityType} Scan Result` : 'Universal Barcode / QR Scanner'}
                </h3>
                <p className="text-[11px] text-slate-500 truncate">
                  Org: {activeOrgId} · Camera, Bluetooth/USB Handheld & Manual Entry
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4">
            {/* Cross-tenant or lookup error */}
            {scanError && (
              <div className="p-3 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold">{scanError.crossTenant ? 'Cross-Tenant Security Block' : 'Code Not Resolved'}</div>
                  <div>{scanError.message}</div>
                </div>
              </div>
            )}

            {!resolution ? (
              <>
                {/* Live Camera Box — keep html5-qrcode target div 100% empty so React never calls removeChild on nodes mutated by the scanner library */}
                <div className="border border-slate-200 dark:border-slate-800 rounded-md overflow-hidden bg-slate-950 relative min-h-[210px]">
                  <div id={scannerRegionId} className="w-full min-h-[210px]" />
                  {!cameraActive && !cameraError && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center py-10 px-4 text-center space-y-2 text-slate-400 text-xs bg-slate-950">
                      <Camera className="w-7 h-7 mx-auto text-slate-500" />
                      <div>Ready to scan QR, Code-128, EAN, or DataMatrix labels</div>
                      <button
                        type="button"
                        onClick={() => {
                          setAutoStartCamera(true);
                          void startCamera();
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0A6ED1] hover:bg-[#085CAF] text-white font-semibold text-xs"
                      >
                        <Camera className="w-3.5 h-3.5" /> Start Camera Scanner
                      </button>
                    </div>
                  )}
                  {cameraError && (
                    <div className="absolute inset-0 flex items-center justify-center py-8 px-4 text-center text-amber-300 text-xs bg-slate-950">
                      <div className="max-w-sm space-y-2">
                        <div>{cameraError}</div>
                        <button
                          type="button"
                          onClick={() => void startCamera()}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-white font-semibold text-xs"
                        >
                          <RefreshCw className="w-3.5 h-3.5" /> Retry Camera
                        </button>
                      </div>
                    </div>
                  )}
                  {cameraActive && (
                    <div className="px-3 py-2 bg-slate-900 border-t border-slate-800 flex items-center justify-between gap-2 text-xs text-white">
                      <span className="text-[11px] text-emerald-400 font-medium">Camera active (rear default)</span>
                      <div className="flex items-center gap-2">
                        {torchSupported && (
                          <button
                            type="button"
                            onClick={() => void toggleTorch()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                          >
                            {torchOn ? <FlashlightOff className="w-3.5 h-3.5 text-amber-400" /> : <Flashlight className="w-3.5 h-3.5" />}
                            Torch
                          </button>
                        )}
                        {cameras.length > 1 && (
                          <button
                            type="button"
                            onClick={() => void switchCamera()}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700"
                          >
                            <RefreshCw className="w-3.5 h-3.5" /> Switch
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void stopCamera()}
                          className="px-2 py-1 rounded bg-rose-700 hover:bg-rose-800"
                        >
                          Stop
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual / Handheld Scanner Input */}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void performLookup(manualCode, initialDeviceType || detectScanDeviceType());
                  }}
                  className="space-y-1.5"
                >
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 block">
                    Manual Code Entry / Handheld Scanner (Zebra / Honeywell / USB HID)
                  </label>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        data-scan-input="true"
                        autoFocus
                        type="text"
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value)}
                        placeholder="Scan barcode/QR or type Batch No, SKU, BPR, Equipment Code..."
                        className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded font-mono focus:outline-none focus:border-[#0A6ED1]"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={resolving || !manualCode.trim()}
                      className="px-4 py-2 text-xs font-semibold rounded bg-[#0A6ED1] hover:bg-[#085CAF] disabled:opacity-60 text-white whitespace-nowrap"
                    >
                      {resolving ? 'Resolving...' : 'Lookup'}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    All scans are validated against <strong>{activeOrgId}</strong> and recorded in the scan audit trail.
                  </p>
                </form>
              </>
            ) : (
              renderResolvedEntity()
            )}
          </div>

          <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 text-xs">
            <span className="text-[11px] font-mono text-slate-500">
              {resolution ? `Device: ${resolution.deviceType} · Logged` : `Hint: ${preferredType || 'AUTO'}`}
            </span>
            <div className="flex items-center gap-2">
              {resolution && (
                <button
                  type="button"
                  onClick={resetToScanner}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-white dark:hover:bg-slate-800"
                >
                  <ScanLine className="w-3.5 h-3.5" /> Scan Another
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 font-semibold hover:bg-white dark:hover:bg-slate-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      </div>

      {labelPreview && (
        <UniversalLabelPrintModal data={labelPreview} onClose={() => setLabelPreview(null)} />
      )}
    </>
  );
};

export const UniversalScanButton: React.FC<{
  preferredType?: ScanEntityType;
  label?: string;
  compact?: boolean;
  onNavigateModule?: (mod: ModuleKey) => void;
  className?: string;
}> = ({
  preferredType,
  label = 'Scan',
  compact = false,
  onNavigateModule,
  className = '',
}) => {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={`Scan ${preferredType ? preferredType.toLowerCase() : 'QR / Barcode'}`}
        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold border border-[#0A6ED1] text-[#0A6ED1] dark:text-sky-400 rounded hover:bg-sky-50 dark:hover:bg-sky-950/40 whitespace-nowrap shrink-0 transition-colors ${className}`}
      >
        <ScanLine className="w-3.5 h-3.5" />
        <span className={compact ? 'hidden sm:inline' : ''}>{label}</span>
      </button>
      <UniversalScannerModal
        open={open}
        onClose={() => setOpen(false)}
        preferredType={preferredType}
        onNavigateModule={onNavigateModule}
      />
    </>
  );
};
