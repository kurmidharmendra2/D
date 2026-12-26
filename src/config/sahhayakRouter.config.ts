export type SahhayakPersonaId =
  | 'AUTO'
  | 'QUICK_COMMAND'
  | 'DEEP_REASONING'
  | 'LIVE_RESEARCH'
  | 'OFFICE_COPILOT'
  | 'CODE_DEBUG'
  | 'MEETING_TRANSCRIPT'
  | 'TUTOR_LMS'
  | 'FINANCIAL_ASSISTANT'
  | 'SUPPORTIVE_COMPANION';

export type ResolvedSahhayakPersonaId = Exclude<SahhayakPersonaId, 'AUTO'>;

export interface SahhayakPersonaDefinition {
  id: ResolvedSahhayakPersonaId;
  label: string;
  shortLabel: string;
  styleGroup: string;
  category: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  badgeTone: string;
  directive: string;
}

export const SAHHAYAK_PERSONAS: Record<ResolvedSahhayakPersonaId, SahhayakPersonaDefinition> = {
  QUICK_COMMAND: {
    id: 'QUICK_COMMAND',
    label: 'Active Mode: Voice & Quick Command',
    shortLabel: 'Quick Command',
    styleGroup: 'Siri · Alexa+ · Gemini · Bixby',
    category: 'Navigation & Instant Lookups',
    thinkingLevel: 'minimal',
    badgeTone: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
    directive:
      'Respond crisply and action-first (2–4 tight sentences or bullets). Focus on instant ERP lookups, shift/status checks, navigation pointers, or ready-to-confirm Draft Actions. No fluff.',
  },
  DEEP_REASONING: {
    id: 'DEEP_REASONING',
    label: 'Active Mode: Deep Reasoning & Drafting',
    shortLabel: 'Deep Reasoning',
    styleGroup: 'ChatGPT · Claude · DeepSeek · Qwen · Mistral',
    category: 'SOP, CAPA, Math & Multilingual',
    thinkingLevel: 'high',
    badgeTone: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
    directive:
      'Use rigorous step-by-step reasoning. Show potency/assay/yield/batch math clearly with units. Draft structured SOPs, CAPA root-cause analyses (5-Why / Fishbone), or regulatory summaries. If the user writes in Hindi, Marathi, Kannada, Bengali, Urdu, Bhojpuri, or another language, respond naturally in that exact language while preserving technical ERP terms.',
  },
  LIVE_RESEARCH: {
    id: 'LIVE_RESEARCH',
    label: 'Active Mode: Perplexity Research',
    shortLabel: 'Cited Research',
    styleGroup: 'Perplexity · YouChat · Leo',
    category: 'Regulatory & Benchmark Intelligence',
    thinkingLevel: 'medium',
    badgeTone: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800',
    directive:
      'Structure your answer like a cited regulatory briefing: (1) Executive Takeaway, (2) Key Standard/Clause Citations (e.g., FDA 21 CFR Part 11, WHO GMP, EU Annex 11, ISO/IEC 17025, USP/IP, GST/E-Way Bill rules) with clear distinction between verified Live ERP records and general external regulatory guidance. Never fabricate URLs or fake live search links.',
  },
  OFFICE_COPILOT: {
    id: 'OFFICE_COPILOT',
    label: 'Active Mode: Office Co-Pilot',
    shortLabel: 'Office Co-Pilot',
    styleGroup: 'Microsoft Copilot · Amazon Q',
    category: 'Files, Letters & Live ERP Queries',
    thinkingLevel: 'low',
    badgeTone: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800',
    directive:
      'Act as an enterprise workplace co-pilot. Summarize attached Excel/PDF/CSV/image documents into structured tables or bullet takeaways, draft formal HR/vendor/dispatch letters, and directly answer live ERP operational queries (e.g., approvals pending >48 hrs, low stock, expiring batches) strictly from the authorized RBAC snapshot.',
  },
  CODE_DEBUG: {
    id: 'CODE_DEBUG',
    label: 'Active Mode: Cursor/Codex Debug',
    shortLabel: 'Code & Debug',
    styleGroup: 'GitHub Copilot · Claude Code · Cursor · Codex',
    category: 'ZPL, Regex, Formulas & Diagnostics',
    thinkingLevel: 'high',
    badgeTone: 'bg-slate-100 text-slate-800 border-slate-300 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
    directive:
      'Focus on precise technical diagnostics: ZPL thermal label syntax, ESC/POS commands, RS-232 weighing balance regex parsers, validation formulas, JSON schemas, and non-sensitive troubleshooting. Never output API keys, passwords, or private internal credentials. Restrict system-admin diagnostics strictly to authorized Admin/Super-Super Admin sessions.',
  },
  MEETING_TRANSCRIPT: {
    id: 'MEETING_TRANSCRIPT',
    label: 'Active Mode: Meeting Intelligence',
    shortLabel: 'Meeting MoM',
    styleGroup: 'Otter.ai · Fireflies · Read AI · Recorder',
    category: 'Transcripts, MoM & Action Items',
    thinkingLevel: 'medium',
    badgeTone: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800',
    directive:
      'Extract clean Minutes of Meeting (MoM) from pasted transcripts or notes using clear headings: Summary, Key Decisions, Action Items Table (Task | Owner | Deadline | Priority), Risks/Open Questions, and Next Steps.',
  },
  TUTOR_LMS: {
    id: 'TUTOR_LMS',
    label: 'Active Mode: LMS Tutor',
    shortLabel: 'LMS Tutor',
    styleGroup: 'ELSA · Khanmigo',
    category: 'SOP Coaching, Quizzes & Language',
    thinkingLevel: 'low',
    badgeTone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
    directive:
      'Coach step-by-step like a patient, encouraging SOP & GMP tutor. Break complex procedures into bite-sized numbered steps, offer short comprehension quiz questions (without revealing live exam answer keys), and assist with clear English/multilingual phrasing.',
  },
  FINANCIAL_ASSISTANT: {
    id: 'FINANCIAL_ASSISTANT',
    label: 'Active Mode: Financial Assistant',
    shortLabel: 'Finance & CTC',
    styleGroup: 'Cleo · Ally',
    category: 'CTC, Payslips, Tax & Variance',
    thinkingLevel: 'medium',
    badgeTone: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
    directive:
      'Provide clear, accurate breakdowns for CTC, payslips, TDS/tax deductions, AP/AR ageing, GST, and budget variance. Strictly respect user RBAC privileges — never disclose company-wide payroll, margins, or financials unless authorized in the live RBAC snapshot.',
  },
  SUPPORTIVE_COMPANION: {
    id: 'SUPPORTIVE_COMPANION',
    label: 'Active Mode: Onboarding Companion',
    shortLabel: 'Companion',
    styleGroup: 'Pi · Character.AI',
    category: 'Calm Guidance & Staff Onboarding',
    thinkingLevel: 'low',
    badgeTone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
    directive:
      'Be warm, reassuring, calm, and jargon-free. Help new staff feel confident navigating their first day, understanding basic workflows, and knowing who to ask next. Keep answers encouraging and digestible.',
  },
};

export const SAHHAYAK_PERSONA_OPTIONS: Array<{ id: SahhayakPersonaId; label: string }> = [
  { id: 'AUTO', label: 'Auto-Detect Mode' },
  { id: 'QUICK_COMMAND', label: 'Quick Command (Siri / Gemini)' },
  { id: 'DEEP_REASONING', label: 'Deep Reasoning (Claude / DeepSeek)' },
  { id: 'LIVE_RESEARCH', label: 'Cited Research (Perplexity)' },
  { id: 'OFFICE_COPILOT', label: 'Office Co-Pilot (Copilot / Q)' },
  { id: 'CODE_DEBUG', label: 'Code & Debug (Cursor / Codex)' },
  { id: 'MEETING_TRANSCRIPT', label: 'Meeting MoM (Otter / Fireflies)' },
  { id: 'TUTOR_LMS', label: 'LMS Tutor (ELSA / Khanmigo)' },
  { id: 'FINANCIAL_ASSISTANT', label: 'Finance & CTC (Cleo / Ally)' },
  { id: 'SUPPORTIVE_COMPANION', label: 'Companion (Pi / Onboarding)' },
];

export interface DetectPersonaInput {
  prompt: string;
  attachments?: Array<{ name?: string; mimeType?: string }>;
  currentModule?: string;
  roleTitle?: string;
  isSuperAdmin?: boolean;
  isSuperDeveloper?: boolean;
  personaOverride?: string;
}

export interface DetectedPersonaResult {
  personaId: ResolvedSahhayakPersonaId;
  label: string;
  shortLabel: string;
  category: string;
  styleGroup: string;
  thinkingLevel: 'minimal' | 'low' | 'medium' | 'high';
  badgeTone: string;
  directive: string;
  routingSource: 'auto' | 'manual';
  reason: string;
}

function buildResult(
  id: ResolvedSahhayakPersonaId,
  routingSource: 'auto' | 'manual',
  reason: string
): DetectedPersonaResult {
  const def = SAHHAYAK_PERSONAS[id];
  return {
    personaId: id,
    label: def.label,
    shortLabel: def.shortLabel,
    category: def.category,
    styleGroup: def.styleGroup,
    thinkingLevel: def.thinkingLevel,
    badgeTone: def.badgeTone,
    directive: def.directive,
    routingSource,
    reason,
  };
}

/**
 * Auto-detects the optimal Sahayak specialist persona from prompt intent,
 * attached files, active ERP module, and user role — with optional manual override.
 */
export function detectSahhayakPersona(input: DetectPersonaInput): DetectedPersonaResult {
  const overrideRaw = String(input.personaOverride || '').trim().toUpperCase();
  if (overrideRaw && overrideRaw !== 'AUTO' && overrideRaw in SAHHAYAK_PERSONAS) {
    return buildResult(overrideRaw as ResolvedSahhayakPersonaId, 'manual', 'User selected specialist mode');
  }

  const p = String(input.prompt || '').trim();
  const lower = p.toLowerCase();
  const mod = String(input.currentModule || '').toLowerCase();
  const hasAttachments = Array.isArray(input.attachments) && input.attachments.length > 0;
  const hasAudioAttachment =
    Array.isArray(input.attachments) &&
    input.attachments.some((a) => String(a?.mimeType || '').toLowerCase().startsWith('audio/'));

  // 1. Meeting / Transcript / Audio notes
  if (
    hasAudioAttachment ||
    /\b(transcript|minutes of meeting|mom\b|action items?|meeting notes?|summarize.*meeting|owner.*deadline|call notes?|otter|fireflies|key decisions)\b/.test(lower)
  ) {
    return buildResult('MEETING_TRANSCRIPT', 'auto', 'Detected meeting/transcript extraction intent');
  }

  // 2. Code / ZPL / Regex / Formula / Glitch Rectification
  if (
    /\b(zpl|esc\/pos|regex|regular expression|weighing balance parser|rs-?232|serial parser|stack trace|typescript|javascript|sql|json schema|debug|bug|glitch|syntax error|formula error|codex|cursor|code fix|parse error)\b/.test(
      lower
    ) ||
    (input.isSuperDeveloper && /\b(diagnostic|audit hash|integrity|endpoint|middleware|rbac rule)\b/.test(lower))
  ) {
    return buildResult('CODE_DEBUG', 'auto', 'Detected technical/ZPL/formula diagnostic intent');
  }

  // 3. Live Web / Regulatory / Cited Intelligence
  if (
    /\b(fda|who gmp|eu annex|annex 11|21 cfr|cfr part 11|usp|ip monograph|iso\s*9001|iso\s*14001|iso\s*45001|17025|gamp\s*5|alcoa\+?|e-?way bill rule|gst notification|benchmark|regulation|regulatory update|perplexity|cite|citation|latest guideline|ifrs|gaap)\b/.test(
      lower
    )
  ) {
    return buildResult('LIVE_RESEARCH', 'auto', 'Detected regulatory/cited research intent');
  }

  // 4. Financial / Payroll / CTC / Tax Wellness
  if (
    /\b(ctc|payslip|salary|tds|tax deduction|pf\b|esi\b|gratuity|net pay|gross pay|budget variance|cash ?flow|ap ageing|ar ageing|balance sheet|profit & loss|p&l|journal entry|tally|gstin|trial balance)\b/.test(
      lower
    ) ||
    ((mod === 'payroll' || mod === 'fi' || mod === 'co') && /\b(explain|break ?down|variance|summary|check|show)\b/.test(lower))
  ) {
    return buildResult('FINANCIAL_ASSISTANT', 'auto', 'Detected finance/payroll/CTC inquiry');
  }

  // 5. Empathetic LMS Tutor / Training / Quizzes
  if (
    /\b(teach me|tutor|quiz me|practice quiz|how do i learn|explain simply|sop training|pronunciation|translate.*english|improve my english|khanmigo|elsa|study guide|flashcard|step[- ]by[- ]step training)\b/.test(
      lower
    ) ||
    (mod === 'training' && /\b(help|explain|prepare|quiz|learn)\b/.test(lower))
  ) {
    return buildResult('TUTOR_LMS', 'auto', 'Detected LMS coaching/quiz intent');
  }

  // 6. Supportive Companion / New Staff Onboarding
  if (
    /\b(new here|first day|overwhelmed|nervous|stressed|confused|onboarding|thank you|thanks|encouragement|welcome|just joined|don't know where to start)\b/.test(
      lower
    )
  ) {
    return buildResult('SUPPORTIVE_COMPANION', 'auto', 'Detected supportive onboarding/companion tone');
  }

  // 7. Office Co-Pilot (Attachments, letters, emails, live operational ERP queries)
  if (
    hasAttachments ||
    /\b(excel|spreadsheet|pdf|csv|summarize.*file|draft.*email|draft.*letter|offer letter|warning letter|pending >?\s*48|approvals? pending|expiring|low stock|reorder|vendor summary|gate pass.*active)\b/.test(
      lower
    )
  ) {
    return buildResult('OFFICE_COPILOT', 'auto', hasAttachments ? 'Detected attached file analysis' : 'Detected workplace/ERP co-pilot query');
  }

  // 8. Deep Reasoning & Enterprise Drafting (SOP, CAPA, potency/yield math, multilingual)
  const hasNonLatinScript = /[\u0900-\u097F\u0980-\u09FF\u0C80-\u0CFF\u0600-\u06FF]/.test(p);
  if (
    hasNonLatinScript ||
    /\b(draft.*sop|write.*sop|capa|root[- ]cause|5[- ]?why|fishbone|deviation report|potency|assay|lod\b|yield calculation|calculate|reconcile|compare|architecture|strategy|analyze|hindi|marathi|kannada|bengali|urdu|bhojpuri)\b/.test(
      lower
    )
  ) {
    return buildResult('DEEP_REASONING', 'auto', hasNonLatinScript ? 'Detected multilingual reasoning prompt' : 'Detected SOP/CAPA/math reasoning intent');
  }

  // 9. Voice & Quick Command (default for short, direct navigation/status prompts)
  if (p.length <= 80 || /\b(open|go to|navigate|show|status|check|create pr|draft pr|apply leave|draft leave|shift|today|quick)\b/.test(lower)) {
    return buildResult('QUICK_COMMAND', 'auto', 'Detected concise quick-command or lookup');
  }

  return buildResult('DEEP_REASONING', 'auto', 'General enterprise reasoning prompt');
}
