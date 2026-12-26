import React, { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, ScanBarcode } from 'lucide-react';

interface BarcodeScannerProps {
  onScan: (code: string) => void;
  quickTestCodes?: Array<{ label: string; code: string }>;
}

interface BarcodeDetectorLike {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue: string }>>;
}

export const BarcodeScanner: React.FC<BarcodeScannerProps> = ({
  onScan,
  quickTestCodes = [],
}) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera API unavailable in this browser. Use barcode input below.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraActive(true);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }

      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts?: { formats: string[] }) => BarcodeDetectorLike;
        }
      ).BarcodeDetector;

      if (DetectorCtor && videoRef.current) {
        const detector = new DetectorCtor({
          formats: ['code_128', 'code_39', 'ean_13', 'qr_code'],
        });
        const tick = async () => {
          if (!streamRef.current || !videoRef.current) return;
          try {
            const barcodes = await detector.detect(videoRef.current);
            if (barcodes.length > 0 && barcodes[0].rawValue) {
              onScan(barcodes[0].rawValue);
              stopCamera();
              return;
            }
          } catch {
            // ignore transient frame read errors
          }
          if (streamRef.current) {
            requestAnimationFrame(() => void tick());
          }
        };
        requestAnimationFrame(() => void tick());
      }
    } catch {
      setCameraError(
        'Camera access blocked or not found. Enter or scan via keyboard wedge below.'
      );
      stopCamera();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onScan(trimmed);
    setManualCode('');
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-900 text-white overflow-hidden">
        {cameraActive ? (
          <div className="relative aspect-video bg-black">
            <video
              ref={videoRef}
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-56 h-28 border-2 border-sky-400 rounded-lg" />
            </div>
            <button
              type="button"
              onClick={stopCamera}
              className="absolute top-3 right-3 min-h-[44px] px-3 rounded-lg bg-black/70 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <CameraOff className="w-4 h-4" />
              Stop Camera
            </button>
          </div>
        ) : (
          <div className="p-6 flex flex-col items-center justify-center text-center gap-3">
            <ScanBarcode className="w-10 h-10 text-sky-400" />
            <div className="space-y-1">
              <div className="text-sm font-semibold">
                Warehouse Barcode &amp; Control No. Scanner
              </div>
              <p className="text-xs text-slate-400 max-w-xs">
                Use device camera, Bluetooth/USB barcode gun, or tap a lot code below.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="min-h-[44px] px-4 rounded-xl bg-sky-500 text-slate-950 text-sm font-semibold inline-flex items-center gap-2"
            >
              <Camera className="w-4 h-4" />
              Activate Camera Scanner
            </button>
            {cameraError && (
              <p className="text-xs text-amber-300 max-w-xs">{cameraError}</p>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          placeholder="Scan or enter Control No. / RM Code..."
          className="flex-1 min-h-[44px] px-3.5 text-sm rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
        />
        <button
          type="submit"
          className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950 text-sm font-semibold whitespace-nowrap"
        >
          Lookup
        </button>
      </form>

      {quickTestCodes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Quick Tap Lot Barcodes
          </div>
          <div className="flex flex-wrap gap-2">
            {quickTestCodes.map((item) => (
              <button
                key={item.code}
                type="button"
                onClick={() => onScan(item.code)}
                className="min-h-[44px] px-3 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
