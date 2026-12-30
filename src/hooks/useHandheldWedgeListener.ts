import { useEffect, useRef } from 'react';

/**
 * Listens globally for Bluetooth/USB HID / Zebra / Honeywell handheld scanner
 * keyboard-wedge bursts (rapid character entry followed by Enter) without
 * requiring the user to open or eagerly load the camera scanner modal.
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
