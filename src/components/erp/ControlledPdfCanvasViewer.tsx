import React, { useEffect, useRef, useState } from 'react';
import { ensurePdfBlobUrl, revokePdfBlobUrl } from '../../utils/pdfBlob';

interface ControlledPdfCanvasViewerProps {
  /** Same-origin blob: URL or data URI / base64 source (auto-converted to blob: URL). */
  pdfSource: string;
  /** Zoom percentage from the parent modal (- / 100% / +). */
  zoomPct: number;
  title: string;
  onScrollProgress?: (pct: number) => void;
}

type PdfDocumentProxy = import('pdfjs-dist/types/src/display/api').PDFDocumentProxy;
type RenderTask = import('pdfjs-dist/types/src/display/api').RenderTask;

/**
 * Renders a controlled PDF via pdfjs-dist <canvas> elements from a same-origin blob: URL
 * so Chromium/nested iframe environments never block the PDF plugin with "This content is blocked."
 * Falls back cleanly to a sandbox-free same-origin blob: <iframe> only if canvas rendering fails.
 */
export const ControlledPdfCanvasViewer: React.FC<ControlledPdfCanvasViewerProps> = ({
  pdfSource,
  zoomPct,
  title,
  onScrollProgress,
}) => {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const [resolvedBlobUrl, setResolvedBlobUrl] = useState<string>('');
  const [pdfDoc, setPdfDoc] = useState<PdfDocumentProxy | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [useIframeFallback, setUseIframeFallback] = useState(false);

  // Convert any data URI / base64 source into a same-origin blob: URL and revoke owned URLs on switch/unmount
  useEffect(() => {
    const { url, ownsUrl } = ensurePdfBlobUrl(pdfSource);
    setResolvedBlobUrl(url);
    return () => {
      if (ownsUrl) {
        revokePdfBlobUrl(url);
      }
    };
  }, [pdfSource]);

  // Lazy-load pdfjs-dist and parse the PDF from the same-origin blob: URL
  useEffect(() => {
    if (!resolvedBlobUrl) return;
    let cancelled = false;
    let loadingTask: ReturnType<typeof import('pdfjs-dist').getDocument> | null = null;
    setLoading(true);
    setUseIframeFallback(false);
    setPageCount(0);
    setPdfDoc(null);
    canvasRefs.current = [];

    void (async () => {
      try {
        const [pdfjs, workerModule] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
        ]);
        if (cancelled) return;
        const workerSrc = workerModule.default;
        if (pdfjs.GlobalWorkerOptions.workerSrc !== workerSrc) {
          pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
        }
        loadingTask = pdfjs.getDocument({
          url: resolvedBlobUrl,
        });
        const loadedDoc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        setPdfDoc(loadedDoc);
        setPageCount(loadedDoc.numPages);
        setLoading(false);
      } catch {
        if (!cancelled) {
          setLoading(false);
          setUseIframeFallback(true);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => {
          // ignore destroy errors
        });
      }
    };
  }, [resolvedBlobUrl]);

  // Render every PDF page onto its canvas scaled cleanly by zoomPct and devicePixelRatio
  useEffect(() => {
    if (!pdfDoc || pageCount === 0 || useIframeFallback) return;
    let cancelled = false;
    const activeTasks: RenderTask[] = [];
    const scale = Math.max(0.5, Math.min(2.5, zoomPct / 100)) * 1.25;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    void (async () => {
      for (let pageNum = 1; pageNum <= pageCount; pageNum += 1) {
        if (cancelled) break;
        const canvas = canvasRefs.current[pageNum - 1];
        if (!canvas) continue;
        try {
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) break;
          const viewport = page.getViewport({ scale });
          const renderViewport = page.getViewport({ scale: scale * dpr });
          canvas.width = Math.ceil(renderViewport.width);
          canvas.height = Math.ceil(renderViewport.height);
          canvas.style.width = `${Math.ceil(viewport.width)}px`;
          canvas.style.height = `${Math.ceil(viewport.height)}px`;

          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);

          const task = page.render({
            canvas,
            canvasContext: ctx,
            viewport: renderViewport,
          });
          activeTasks.push(task);
          await task.promise;
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'RenderingCancelledException' || cancelled) {
            return;
          }
          if (!cancelled) {
            setUseIframeFallback(true);
            return;
          }
        }
      }
    })();

    return () => {
      cancelled = true;
      for (const task of activeTasks) {
        try {
          task.cancel();
        } catch {
          // ignore cancellation errors
        }
      }
    };
  }, [pdfDoc, pageCount, zoomPct, useIframeFallback]);

  if (useIframeFallback && resolvedBlobUrl) {
    return (
      <iframe
        key={`${resolvedBlobUrl}-${zoomPct}`}
        title={title}
        src={`${resolvedBlobUrl}#toolbar=0&navpanes=0&scrollbar=1&zoom=${zoomPct}`}
        className="w-full flex-1 min-h-[320px] border border-slate-200 dark:border-slate-700 rounded bg-slate-100"
      />
    );
  }

  return (
    <div
      ref={scrollContainerRef}
      onScroll={(e) => {
        if (!onScrollProgress) return;
        const el = e.currentTarget;
        const pct =
          el.scrollHeight <= el.clientHeight + 8
            ? 100
            : ((el.scrollTop + el.clientHeight) / el.scrollHeight) * 100;
        onScrollProgress(pct);
      }}
      className="w-full flex-1 min-h-[320px] overflow-auto border border-slate-200 dark:border-slate-700 rounded bg-slate-100 dark:bg-slate-950/60 p-3 flex flex-col items-center gap-3"
      aria-label={title}
    >
      {loading ? (
        <div className="my-auto py-10 text-center text-slate-500 text-xs">
          Rendering controlled PDF pages...
        </div>
      ) : (
        Array.from({ length: pageCount }, (_, idx) => (
          <div
            key={`${resolvedBlobUrl}-p-${idx + 1}`}
            className="bg-white shadow-sm border border-slate-200 dark:border-slate-700 rounded-sm overflow-hidden shrink-0"
          >
            <canvas
              ref={(el) => {
                canvasRefs.current[idx] = el;
              }}
              className="block max-w-none"
            />
          </div>
        ))
      )}
    </div>
  );
};
