import React, { useMemo, useState } from 'react';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useErp } from '../../context/ErpContext';
import type { SopDocument, SopQuestionType } from '../../types/erp';

interface SopQuestionsSetupSectionProps {
  sop: SopDocument;
}

export const SopQuestionsSetupSection: React.FC<SopQuestionsSetupSectionProps> = ({ sop }) => {
  const {
    isSuperSuperAdmin,
    activeUser,
    can,
    sopQuestions,
    saveSopAssessmentConfig,
    saveSopQuestion,
    importSopQuestions,
    deleteSopQuestion,
    notify,
  } = useErp();

  const canConfigure =
    isSuperSuperAdmin ||
    Boolean(activeUser?.isSuperAdmin) ||
    can('qm', 'edit') ||
    can('training', 'edit') ||
    can('hcm', 'edit');

  const mappedQuestions = useMemo(
    () => sopQuestions.filter((q) => q.sopId === sop.id || q.sopNumber === sop.sopNumber),
    [sopQuestions, sop.id, sop.sopNumber]
  );

  const [minReadingSeconds, setMinReadingSeconds] = useState(sop.minReadingSeconds ?? 300);
  const [passingScorePercent, setPassingScorePercent] = useState(sop.passingScorePercent ?? 80);
  const [assessmentTimeLimitSeconds, setAssessmentTimeLimitSeconds] = useState(
    sop.assessmentTimeLimitSeconds ?? 600
  );
  const [maxAllowedAttempts, setMaxAllowedAttempts] = useState(sop.maxAllowedAttempts ?? 3);

  const [qType, setQType] = useState<SopQuestionType>('MCQ');
  const [clauseRef, setClauseRef] = useState('Sec 1.0');
  const [annexureId, setAnnexureId] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [optionsText, setOptionsText] = useState('');
  const [correctIdx, setCorrectIdx] = useState(0);
  const [importError, setImportError] = useState('');

  if (!canConfigure) return null;

  const handleSaveConfig = async () => {
    await saveSopAssessmentConfig({
      sopId: sop.id,
      minReadingSeconds,
      passingScorePercent,
      assessmentTimeLimitSeconds,
      maxAllowedAttempts,
    });
  };

  const handleAddQuestion = async () => {
    const parsedOptions =
      qType === 'TRUE_FALSE'
        ? ['True', 'False']
        : optionsText
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean);
    if (!questionText.trim() || parsedOptions.length < 2) {
      notify('Enter question text and at least 2 options (one per line).', 'error');
      return;
    }
    const safeCorrect = Math.max(0, Math.min(parsedOptions.length - 1, correctIdx));
    const saved = await saveSopQuestion({
      sopId: sop.id,
      annexureId: annexureId || undefined,
      clauseRef: clauseRef.trim() || sop.sopNumber,
      questionType: qType,
      questionText: questionText.trim(),
      options: parsedOptions,
      correctOptionIndex: safeCorrect,
    });
    if (saved) {
      setQuestionText('');
      setOptionsText('');
      setCorrectIdx(0);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportError('');
    try {
      const text = await file.text();
      let parsed: Array<{
        annexureId?: string;
        clauseRef: string;
        questionType: SopQuestionType;
        questionText: string;
        options: string[];
        correctOptionIndex: number;
      }> = [];

      if (file.name.toLowerCase().endsWith('.json')) {
        const raw = JSON.parse(text);
        if (!Array.isArray(raw)) throw new Error('JSON must be an array of question objects.');
        parsed = raw.map((r) => ({
          annexureId: r.annexureId || undefined,
          clauseRef: String(r.clauseRef || sop.sopNumber),
          questionType: (['MCQ', 'TRUE_FALSE', 'SCENARIO'].includes(String(r.questionType).toUpperCase())
            ? String(r.questionType).toUpperCase()
            : 'MCQ') as SopQuestionType,
          questionText: String(r.questionText || r.q || ''),
          options: Array.isArray(r.options) ? r.options.map(String) : ['True', 'False'],
          correctOptionIndex: Number(r.correctOptionIndex ?? r.correct ?? 0),
        }));
      } else {
        // Simple CSV: questionType,clauseRef,questionText,opt1|opt2|opt3,correctIndex
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const start = lines[0]?.toLowerCase().includes('questiontext') ? 1 : 0;
        for (const line of lines.slice(start)) {
          const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
          if (cols.length < 5) continue;
          parsed.push({
            clauseRef: cols[1] || sop.sopNumber,
            questionType: (['MCQ', 'TRUE_FALSE', 'SCENARIO'].includes(cols[0].toUpperCase())
              ? cols[0].toUpperCase()
              : 'MCQ') as SopQuestionType,
            questionText: cols[2],
            options: cols[3].split('|').map((o) => o.trim()).filter(Boolean),
            correctOptionIndex: Number(cols[4]) || 0,
          });
        }
      }
      if (parsed.length === 0) {
        setImportError('No valid questions found in file.');
        return;
      }
      await importSopQuestions({ sopId: sop.id, questions: parsed });
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to parse Q&A import file.');
    }
  };

  return (
    <div className="space-y-3 border border-slate-200 dark:border-slate-800 rounded p-3 bg-slate-50/40 dark:bg-slate-950/30 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="font-bold uppercase text-[10px] text-slate-500">
          Training Reading Rules &amp; Mapped Assessment Q&amp;A ({mappedQuestions.length})
        </div>
        <label className="inline-flex items-center gap-1 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded cursor-pointer font-semibold text-[11px] bg-white dark:bg-slate-900">
          <Upload className="w-3 h-3" /> Import Q&amp;A (.json / .csv)
          <input type="file" accept=".json,.csv" className="hidden" onChange={(e) => void handleImportFile(e)} />
        </label>
      </div>
      {importError && <div className="text-rose-600 text-[11px] font-medium">{importError}</div>}

      {/* Assessment Rules */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
        <div>
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Min Read (sec)</label>
          <input
            type="number"
            min={10}
            value={minReadingSeconds}
            onChange={(e) => setMinReadingSeconds(Number(e.target.value))}
            className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Pass Score (%)</label>
          <input
            type="number"
            min={1}
            max={100}
            value={passingScorePercent}
            onChange={(e) => setPassingScorePercent(Number(e.target.value))}
            className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Quiz Timer (sec)</label>
          <input
            type="number"
            min={60}
            value={assessmentTimeLimitSeconds}
            onChange={(e) => setAssessmentTimeLimitSeconds(Number(e.target.value))}
            className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
        </div>
        <div>
          <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">Max Attempts</label>
          <input
            type="number"
            min={1}
            max={10}
            value={maxAllowedAttempts}
            onChange={(e) => setMaxAllowedAttempts(Number(e.target.value))}
            className="w-full px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSaveConfig()}
          className="px-2.5 py-1.5 text-[11px] font-semibold bg-[#0A6ED1] text-white rounded"
        >
          Save Rules
        </button>
      </div>

      {/* Add Question Form */}
      <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <select
            value={qType}
            onChange={(e) => {
              setQType(e.target.value as SopQuestionType);
              setCorrectIdx(0);
            }}
            className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]"
          >
            <option value="MCQ">Multiple Choice (MCQ)</option>
            <option value="TRUE_FALSE">True / False</option>
            <option value="SCENARIO">Scenario Check</option>
          </select>
          <input
            value={clauseRef}
            onChange={(e) => setClauseRef(e.target.value)}
            placeholder="SOP Clause / Section (e.g., Sec 4.2)"
            className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono text-[11px]"
          />
          <select
            value={annexureId}
            onChange={(e) => setAnnexureId(e.target.value)}
            className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]"
          >
            <option value="">Main SOP ({sop.sopNumber})</option>
            {(sop.annexures ?? []).map((ax) => (
              <option key={ax.id} value={ax.id}>
                {ax.annexureNo}: {ax.title}
              </option>
            ))}
          </select>
        </div>
        <input
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          placeholder="Enter question or scenario prompt..."
          className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]"
        />
        {qType !== 'TRUE_FALSE' && (
          <textarea
            rows={3}
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder="Enter answer options (one per line)..."
            className="w-full px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 text-[11px]"
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px]">
            <span className="font-semibold">Correct Option Index (0-based):</span>
            {qType === 'TRUE_FALSE' ? (
              <select
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
                className="px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950"
              >
                <option value={0}>0 — True</option>
                <option value={1}>1 — False</option>
              </select>
            ) : (
              <input
                type="number"
                min={0}
                value={correctIdx}
                onChange={(e) => setCorrectIdx(Number(e.target.value))}
                className="w-16 px-2 py-1 border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-950 font-mono"
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleAddQuestion()}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-emerald-600 text-white rounded"
          >
            <Plus className="w-3 h-3" /> Add Question
          </button>
        </div>
      </div>

      {/* Configured Questions List */}
      {mappedQuestions.length > 0 && (
        <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded bg-white dark:bg-slate-900">
          {mappedQuestions.map((q, idx) => (
            <div key={q.id} className="px-2.5 py-1.5 flex items-start justify-between gap-2 text-[11px]">
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 dark:text-white">
                  Q{idx + 1} [{q.questionType}] <span className="font-mono text-[#0A6ED1]">{q.clauseRef}</span>
                </div>
                <div className="text-slate-600 dark:text-slate-300 truncate">{q.questionText}</div>
              </div>
              <button
                type="button"
                onClick={() => void deleteSopQuestion(q.id)}
                className="p-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 rounded shrink-0"
                title="Remove question"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
