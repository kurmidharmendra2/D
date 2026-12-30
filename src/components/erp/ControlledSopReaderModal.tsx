import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Clock,
  Lock,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import { revokePdfBlobUrl } from '../../utils/pdfBlob';
import { ControlledPdfCanvasViewer } from './ControlledPdfCanvasViewer';
import type {
  EmployeeTrainingRecord,
  SopQuestionItem,
  TrainingAssessmentSummary,
} from '../../types/erp';

interface ReaderDocTab {
  key: string;
  label: string;
  docId?: string;
  fileName?: string;
  isAnnexure: boolean;
}

interface RandomizedQuestion {
  id: string;
  questionType: SopQuestionItem['questionType'];
  clauseRef: string;
  questionText: string;
  shuffledOptions: string[];
}

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function formatMMSS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const ControlledSopReaderModal: React.FC<{
  target: EmployeeTrainingRecord;
  onClose: () => void;
}> = ({ target, onClose }) => {
  const {
    activeUser,
    activeOrganisation,
    isSuperSuperAdmin,
    sops,
    documents,
    sopQuestions,
    fetchControlledReaderContent,
    fetchControlledPdfBlobUrl,
    submitControlledAssessment,
    completeTrainingRecord,
  } = useErp();

  const isSuperAdminBypass = Boolean(
    isSuperSuperAdmin ||
      (activeUser &&
        activeUser.status === 'ACTIVE' &&
        !activeUser.isGuest &&
        (activeUser.isSuperDeveloper || activeUser.isSuperAdmin || activeUser.roleTemplate === 'SUPER_ADMIN'))
  );

  const matchedSop = useMemo(
    () =>
      sops.find(
        (s) => s.id === target.sopId || (target.sopRef && s.sopNumber === target.sopRef)
      ) ?? null,
    [sops, target.sopId, target.sopRef]
  );

  const hasValidAuthoredContent = Boolean(
    matchedSop?.authoredContent?.purpose?.trim() &&
      matchedSop?.authoredContent?.scope?.trim() &&
      matchedSop?.authoredContent?.procedure?.trim()
  );

  // Build document tab list strictly from REAL uploaded files or genuinely authored ERP SOP content (NO fabricated fallback text!)
  const docTabs = useMemo<ReaderDocTab[]>(() => {
    const list: ReaderDocTab[] = [];
    const seenDocIds = new Set<string>();
    if (matchedSop?.sopDocxId) {
      list.push({
        key: 'MAIN_SOP',
        label: `Main SOP (${matchedSop.sopNumber} v${matchedSop.version})`,
        docId: matchedSop.sopDocxId,
        fileName: matchedSop.sopDocxName,
        isAnnexure: false,
      });
      seenDocIds.add(matchedSop.sopDocxId);
    } else if (hasValidAuthoredContent && matchedSop) {
      list.push({
        key: 'AUTHORED_SOP',
        label: `Authored SOP (${matchedSop.sopNumber} v${matchedSop.version})`,
        fileName: `${matchedSop.sopNumber}_v${matchedSop.version}_Authored`,
        isAnnexure: false,
      });
    }
    for (const ax of matchedSop?.annexures ?? []) {
      if (ax.docId && !seenDocIds.has(ax.docId)) {
        list.push({
          key: `ANX_${ax.id}`,
          label: `${ax.annexureNo}: ${ax.title}`,
          docId: ax.docId,
          fileName: ax.fileName,
          isAnnexure: true,
        });
        seenDocIds.add(ax.docId);
      }
    }
    // Discover official files attached via DocumentAttachmentsButton matching this exact SOP number
    const refs = new Set(
      [matchedSop?.sopNumber, target.sopRef]
        .filter((r): r is string => Boolean(r && r.trim()))
        .map((r) => r.trim().toUpperCase())
    );
    for (const d of documents ?? []) {
      if (seenDocIds.has(d.id) || d.status !== 'ACTIVE') continue;
      if (d.organisation_id !== (activeOrganisation?.organisation_id ?? target.organisation_id)) continue;
      if (refs.has(String(d.recordRef || '').trim().toUpperCase())) {
        list.push({
          key: `DOC_${d.id}`,
          label: d.fileName || `Document v${d.version}`,
          docId: d.id,
          fileName: d.fileName,
          isAnnexure: true,
        });
        seenDocIds.add(d.id);
      }
    }
    return list;
  }, [matchedSop, hasValidAuthoredContent, documents, target.sopRef, target.organisation_id, activeOrganisation?.organisation_id]);

  const minReadingSeconds =
    matchedSop?.minReadingSeconds ??
    target.minReadingSeconds ??
    (target.minReadMinutes ?? 5) * 60;
  const passCut = matchedSop?.passingScorePercent ?? target.passScorePct ?? 80;
  const assessmentTimeLimitSeconds =
    matchedSop?.assessmentTimeLimitSeconds ?? target.assessmentTimeLimitSeconds ?? 600;
  const maxAllowedAttempts =
    matchedSop?.maxAllowedAttempts ?? target.maxAllowedAttempts ?? 3;

  const [phase, setPhase] = useState<'READ' | 'ASSESSMENT' | 'RESULT'>('READ');
  const [activeDocKey, setActiveDocKey] = useState<string>(docTabs[0]?.key ?? 'MAIN_SOP');
  const [readElapsedSec, setReadElapsedSec] = useState(0);
  const [tabHidden, setTabHidden] = useState(false);
  const [zoomPct, setZoomPct] = useState(100);
  const [searchQuery, setSearchQuery] = useState('');
  const [ackMsg, setAckMsg] = useState('');

  // Per-document loaded content & scroll/page tracking
  const [docCache, setDocCache] = useState<
    Record<
      string,
      {
        loading: boolean;
        kind?: 'PDF' | 'DOCX_HTML' | 'DOCX_TEXT' | 'TEXT' | 'AUTHORED' | 'UNSUPPORTED';
        pages: string[];
        htmlContent?: string;
        sha256Checksum?: string;
        revisionMeta?: {
          sopNumber: string;
          sopVersion: string;
          sopStatus: string;
          effectiveDate: string;
          controlledCopyNo: string;
          isEffectiveRevision: boolean;
          isSuperseded: boolean;
          isWithdrawn: boolean;
        } | null;
        pdfUrl?: string | null;
        error?: string;
      }
    >
  >({});
  const [pageIndexByDoc, setPageIndexByDoc] = useState<Record<string, number>>({});
  const [viewedPagesByDoc, setViewedPagesByDoc] = useState<Record<string, Set<number>>>({});
  const [scrollCompleteByDoc, setScrollCompleteByDoc] = useState<Record<string, boolean>>({});
  const [activePdfBlobUrl, setActivePdfBlobUrl] = useState<string | null>(null);
  const [activePdfLoading, setActivePdfLoading] = useState(false);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const requestedDocKeysRef = useRef<Set<string>>(new Set());

  // Assessment state
  const [questions, setQuestions] = useState<RandomizedQuestion[]>([]);
  const [currentQIdx, setCurrentQIdx] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [lockedAnswers, setLockedAnswers] = useState<Array<{ questionId: string; selectedOptionText: string }>>([]);
  const [quizRemainingSec, setQuizRemainingSec] = useState(assessmentTimeLimitSeconds);
  const [digitalSig, setDigitalSig] = useState(activeUser?.name || target.empName);
  const [submitting, setSubmitting] = useState(false);
  const [evalSummary, setEvalSummary] = useState<TrainingAssessmentSummary | null>(null);
  const submittedOnceRef = useRef(false);

  // Active PDF blob URL lifecycle is revoked cleanly on tab switch and modal unmount (below).

  // Block Ctrl+S / Ctrl+P inside controlled Reading Mode
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'p')) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  // Visibility-aware reading countdown timer (pauses when browser tab is hidden)
  useEffect(() => {
    const onVis = () => setTabHidden(document.visibilityState === 'hidden');
    onVis();
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  useEffect(() => {
    if (isSuperAdminBypass) return;
    if (phase !== 'READ' || tabHidden || docTabs.length === 0 || target.retrainingLocked) return;
    const timer = window.setInterval(() => {
      setReadElapsedSec((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isSuperAdminBypass, phase, tabHidden, docTabs.length, target.retrainingLocked]);

  // Load controlled uploaded content or real authored content for active tab
  const activeTab = docTabs.find((d) => d.key === activeDocKey) ?? docTabs[0];

  useEffect(() => {
    if (!activeTab) return;
    if (requestedDocKeysRef.current.has(activeTab.key)) return;
    requestedDocKeysRef.current.add(activeTab.key);

    // Genuine Authored SOP content entered inside ERP structured editor (NEVER fabricated boilerplate)
    if (!activeTab.docId && activeTab.key === 'AUTHORED_SOP' && matchedSop?.authoredContent) {
      const ac = matchedSop.authoredContent;
      const sections: string[] = [
        `DOCUMENT NO.: ${matchedSop.sopNumber}   |   REVISION: v${matchedSop.version}   |   STATUS: ${matchedSop.status}`,
        `TITLE: ${matchedSop.title}`,
        `DEPARTMENT: ${matchedSop.department}   |   EFFECTIVE DATE: ${matchedSop.effectiveDate || 'Pending'}   |   CONTROLLED COPY: ${matchedSop.controlledCopyNo || 'MASTER'}`,
        ``,
        `1. PURPOSE`,
        ac.purpose || '',
        ``,
        `2. SCOPE`,
        ac.scope || '',
        ...(ac.responsibilities ? [``, `3. RESPONSIBILITIES`, ac.responsibilities] : []),
        ...(ac.precautions ? [``, `4. PRECAUTIONS / SAFETY`, ac.precautions] : []),
        ...(ac.materialsEquipment ? [``, `5. MATERIALS & EQUIPMENT`, ac.materialsEquipment] : []),
        ``,
        `6. PROCEDURE`,
        ac.procedure || '',
        ...(ac.references ? [``, `7. REFERENCES`, ac.references] : []),
        ...(ac.annexuresSummary ? [``, `8. ANNEXURES`, ac.annexuresSummary] : []),
        ...(ac.revisionHistory ? [``, `9. REVISION HISTORY`, ac.revisionHistory] : []),
      ];
      setDocCache((prev) => ({
        ...prev,
        [activeTab.key]: {
          loading: false,
          kind: 'AUTHORED',
          pages: [sections.join('\n')],
          revisionMeta: {
            sopNumber: matchedSop.sopNumber,
            sopVersion: matchedSop.version,
            sopStatus: matchedSop.status,
            effectiveDate: matchedSop.effectiveDate,
            controlledCopyNo: matchedSop.controlledCopyNo || 'MASTER',
            isEffectiveRevision: matchedSop.status === 'EFFECTIVE',
            isSuperseded: matchedSop.status === 'SUPERSEDED' || matchedSop.status === 'OBSOLETE',
            isWithdrawn: matchedSop.status === 'WITHDRAWN',
          },
        },
      }));
      setPageIndexByDoc((prev) => ({ ...prev, [activeTab.key]: 0 }));
      setViewedPagesByDoc((prev) => ({ ...prev, [activeTab.key]: new Set([0]) }));
      return;
    }

    if (!activeTab.docId) {
      setDocCache((prev) => ({
        ...prev,
        [activeTab.key]: {
          loading: false,
          pages: [],
          error: 'No valid uploaded document or authored SOP content found.',
        },
      }));
      return;
    }

    const tabKey = activeTab.key;
    const docId = activeTab.docId;
    setDocCache((prev) => ({
      ...prev,
      [tabKey]: { loading: true, pages: [] },
    }));
    void (async () => {
      const res = await fetchControlledReaderContent(docId);
      if (!res.ok) {
        setDocCache((prev) => ({
          ...prev,
          [tabKey]: {
            loading: false,
            pages: [],
            error: res.error || 'Could not load controlled document.',
          },
        }));
        return;
      }
      if (res.kind === 'PDF') {
        setDocCache((prev) => ({
          ...prev,
          [tabKey]: {
            loading: false,
            kind: 'PDF',
            pages: ['PDF Inline View'],
            sha256Checksum: res.sha256Checksum,
            revisionMeta: res.revisionMeta,
          },
        }));
        setViewedPagesByDoc((prev) => ({ ...prev, [tabKey]: new Set([0]) }));
        return;
      }
      if (res.kind === 'DOCX_HTML' && res.htmlContent) {
        setDocCache((prev) => ({
          ...prev,
          [tabKey]: {
            loading: false,
            kind: 'DOCX_HTML',
            htmlContent: res.htmlContent,
            sha256Checksum: res.sha256Checksum,
            revisionMeta: res.revisionMeta,
            pages: res.pages && res.pages.length > 0 ? res.pages : ['DOCX Document'],
          },
        }));
        setPageIndexByDoc((prev) => ({ ...prev, [tabKey]: 0 }));
        setViewedPagesByDoc((prev) => ({ ...prev, [tabKey]: new Set([0]) }));
        return;
      }
      const pages = res.pages && res.pages.length > 0 ? res.pages : [];
      if (pages.length === 0) {
        setDocCache((prev) => ({
          ...prev,
          [tabKey]: {
            loading: false,
            pages: [],
            error: 'Uploaded document is empty or unreadable. Completion blocked.',
          },
        }));
        return;
      }
      setDocCache((prev) => ({
        ...prev,
        [tabKey]: {
          loading: false,
          kind: res.kind,
          pages,
          sha256Checksum: res.sha256Checksum,
          revisionMeta: res.revisionMeta,
        },
      }));
      setPageIndexByDoc((prev) => ({ ...prev, [tabKey]: 0 }));
      setViewedPagesByDoc((prev) => ({ ...prev, [tabKey]: new Set([0]) }));
    })();
  }, [
    activeTab,
    matchedSop,
    fetchControlledReaderContent,
  ]);

  const fetchPdfBlobUrlRef = useRef(fetchControlledPdfBlobUrl);
  fetchPdfBlobUrlRef.current = fetchControlledPdfBlobUrl;

  const activeEntryKind = activeTab ? docCache[activeTab.key]?.kind : undefined;
  const activeTabKey = activeTab?.key;
  const activeTabDocId = activeTab?.docId;

  // Create a fresh same-origin blob: URL strictly for the active PDF tab and revoke it on tab switch or unmount
  useEffect(() => {
    if (activeEntryKind !== 'PDF' || !activeTabKey || !activeTabDocId) {
      setActivePdfBlobUrl(null);
      setActivePdfLoading(false);
      return;
    }
    let cancelled = false;
    let createdUrl: string | null = null;
    setActivePdfBlobUrl(null);
    setActivePdfLoading(true);

    void (async () => {
      const blobUrl = await fetchPdfBlobUrlRef.current(activeTabDocId);
      if (cancelled) {
        revokePdfBlobUrl(blobUrl);
        return;
      }
      if (!blobUrl) {
        setActivePdfLoading(false);
        setDocCache((prev) => ({
          ...prev,
          [activeTabKey]: {
            loading: false,
            pages: [],
            error: 'Could not stream inline PDF preview. File may be missing, corrupt, or failed integrity checksum verification.',
          },
        }));
        return;
      }
      createdUrl = blobUrl;
      setActivePdfBlobUrl(blobUrl);
      setActivePdfLoading(false);
    })();

    return () => {
      cancelled = true;
      revokePdfBlobUrl(createdUrl);
    };
  }, [activeEntryKind, activeTabKey, activeTabDocId]);

  // Compute aggregate reading progress across Main SOP + all Annexures
  const { totalPagesAllDocs, viewedPagesAllDocs, allDocumentsFullyViewed, hasAnyDocumentError } = useMemo(() => {
    if (docTabs.length === 0) {
      return { totalPagesAllDocs: 0, viewedPagesAllDocs: 0, allDocumentsFullyViewed: false, hasAnyDocumentError: true };
    }
    let total = 0;
    let viewed = 0;
    let everyDocDone = true;
    let anyErr = false;
    for (const tab of docTabs) {
      const entry = docCache[tab.key];
      if (entry?.error) anyErr = true;
      const isSingleScrollView = entry?.kind === 'DOCX_HTML' || entry?.kind === 'PDF';
      const count = isSingleScrollView ? 1 : entry && !entry.loading && !entry.error ? Math.max(1, entry.pages.length) : 1;
      const seenSet = viewedPagesByDoc[tab.key] ?? new Set<number>();
      total += count;
      viewed += Math.min(count, seenSet.size);
      const scrollOk = Boolean(scrollCompleteByDoc[tab.key]);
      if (!entry || entry.loading || entry.error || seenSet.size < count || !scrollOk) {
        everyDocDone = false;
      }
    }
    return {
      totalPagesAllDocs: total,
      viewedPagesAllDocs: viewed,
      allDocumentsFullyViewed: everyDocDone,
      hasAnyDocumentError: anyErr,
    };
  }, [docTabs, docCache, viewedPagesByDoc, scrollCompleteByDoc]);

  const remainingReadSec = Math.max(0, minReadingSeconds - readElapsedSec);
  const timerDone = remainingReadSec === 0;
  const readProgressPct =
    minReadingSeconds > 0
      ? Math.min(100, Math.round((readElapsedSec / minReadingSeconds) * 100))
      : 100;

  const mappedRawQuestions = useMemo(
    () =>
      sopQuestions.filter(
        (q) =>
          matchedSop && (q.sopId === matchedSop.id || q.sopNumber === matchedSop.sopNumber)
      ),
    [sopQuestions, matchedSop]
  );

  // Never allow completion or assessment when document is missing, errored, corrupt, or unsupported
  const canStartAssessment =
    !hasAnyDocumentError &&
    docTabs.length > 0 &&
    allDocumentsFullyViewed &&
    mappedRawQuestions.length > 0 &&
    (isSuperAdminBypass || (!target.retrainingLocked && timerDone));

  const canAcknowledgeComplete =
    !hasAnyDocumentError &&
    docTabs.length > 0 &&
    (isSuperAdminBypass ? true : !target.retrainingLocked && timerDone && allDocumentsFullyViewed);

  const handleAcknowledgeComplete = () => {
    if (!canAcknowledgeComplete) return;
    if (target.id.startsWith('sop_preview_')) {
      setAckMsg('SOP read acknowledgement verified.');
      onClose();
      return;
    }
    if (mappedRawQuestions.length > 0 && !isSuperAdminBypass) {
      handleStartAssessment();
      return;
    }
    void completeTrainingRecord({
      trainingId: target.id,
      assessmentScore: 100,
      loggedReadSeconds: readElapsedSec,
      sopScrolledCompleted: true,
      sopAcknowledgedAt: new Date().toISOString(),
      digitalSignatureBy: activeUser?.name || target.empName,
      remarks: isSuperAdminBypass
        ? `Super Admin instant read bypass for ${matchedSop?.sopNumber || target.sopRef} v${matchedSop?.version || target.sopVersion || '1.0'}.`
        : `Controlled reading completed & acknowledged for revision v${matchedSop?.version || target.sopVersion || '1.0'}.`,
    });
    onClose();
  };

  const handleStartAssessment = () => {
    if (!canStartAssessment) return;
    const randomized = fisherYatesShuffle(mappedRawQuestions).map((q) => ({
      id: q.id,
      questionType: q.questionType,
      clauseRef: q.clauseRef,
      questionText: q.questionText,
      shuffledOptions: fisherYatesShuffle(q.options),
    }));
    setQuestions(randomized);
    setCurrentQIdx(0);
    setSelectedOption('');
    setLockedAnswers([]);
    setQuizRemainingSec(assessmentTimeLimitSeconds);
    submittedOnceRef.current = false;
    setPhase('ASSESSMENT');
  };

  const finalizeAssessment = useCallback(
    async (
      finalAnswers: Array<{ questionId: string; selectedOptionText: string }>,
      autoSubmitted: boolean
    ) => {
      if (submittedOnceRef.current) return;
      submittedOnceRef.current = true;
      setSubmitting(true);
      try {
        const res = await submitControlledAssessment({
          trainingId: target.id,
          actualReadingDurationSeconds: readElapsedSec,
          allDocumentsFullyViewed,
          answers: finalAnswers,
          digitalSignatureBy: digitalSig.trim() || target.empName,
          autoSubmittedByTimer: autoSubmitted,
        });
        if (res) {
          setEvalSummary(res.summary);
          setPhase('RESULT');
        } else {
          submittedOnceRef.current = false;
        }
      } finally {
        setSubmitting(false);
      }
    },
    [
      submitControlledAssessment,
      target.id,
      target.empName,
      readElapsedSec,
      allDocumentsFullyViewed,
      digitalSig,
    ]
  );

  // Assessment countdown timer with automatic submit when time expires
  useEffect(() => {
    if (phase !== 'ASSESSMENT' || submitting) return;
    if (quizRemainingSec <= 0) {
      const currentQ = questions[currentQIdx];
      const merged =
        currentQ && selectedOption
          ? [...lockedAnswers, { questionId: currentQ.id, selectedOptionText: selectedOption }]
          : lockedAnswers;
      void finalizeAssessment(merged, true);
      return;
    }
    const timer = window.setInterval(() => setQuizRemainingSec((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(timer);
  }, [phase, quizRemainingSec, submitting, questions, currentQIdx, selectedOption, lockedAnswers, finalizeAssessment]);

  const activeEntry = activeTab ? docCache[activeTab.key] : undefined;
  const activePageIdx = activeTab ? pageIndexByDoc[activeTab.key] ?? 0 : 0;
  const totalPagesCurrent = activeEntry?.pages.length ?? 0;

  const markPageViewed = useCallback((tabKey: string, idx: number, _total: number) => {
    setViewedPagesByDoc((prev) => {
      if (prev[tabKey]?.has(idx)) return prev;
      const next = new Set(prev[tabKey] ?? []);
      next.add(idx);
      return { ...prev, [tabKey]: next };
    });
  }, []);

  // Safely auto-complete short text pages that do not require scrolling (outside render commits)
  useEffect(() => {
    if (phase !== 'READ' || !activeTab || !activeEntry || activeEntry.loading || activeEntry.error) return;
    if (activeEntry.kind === 'PDF') return;
    const el = contentScrollRef.current;
    if (!el) return;
    if (el.scrollHeight <= el.clientHeight + 8) {
      markPageViewed(activeTab.key, activePageIdx, totalPagesCurrent);
      setScrollCompleteByDoc((prev) => {
        if (prev[activeTab.key]) return prev;
        const seen = new Set(viewedPagesByDoc[activeTab.key] ?? []);
        seen.add(activePageIdx);
        if (seen.size >= totalPagesCurrent && totalPagesCurrent > 0) {
          return { ...prev, [activeTab.key]: true };
        }
        return prev;
      });
    }
  }, [phase, activeTab, activeEntry, activePageIdx, totalPagesCurrent, viewedPagesByDoc, markPageViewed]);

  const handleLockAndNext = () => {
    const q = questions[currentQIdx];
    if (!q || !selectedOption) return;
    const nextLocked = [
      ...lockedAnswers,
      { questionId: q.id, selectedOptionText: selectedOption },
    ];
    setLockedAnswers(nextLocked);
    setSelectedOption('');
    if (currentQIdx + 1 < questions.length) {
      setCurrentQIdx((i) => i + 1);
    } else {
      void finalizeAssessment(nextLocked, false);
    }
  };

  return (
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', zIndex: 9999 }}
      className="bg-slate-950/90 flex flex-col"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="bg-white dark:bg-slate-900 w-full h-full flex flex-col overflow-hidden text-xs select-none">
        {/* Slim Pinned Distraction-Free Full-Window Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-[#354A5F] text-white shrink-0">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold flex items-center gap-1.5 truncate">
              <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
              <span className="truncate">{target.topicTitle}</span>
            </h3>
            <div className="text-[11px] text-slate-200 font-mono truncate">
              ID: {target.sopRef || target.trainingNo} · Rev: v{matchedSop?.version ?? target.sopVersion ?? '1.0'} · {target.empName} ({target.empCode})
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Timer / Progress Status */}
            <span className="px-2 py-1 rounded bg-white/10 font-mono text-[11px] font-semibold">
              {isSuperAdminBypass
                ? 'Super Admin Bypass Active'
                : `Time: ${formatMMSS(remainingReadSec)} | Pages: ${viewedPagesAllDocs}/${totalPagesAllDocs}`}
            </span>

            {/* Zoom Controls (- / 100% / +) */}
            <div className="inline-flex items-center rounded border border-white/25 bg-white/10 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.max(70, z - 10))}
                aria-label="Zoom out"
                className="px-2 py-1 hover:bg-white/15"
              >
                -
              </button>
              <button
                type="button"
                onClick={() => setZoomPct(100)}
                className="px-2 py-1 border-x border-white/20 hover:bg-white/15"
              >
                {zoomPct}%
              </button>
              <button
                type="button"
                onClick={() => setZoomPct((z) => Math.min(180, z + 10))}
                aria-label="Zoom in"
                className="px-2 py-1 hover:bg-white/15"
              >
                +
              </button>
            </div>

            {phase === 'READ' && (
              <button
                type="button"
                disabled={!canAcknowledgeComplete}
                onClick={handleAcknowledgeComplete}
                className="px-3 py-1.5 text-[11px] font-semibold rounded bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Acknowledge &amp; Complete
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded bg-white/15 hover:bg-white/25 text-white"
            >
              <X className="w-3.5 h-3.5" /> Close Full Window
            </button>
          </div>
        </div>

        {ackMsg && (
          <div className="px-5 py-1.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-[11px] font-semibold">
            {ackMsg}
          </div>
        )}

        {/* Locked Retraining Notice */}
        {!isSuperAdminBypass && target.retrainingLocked && phase === 'READ' && (
          <div className="mx-5 mt-3 p-2.5 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 flex items-start gap-2 text-[11px]">
            <Lock className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <strong>Assessment Locked — Escalated to Reporting Supervisor &amp; QA Head.</strong>
              <div>{target.retrainingLockReason || 'Maximum allowed attempts reached. QA/HR must unlock retraining.'}</div>
            </div>
          </div>
        )}

        {phase === 'READ' && (
          <>
            {/* Status & Progress Bar (hidden when Super Admin instant bypass active) */}
            {!isSuperAdminBypass && (
              <div className="px-5 py-2 bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px] shrink-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#0A6ED1] dark:text-sky-400">
                    Time Remaining: {formatMMSS(remainingReadSec)} | Pages Viewed: {viewedPagesAllDocs}/{totalPagesAllDocs}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {tabHidden ? (
                      <span className="text-amber-600">⏸ Timer Paused (Tab Inactive)</span>
                    ) : timerDone && allDocumentsFullyViewed ? (
                      <span className="text-emerald-600">✓ Reading Requirements Met</span>
                    ) : (
                      <span className="text-slate-500">Controlled Read-Only (No Download / Print)</span>
                    )}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-slate-200 dark:bg-slate-800 rounded overflow-hidden">
                  <div
                    className={`h-full transition-all ${timerDone ? 'bg-emerald-600' : 'bg-[#0A6ED1]'}`}
                    style={{ width: `${readProgressPct}%` }}
                  />
                </div>
              </div>
            )}

            {/* Document Switcher Tabs (Main SOP + Attached Annexures) */}
            {docTabs.length > 0 && (
              <div className="px-5 py-2 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 overflow-x-auto bg-white dark:bg-slate-900 shrink-0">
                {docTabs.map((tab) => {
                  const isActive = activeTab?.key === tab.key;
                  const done = Boolean(scrollCompleteByDoc[tab.key]);
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveDocKey(tab.key)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded border whitespace-nowrap ${
                        isActive
                          ? 'bg-[#0A6ED1] text-white border-[#0A6ED1]'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {done ? '✓ ' : ''}{tab.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Controlled Document Metadata, Revision Validity & Search Bar */}
            {activeEntry && !activeEntry.loading && !activeEntry.error && (
              <div className="px-5 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono shrink-0">
                <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-300">
                  <span>Doc: <strong>{activeEntry.revisionMeta?.sopNumber ?? matchedSop?.sopNumber ?? target.sopRef ?? '—'}</strong></span>
                  <span>Rev: <strong>v{activeEntry.revisionMeta?.sopVersion ?? matchedSop?.version ?? target.sopVersion ?? '—'}</strong></span>
                  <span>Copy: <strong>{activeEntry.revisionMeta?.controlledCopyNo ?? matchedSop?.controlledCopyNo ?? 'MASTER'}</strong></span>
                  <span>Eff: <strong>{activeEntry.revisionMeta?.effectiveDate ?? matchedSop?.effectiveDate ?? '—'}</strong></span>
                  {activeEntry.sha256Checksum && (
                    <span title={`Full SHA-256: ${activeEntry.sha256Checksum}`}>
                      SHA-256: <strong className="text-emerald-700 dark:text-emerald-400">{activeEntry.sha256Checksum.slice(0, 14)}…</strong>
                    </span>
                  )}
                </div>
                {(activeEntry.kind === 'DOCX_HTML' || activeEntry.kind === 'AUTHORED' || activeEntry.kind === 'TEXT' || activeEntry.kind === 'DOCX_TEXT') && (
                  <div className="flex items-center gap-2">
                    <input
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search in document..."
                      className="px-2 py-0.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 font-sans text-[11px] w-40"
                    />
                    {searchQuery.trim() && (
                      <span className="text-[#0A6ED1] font-semibold">
                        {(() => {
                          const haystack = (activeEntry.pages || []).join('\n').toLowerCase();
                          const needle = searchQuery.trim().toLowerCase();
                          let count = 0;
                          let pos = 0;
                          while ((pos = haystack.indexOf(needle, pos)) !== -1) {
                            count += 1;
                            pos += needle.length;
                          }
                          return `${count} match${count === 1 ? '' : 'es'}`;
                        })()}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Non-Effective / Superseded / Withdrawn Revision Warning */}
            {matchedSop && matchedSop.status !== 'EFFECTIVE' && (
              <div className="mx-5 mt-2 p-2 rounded border border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-[11px] font-semibold flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Revision Status: <strong>{matchedSop.status}</strong> — This is NOT an active effective revision for new training assignments. Historical view only.
                </span>
              </div>
            )}

            {/* Controlled Document Viewport */}
            <div className="flex-1 overflow-hidden flex flex-col px-5 py-3">
              {docTabs.length === 0 ? (
                <div className="p-8 border border-dashed border-rose-300 dark:border-rose-800 bg-rose-50/40 dark:bg-rose-950/20 rounded text-center text-rose-800 dark:text-rose-200 space-y-1.5">
                  <ShieldAlert className="w-6 h-6 mx-auto text-rose-600" />
                  <div className="font-bold">Controlled Document Unavailable — Completion Blocked</div>
                  <div className="text-[11px] max-w-xl mx-auto">
                    No official uploaded PDF/DOCX file or authored procedure content exists for {target.sopRef || 'this assignment'}. Controlled Reading Mode will not generate substitute text. Please upload the official file or complete the SOP editor in EDMS / SAP QM.
                  </div>
                </div>
              ) : activeEntry?.loading ? (
                <div className="py-12 text-center text-slate-500">Loading &amp; verifying checksum of controlled document...</div>
              ) : activeEntry?.error ? (
                <div className="p-5 border border-rose-400 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 rounded text-rose-800 dark:text-rose-200 space-y-1">
                  <div className="font-bold flex items-center gap-2"><ShieldAlert className="w-4 h-4" /> Document Render / Integrity Error — Completion Blocked</div>
                  <div className="text-[11px]">{activeEntry.error}</div>
                </div>
              ) : activeEntry?.kind === 'PDF' ? (
                <div className="flex-1 flex flex-col space-y-2 min-h-[340px]">
                  {activePdfLoading || !activePdfBlobUrl ? (
                    <div className="w-full flex-1 min-h-[320px] border border-slate-200 dark:border-slate-700 rounded bg-slate-100 flex items-center justify-center text-slate-500">
                      Loading &amp; verifying controlled PDF...
                    </div>
                  ) : (
                    <ControlledPdfCanvasViewer
                      pdfSource={activePdfBlobUrl}
                      zoomPct={zoomPct}
                      title={activeTab?.label || 'Controlled PDF'}
                    />
                  )}
                  <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                    <input
                      type="checkbox"
                      checked={Boolean(scrollCompleteByDoc[activeTab.key])}
                      onChange={(e) => {
                        setScrollCompleteByDoc((prev) => ({ ...prev, [activeTab.key]: e.target.checked }));
                        if (e.target.checked) markPageViewed(activeTab.key, 0, 1);
                      }}
                    />
                    I confirm I have read this controlled PDF document in full ({activeTab.fileName}, v{matchedSop?.version ?? target.sopVersion ?? '—'}).
                  </label>
                </div>
              ) : activeEntry?.kind === 'DOCX_HTML' && activeEntry.htmlContent ? (
                <div
                  key={`${activeTab.key}-html`}
                  ref={contentScrollRef}
                  onScroll={(e) => {
                    const el = e.currentTarget;
                    const pct =
                      el.scrollHeight <= el.clientHeight + 8
                        ? 100
                        : ((el.scrollTop + el.clientHeight) / el.scrollHeight) * 100;
                    if (pct >= 96) {
                      markPageViewed(activeTab.key, 0, 1);
                      setScrollCompleteByDoc((prev) => ({ ...prev, [activeTab.key]: true }));
                    }
                  }}
                  className="flex-1 overflow-auto border border-slate-200 dark:border-slate-700 rounded bg-slate-100 dark:bg-slate-950/60 p-4 sm:p-6 select-none"
                >
                  <div
                    style={{ zoom: zoomPct / 100 }}
                    className="mx-auto w-full max-w-[850px] bg-white text-slate-900 border border-slate-200 rounded-sm shadow-md px-6 sm:px-10 py-7 sm:py-9 text-[13px] leading-relaxed"
                  >
                    <div className="text-[10px] font-mono uppercase text-slate-500 mb-4 border-b border-slate-200 pb-1.5">
                      Controlled Word Preview · {activeTab.fileName} · Rev v{matchedSop?.version ?? target.sopVersion ?? '—'} · Sanitized Faithful HTML
                    </div>
                    <div
                      className="space-y-3 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:text-slate-900 [&_h1]:mt-4 [&_h1]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-[#0A4682] [&_h2]:mt-5 [&_h2]:mb-2 [&_h2]:pb-1 [&_h2]:border-b [&_h2]:border-slate-200 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:text-slate-800 [&_h3]:mt-3 [&_p]:my-1.5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6 [&_table]:w-full [&_table]:border-collapse [&_table]:my-4 [&_table]:text-[12px] [&_th]:border [&_th]:border-slate-300 [&_th]:bg-slate-100 [&_th]:text-slate-800 [&_th]:font-semibold [&_th]:p-2 [&_th]:text-left [&_td]:border [&_td]:border-slate-300 [&_td]:p-2 [&_td]:align-top [&_img]:max-w-full [&_img]:h-auto [&_img]:my-3 [&_blockquote]:border-l-2 [&_blockquote]:border-[#0A6ED1] [&_blockquote]:pl-3 [&_blockquote]:italic [&_blockquote]:text-slate-700"
                      dangerouslySetInnerHTML={{ __html: activeEntry.htmlContent }}
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div
                    key={`${activeTab.key}-${activePageIdx}`}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      const pct =
                        el.scrollHeight <= el.clientHeight + 4
                          ? 100
                          : ((el.scrollTop + el.clientHeight) / el.scrollHeight) * 100;
                      if (pct >= 98) {
                        markPageViewed(activeTab.key, activePageIdx, totalPagesCurrent);
                        const seen = new Set(viewedPagesByDoc[activeTab.key] ?? []);
                        seen.add(activePageIdx);
                        if (seen.size >= totalPagesCurrent) {
                          setScrollCompleteByDoc((prev) => ({ ...prev, [activeTab.key]: true }));
                        }
                      }
                    }}
                    ref={contentScrollRef}
                    style={{ fontSize: `${Math.round((12 * zoomPct) / 100)}px` }}
                    className="flex-1 overflow-y-auto border border-slate-200 dark:border-slate-700 rounded p-5 bg-slate-50/40 dark:bg-slate-950/40 whitespace-pre-wrap leading-relaxed"
                  >
                    <div className="text-[10px] font-mono uppercase text-slate-400 mb-2 border-b border-slate-200 dark:border-slate-800 pb-1">
                      Controlled Copy · {activeTab.fileName} · Page {activePageIdx + 1} of {totalPagesCurrent}
                    </div>
                    {activeEntry?.pages[activePageIdx]}
                  </div>
                  {totalPagesCurrent > 1 && (
                    <div className="flex items-center justify-between pt-2 text-[11px]">
                      <button
                        type="button"
                        disabled={activePageIdx <= 0}
                        onClick={() => setPageIndexByDoc((prev) => ({ ...prev, [activeTab.key]: Math.max(0, activePageIdx - 1) }))}
                        className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
                      >
                        ← Prev Page
                      </button>
                      <span className="font-mono text-slate-500">
                        Page {activePageIdx + 1} / {totalPagesCurrent}
                      </span>
                      <button
                        type="button"
                        disabled={activePageIdx + 1 >= totalPagesCurrent}
                        onClick={() => {
                          const nextIdx = Math.min(totalPagesCurrent - 1, activePageIdx + 1);
                          markPageViewed(activeTab.key, nextIdx, totalPagesCurrent);
                          setPageIndexByDoc((prev) => ({ ...prev, [activeTab.key]: nextIdx }));
                        }}
                        className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 rounded disabled:opacity-40"
                      >
                        Next Page →
                      </button>
                    </div>
                  )}
                </>
              )}
              {mappedRawQuestions.length === 0 && docTabs.length > 0 && (
                <div className="mt-2 p-2 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 text-[11px]">
                  No assessment Q&amp;A questions are mapped to {matchedSop?.sopNumber} yet. QA/HR/Admin must add questions inside SOP Setup before assessment can start.
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <button type="button" onClick={onClose} className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded">
                Close
              </button>
              <button
                type="button"
                disabled={!canStartAssessment}
                onClick={handleStartAssessment}
                className="px-4 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Start Assessment
              </button>
            </div>
          </>
        )}

        {phase === 'ASSESSMENT' && questions[currentQIdx] && (
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-[11px]">
              <span className="font-bold text-slate-800 dark:text-white">
                Question {currentQIdx + 1} of {questions.length} · <span className="font-mono text-[#0A6ED1]">{questions[currentQIdx].questionType}</span>
              </span>
              <span className={`inline-flex items-center gap-1 font-mono font-bold ${quizRemainingSec < 60 ? 'text-rose-600' : 'text-[#0A6ED1]'}`}>
                <Clock className="w-3.5 h-3.5" /> Assessment Timer: {formatMMSS(quizRemainingSec)}
              </span>
            </div>

            <div className="p-3 rounded border border-slate-200 dark:border-slate-700 bg-slate-50/40 dark:bg-slate-950/40 space-y-3">
              <div className="text-[10px] font-mono text-slate-400">
                Reference: {questions[currentQIdx].clauseRef} · Locked sequential progression (no back navigation)
              </div>
              <div className="font-semibold text-[13px] text-slate-900 dark:text-white">
                {questions[currentQIdx].questionText}
              </div>
              <div className="space-y-2">
                {questions[currentQIdx].shuffledOptions.map((opt, oIdx) => (
                  <label
                    key={`${questions[currentQIdx].id}-${oIdx}`}
                    className={`flex items-center gap-2 p-2 rounded border cursor-pointer ${
                      selectedOption === opt
                        ? 'border-[#0A6ED1] bg-sky-50/50 dark:bg-sky-950/30'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    <input
                      type="radio"
                      name={`ctrl-q-${questions[currentQIdx].id}`}
                      checked={selectedOption === opt}
                      onChange={() => setSelectedOption(opt)}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            </div>

            {currentQIdx + 1 === questions.length && (
              <div>
                <label className="block font-semibold mb-1">Digital Sign-Off (Full Name) *</label>
                <input
                  value={digitalSig}
                  onChange={(e) => setDigitalSig(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
                />
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={!selectedOption || submitting || (currentQIdx + 1 === questions.length && !digitalSig.trim())}
                onClick={handleLockAndNext}
                className="px-4 py-1.5 font-semibold bg-emerald-600 text-white rounded disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {submitting
                  ? 'Evaluating...'
                  : currentQIdx + 1 < questions.length
                    ? 'Lock Answer & Next →'
                    : 'Sign & Submit Assessment'}
              </button>
            </div>
          </div>
        )}

        {phase === 'RESULT' && evalSummary && (
          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {evalSummary.passFailStatus === 'PASS' ? (
                  <Award className="w-6 h-6 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-rose-600" />
                )}
                <div>
                  <h4 className="text-sm font-bold">
                    {evalSummary.passFailStatus === 'PASS'
                      ? 'Completed & Certified'
                      : 'Assessment Not Passed'}
                  </h4>
                  <div className="text-[11px] text-slate-500">
                    Attempt {evalSummary.attemptNumber} of {evalSummary.maxAllowedAttempts}
                    {evalSummary.autoSubmittedByTimer ? ' · Auto-submitted on timer expiry' : ''}
                  </div>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded font-bold text-xs ${
                  evalSummary.passFailStatus === 'PASS'
                    ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                }`}
              >
                {evalSummary.passFailStatus}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
              <div className="p-3 rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                <div className="text-[10px] uppercase text-slate-500">Total / Attempted</div>
                <div className="text-lg font-bold font-mono">{evalSummary.totalQuestions} / {evalSummary.attemptedCount}</div>
              </div>
              <div className="p-3 rounded border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20">
                <div className="text-[10px] uppercase text-emerald-700 dark:text-emerald-400">Correct</div>
                <div className="text-lg font-bold font-mono text-emerald-700 dark:text-emerald-400">{evalSummary.correctCount}</div>
              </div>
              <div className="p-3 rounded border border-rose-200 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20">
                <div className="text-[10px] uppercase text-rose-700 dark:text-rose-400">Incorrect</div>
                <div className="text-lg font-bold font-mono text-rose-700 dark:text-rose-400">{evalSummary.incorrectCount}</div>
              </div>
              <div className="p-3 rounded border border-sky-200 dark:border-sky-900 bg-sky-50/40 dark:bg-sky-950/20">
                <div className="text-[10px] uppercase text-[#0A6ED1] dark:text-sky-400">Score vs Required</div>
                <div className="text-lg font-bold font-mono text-[#0A6ED1] dark:text-sky-400">
                  {evalSummary.scorePercent}% <span className="text-[11px] font-normal text-slate-500">/ {evalSummary.passingScorePercent}%</span>
                </div>
              </div>
            </div>

            {evalSummary.missedClauses.length > 0 && (
              <div className="p-3 rounded border border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/30 space-y-1">
                <div className="font-bold text-amber-900 dark:text-amber-200">
                  Missed Topic / SOP Clause References (Review Required)
                </div>
                <ul className="list-disc list-inside text-[11px] text-amber-800 dark:text-amber-300">
                  {evalSummary.missedClauses.map((clause) => (
                    <li key={clause} className="font-mono">{clause}</li>
                  ))}
                </ul>
              </div>
            )}

            {evalSummary.retrainingLocked && (
              <div className="p-3 rounded border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 text-[11px] flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <strong>Retraining Locked &amp; Escalated:</strong> Maximum allowed attempts ({evalSummary.maxAllowedAttempts}) reached. An automated alert has been sent to the <strong>Reporting Supervisor</strong> and <strong>QA Head</strong>. Further attempts are blocked until unlocked.
                </div>
              </div>
            )}

            {evalSummary.passFailStatus === 'FAIL' && !evalSummary.retrainingLocked && (
              <div className="p-3 rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-600" />
                <span>Mandatory re-reading has been reset. You must re-read the SOP and Annexures for the required timer duration before attempting again.</span>
              </div>
            )}

            <div className="text-[10px] font-mono text-slate-400">
              Audit Stamp (UTC): {evalSummary.serverTimestamp} · Read Duration: {readElapsedSec}s
            </div>

            <div className="flex justify-end pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 font-semibold bg-[#0A6ED1] text-white rounded"
              >
                Close &amp; Return to Training Matrix
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
