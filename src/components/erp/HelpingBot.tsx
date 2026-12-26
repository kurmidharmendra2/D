import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Mic,
  MicOff,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useErp, type ChatAttachmentInput } from '../../context/ErpContext';
import {
  SAHHAYAK_PERSONA_OPTIONS,
  detectSahhayakPersona,
  type SahhayakPersonaId,
} from '../../config/sahhayakRouter.config';
import type { LeaveRequest, SahayakDraftAction } from '../../types/erp';

type VoicePersona = 'Kore' | 'Zephyr' | 'Puck' | 'Charon' | 'Fenrir';

interface DisplayAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  attachments?: DisplayAttachment[];
  draftAction?: SahayakDraftAction;
  draftSubmitted?: boolean;
  personaLabel?: string;
  personaBadgeTone?: string;
  routingSource?: 'auto' | 'manual';
  isError?: boolean;
}

interface SpeechRecognitionResultItem {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  length: number;
  [index: number]: SpeechRecognitionResultItem;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
  resultIndex?: number;
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

const MAX_ATTACHMENTS = 4;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_EXTS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'xlsx', 'xls', 'csv', 'txt']);

function inferMimeType(file: File): string {
  if (file.type && file.type.trim()) return file.type;
  const ext = file.name.toLowerCase().split('.').pop() || '';
  if (ext === 'png') return 'image/png';
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'gif') return 'image/gif';
  if (ext === 'pdf') return 'application/pdf';
  if (ext === 'xlsx') return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (ext === 'xls') return 'application/vnd.ms-excel';
  if (ext === 'csv') return 'text/csv';
  return 'text/plain';
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

function base64WavToObjectUrl(base64: string, mimeType = 'audio/wav'): string {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  return URL.createObjectURL(blob);
}

const VOICE_OPTIONS: Array<{ value: VoicePersona; label: string }> = [
  { value: 'Kore', label: 'Kore (Warm)' },
  { value: 'Zephyr', label: 'Zephyr (Clear)' },
  { value: 'Puck', label: 'Puck (Bright)' },
  { value: 'Charon', label: 'Charon (Deep)' },
  { value: 'Fenrir', label: 'Fenrir (Bold)' },
];

const QUICK_PROMPTS = [
  'Show pending approvals older than 48 hours',
  'Inventory below reorder level or expiring soon',
  'Summarize pending QC releases and gate passes',
  'Draft a PR for 500 kg Paracetamol API',
  'How does the 3-attempt 3-hour login lockout work?',
  'How do I explore ORG-DEMO in Guest Sandbox?',
];

export const HelpingBot: React.FC<{ currentModule?: string }> = ({ currentModule = 'home' }) => {
  const { askHelpingBot, synthesizeHelpingBotVoice, activeUser, can, createPr, createLeaveRequest, notify } = useErp();

  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [voiceLang, setVoiceLang] = useState<'en-IN' | 'en-US' | 'hi-IN'>('en-IN');
  const [voicePersona, setVoicePersona] = useState<VoicePersona>('Kore');
  const [personaOverride, setPersonaOverride] = useState<SahhayakPersonaId>('AUTO');
  const [activeModeLabel, setActiveModeLabel] = useState<string>('Active Mode: Auto-Detect');
  const [activeModeTone, setActiveModeTone] = useState<string>(
    'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
  );
  const [executingAction, setExecutingAction] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('');
  const [pendingFiles, setPendingFiles] = useState<ChatAttachmentInput[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Hello! I am Sahayak with Smart Auto-Intent Routing, neural Gemini voice, and document/image analysis. Ask quick ERP commands, SOP/CAPA math, regulatory citations, Excel/PDF summaries, ZPL/regex debugging, meeting MoM extraction, LMS coaching, or CTC/payroll help — all strictly respecting your permissions.',
    },
  ]);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const activeEngineRef = useRef<'neural' | 'browser' | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const speechSupported = Boolean(getSpeechRecognitionCtor());
  const browserTtsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const cleanupAudio = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.onpause = null;
      audioRef.current.onplay = null;
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  };

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading, open]);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup
      }
      cleanupAudio();
      if (browserTtsSupported) {
        window.speechSynthesis.cancel();
      }
    };
  }, [browserTtsSupported]);

  const stopSpeaking = () => {
    cleanupAudio();
    if (browserTtsSupported) {
      window.speechSynthesis.cancel();
    }
    activeEngineRef.current = null;
    setSpeaking(false);
    setPaused(false);
    setTtsLoading(false);
  };

  const pauseOrResumeSpeaking = () => {
    if (!speaking) return;
    if (activeEngineRef.current === 'neural' && audioRef.current) {
      if (paused) {
        void audioRef.current.play();
        setPaused(false);
      } else {
        audioRef.current.pause();
        setPaused(true);
      }
      return;
    }
    if (activeEngineRef.current === 'browser' && browserTtsSupported) {
      if (paused) {
        window.speechSynthesis.resume();
        setPaused(false);
      } else {
        window.speechSynthesis.pause();
        setPaused(true);
      }
    }
  };

  const speakWithBrowserFallback = (cleaned: string) => {
    if (!browserTtsSupported) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(cleaned);
    utterance.lang = voiceLang;
    utterance.rate = 0.98;
    activeEngineRef.current = 'browser';
    utterance.onstart = () => {
      setSpeaking(true);
      setPaused(false);
    };
    utterance.onend = () => {
      setSpeaking(false);
      setPaused(false);
      activeEngineRef.current = null;
    };
    utterance.onerror = () => {
      setSpeaking(false);
      setPaused(false);
      activeEngineRef.current = null;
    };
    window.speechSynthesis.speak(utterance);
  };

  const speakText = async (rawText: string) => {
    stopSpeaking();
    const cleaned = rawText.replace(/[*_`#]/g, '').trim();
    if (!cleaned) return;

    setTtsLoading(true);
    const ttsRes = await synthesizeHelpingBotVoice({
      text: cleaned.slice(0, 2200),
      voice: voicePersona,
      language: voiceLang,
    });
    setTtsLoading(false);

    if (ttsRes.ok && ttsRes.audioBase64) {
      try {
        const url = base64WavToObjectUrl(ttsRes.audioBase64, ttsRes.mimeType || 'audio/wav');
        const audio = new Audio(url);
        audioUrlRef.current = url;
        audioRef.current = audio;
        activeEngineRef.current = 'neural';
        audio.onplay = () => {
          setSpeaking(true);
          setPaused(false);
        };
        audio.onpause = () => {
          if (!audio.ended) setPaused(true);
        };
        audio.onended = () => {
          cleanupAudio();
          activeEngineRef.current = null;
          setSpeaking(false);
          setPaused(false);
        };
        audio.onerror = () => {
          cleanupAudio();
          speakWithBrowserFallback(cleaned);
        };
        await audio.play();
        return;
      } catch {
        cleanupAudio();
      }
    }

    // Graceful fallback to browser Web Speech synthesis
    speakWithBrowserFallback(cleaned);
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    if (selected.length === 0) return;

    setVoiceStatus('');
    const next: ChatAttachmentInput[] = [...pendingFiles];

    for (const file of selected) {
      if (next.length >= MAX_ATTACHMENTS) {
        setVoiceStatus(`Up to ${MAX_ATTACHMENTS} files can be attached per message.`);
        break;
      }
      const ext = file.name.toLowerCase().split('.').pop() || '';
      if (!ALLOWED_EXTS.has(ext)) {
        setVoiceStatus(`Unsupported file "${file.name}". Use PNG, JPG, WEBP, GIF, PDF, XLSX, XLS, CSV, or TXT.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        setVoiceStatus(`"${file.name}" exceeds the 5 MB attachment limit.`);
        continue;
      }
      try {
        const dataBase64 = await readFileAsBase64(file);
        next.push({
          name: file.name,
          mimeType: inferMimeType(file),
          dataBase64,
          sizeBytes: file.size,
        });
      } catch {
        setVoiceStatus(`Could not read "${file.name}".`);
      }
    }
    setPendingFiles(next);
  };

  const removeAttachment = (idx: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== idx));
  };

  const sendQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    const attached = [...pendingFiles];
    if ((!q && attached.length === 0) || loading) return;

    const effectiveQuestion = q || 'Please analyze the attached file(s) and explain key findings.';

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: effectiveQuestion,
      attachments: attached.map((f) => ({
        name: f.name,
        mimeType: f.mimeType,
        sizeBytes: f.sizeBytes ?? 0,
      })),
    };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setPendingFiles([]);
    setInterimTranscript('');
    setVoiceStatus('');
    setLoading(true);

    const previewPersona = detectSahhayakPersona({
      prompt: effectiveQuestion,
      attachments: attached.map((f) => ({ name: f.name, mimeType: f.mimeType })),
      currentModule,
      roleTitle: activeUser?.roleTitle,
      isSuperAdmin: activeUser?.isSuperAdmin,
      isSuperDeveloper: activeUser?.isSuperDeveloper,
      personaOverride,
    });
    setActiveModeLabel(previewPersona.label);
    setActiveModeTone(previewPersona.badgeTone);

    const historyPayload = nextMessages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    const res = await askHelpingBot({
      question: effectiveQuestion,
      history: historyPayload,
      currentModule,
      attachments: attached.length > 0 ? attached : undefined,
      personaOverride,
    });

    setLoading(false);

    if (res.ok && res.reply) {
      if (res.activePersonaLabel) setActiveModeLabel(res.activePersonaLabel);
      if (res.personaBadgeTone) setActiveModeTone(res.personaBadgeTone);
      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.reply,
        draftAction: res.draftAction,
        personaLabel: res.personaShortLabel || previewPersona.shortLabel,
        personaBadgeTone: res.personaBadgeTone || previewPersona.badgeTone,
        routingSource: res.routingSource || previewPersona.routingSource,
      };
      setMessages((prev) => [...prev, botMsg]);
      if (autoSpeak) {
        void speakText(res.reply);
      }
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: res.error || 'Could not reach Gemini assistant right now.',
          isError: true,
        },
      ]);
    }
  };

  const toggleVoiceListen = () => {
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop error
      }
      setListening(false);
      setInterimTranscript('');
      setVoiceStatus('');
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setVoiceStatus('Voice input requires a browser with Web Speech API (Chrome / Edge / Safari).');
      return;
    }

    stopSpeaking();
    setInterimTranscript('');
    try {
      const rec = new Ctor();
      rec.lang = voiceLang;
      rec.interimResults = true;
      rec.maxAlternatives = 1;
      let latestFinal = '';
      rec.onresult = (event) => {
        let interim = '';
        let finalText = '';
        for (let i = 0; i < event.results.length; i++) {
          const item = event.results[i];
          const text = item?.[0]?.transcript || '';
          if (item.isFinal) {
            finalText += `${text} `;
          } else {
            interim += `${text} `;
          }
        }
        if (finalText.trim()) latestFinal = finalText.trim();
        setInterimTranscript((finalText + interim).trim());
        if (finalText.trim()) {
          setListening(false);
          setVoiceStatus('');
          setInterimTranscript('');
          void sendQuestion(finalText.trim());
        }
      };
      rec.onerror = (event) => {
        setListening(false);
        setInterimTranscript('');
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceStatus('Microphone blocked. Allow mic permission in browser settings or type below.');
        } else if (event.error === 'no-speech') {
          setVoiceStatus('No speech detected. Tap Mic and speak closer to the microphone.');
        } else {
          setVoiceStatus('Could not capture voice clearly. Please retry or type your question.');
        }
      };
      rec.onend = () => {
        setListening(false);
        if (!latestFinal) {
          setInterimTranscript('');
        }
      };
      recognitionRef.current = rec;
      setListening(true);
      setVoiceStatus('Listening... Speak clearly.');
      rec.start();
    } catch {
      setListening(false);
      setVoiceStatus('Unable to start microphone listener.');
    }
  };

  const handleResetChat = () => {
    stopSpeaking();
    setVoiceStatus('');
    setPendingFiles([]);
    setInterimTranscript('');
    setMessages([
      {
        id: 'welcome-reset',
        role: 'assistant',
        text: 'Conversation reset. Ask by typing, tapping the Mic, or attaching an image, PDF, or Excel sheet.',
      },
    ]);
  };

  const formatSize = (bytes: number) => {
    if (!bytes) return '';
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  };

  return (
    <div className="fixed bottom-14 right-4 z-40 flex flex-col items-end">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Sahayak AI & Voice Assistant"
          className="inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-600 text-white shadow-lg hover:brightness-110 transition-all text-xs font-semibold whitespace-nowrap shrink-0"
        >
          <Bot className="w-4 h-4 shrink-0" />
          <span>Sahayak · Voice &amp; AI</span>
          {speechSupported && <Mic className="w-3.5 h-3.5 opacity-90 shrink-0" />}
        </button>
      ) : (
        <div className="w-[calc(100vw-2rem)] sm:w-[420px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-5.5rem)]">
          {/* Header */}
          <div className="px-4 py-3 bg-gradient-to-r from-indigo-600 via-blue-600 to-teal-600 text-white flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              {(() => {
                const faceState = listening
                  ? 'listening'
                  : loading
                    ? 'analyzing'
                    : executingAction
                      ? 'executing'
                      : speaking || ttsLoading
                        ? 'speaking'
                        : 'idle';
                const ringClass =
                  faceState === 'listening'
                    ? 'ring-2 ring-rose-300 animate-pulse bg-rose-500/30'
                    : faceState === 'analyzing'
                      ? 'ring-2 ring-amber-200 animate-pulse bg-amber-400/25'
                      : faceState === 'executing'
                        ? 'ring-2 ring-emerald-300 animate-pulse bg-emerald-400/30'
                        : faceState === 'speaking'
                          ? 'ring-2 ring-cyan-200 animate-pulse bg-cyan-400/25'
                          : 'bg-white/15';
                const dotColor =
                  faceState === 'listening'
                    ? 'bg-rose-300'
                    : faceState === 'analyzing'
                      ? 'bg-amber-200'
                      : faceState === 'executing'
                        ? 'bg-emerald-300'
                        : faceState === 'speaking'
                          ? 'bg-cyan-200'
                          : 'bg-emerald-300';
                return (
                  <div
                    title={`Sahayak state: ${faceState}`}
                    className={`relative w-8 h-8 rounded-lg flex flex-col items-center justify-center shrink-0 transition-all ${ringClass}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`w-1.5 h-1.5 rounded-full bg-white ${
                          faceState === 'analyzing' ? 'animate-bounce' : ''
                        }`}
                      />
                      <span
                        className={`w-1.5 h-1.5 rounded-full bg-white ${
                          faceState === 'analyzing' ? 'animate-bounce' : ''
                        }`}
                      />
                    </div>
                    <span
                      className={`mt-1 block rounded-full bg-white/95 transition-all ${
                        faceState === 'speaking'
                          ? 'w-3 h-1'
                          : faceState === 'listening'
                            ? 'w-2.5 h-1'
                            : 'w-3 h-0.5'
                      }`}
                    />
                    <span className={`absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full border border-indigo-700 ${dotColor}`} />
                  </div>
                );
              })()}
              <div className="min-w-0">
                <div className="text-xs font-bold truncate">Sahayak (Smart Multi-Persona AI)</div>
                <div className="text-[10px] text-white/85 truncate">
                  {listening
                    ? 'Listening to voice command...'
                    : loading
                      ? 'Analyzing with RBAC guard...'
                      : executingAction
                        ? 'Executing action...'
                        : speaking || ttsLoading
                          ? 'Speaking reply...'
                          : 'Voice · Reasoning · Research · Debug · Coaching'}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (autoSpeak) stopSpeaking();
                  setAutoSpeak((v) => !v);
                }}
                title={autoSpeak ? 'Mute spoken replies' : 'Auto-speak replies aloud'}
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors"
              >
                {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={handleResetChat}
                title="Reset conversation"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setOpen(false);
                }}
                aria-label="Close Sahayak"
                className="p-1.5 rounded-lg bg-white/15 hover:bg-white/25 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Voice Persona, Language, Mode Router & Playback Bar */}
          <div className="px-3.5 py-2 bg-slate-50 dark:bg-slate-950 border-b border-slate-200 dark:border-slate-800 space-y-1.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Voice persona"
                  value={voicePersona}
                  onChange={(e) => setVoicePersona(e.target.value as VoicePersona)}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-[11px]"
                >
                  {VOICE_OPTIONS.map((v) => (
                    <option key={v.value} value={v.value}>
                      {v.label}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Voice assistant language"
                  value={voiceLang}
                  onChange={(e) => setVoiceLang(e.target.value as 'en-IN' | 'en-US' | 'hi-IN')}
                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-[11px]"
                >
                  <option value="en-IN">EN (India)</option>
                  <option value="en-US">EN (US)</option>
                  <option value="hi-IN">Hindi</option>
                </select>
              </div>

              {(speaking || ttsLoading) && (
                <div className="flex items-center gap-1">
                  {ttsLoading ? (
                    <span className="text-[10px] font-medium text-[#0A6ED1] dark:text-sky-400">
                      Preparing audio...
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={pauseOrResumeSpeaking}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#0A6ED1] text-white font-semibold whitespace-nowrap shrink-0"
                      >
                        {paused ? <Play className="w-2.5 h-2.5 fill-current" /> : <Pause className="w-2.5 h-2.5 fill-current" />}
                        {paused ? 'Resume' : 'Pause'}
                      </button>
                      <button
                        type="button"
                        onClick={stopSpeaking}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-600 text-white font-semibold whitespace-nowrap shrink-0"
                      >
                        <Square className="w-2.5 h-2.5 fill-current" />
                        Stop
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-medium truncate ${activeModeTone}`}
              >
                {activeModeLabel}
              </span>
              <select
                aria-label="Sahayak specialist mode override"
                value={personaOverride}
                onChange={(e) => {
                  const next = e.target.value as SahhayakPersonaId;
                  setPersonaOverride(next);
                  if (next === 'AUTO') {
                    setActiveModeLabel('Active Mode: Auto-Detect');
                    setActiveModeTone(
                      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                    );
                  } else {
                    const preview = detectSahhayakPersona({ prompt: '', personaOverride: next });
                    setActiveModeLabel(preview.label);
                    setActiveModeTone(preview.badgeTone);
                  }
                }}
                className="max-w-[165px] px-1.5 py-0.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-[10px] shrink-0"
              >
                {SAHHAYAK_PERSONA_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs min-h-[220px]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap ${
                    msg.role === 'user'
                      ? 'bg-[#0A6ED1] text-white'
                      : msg.isError
                        ? 'bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                        : 'bg-slate-100 dark:bg-slate-800/80 text-slate-800 dark:text-slate-100'
                  }`}
                >
                  {msg.attachments && msg.attachments.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {msg.attachments.map((att, idx) => (
                        <span
                          key={`${att.name}-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/20 text-[10px] font-medium"
                        >
                          {att.mimeType.startsWith('image/') ? (
                            <ImageIcon className="w-3 h-3 shrink-0" />
                          ) : (
                            <FileText className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate max-w-[140px]">{att.name}</span>
                        </span>
                      ))}
                    </div>
                  )}
                  {msg.role === 'assistant' && msg.personaLabel && (
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[9px] font-semibold ${
                          msg.personaBadgeTone ||
                          'bg-slate-200/70 text-slate-700 border-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:border-slate-600'
                        }`}
                      >
                        {msg.personaLabel}
                      </span>
                      {msg.routingSource && (
                        <span className="text-[9px] font-mono text-slate-400 uppercase">
                          {msg.routingSource}
                        </span>
                      )}
                    </div>
                  )}
                  {msg.text}
                </div>
                {msg.draftAction && (
                  <div className="mt-1.5 max-w-[88%] rounded-lg border border-sky-200 dark:border-sky-800 bg-sky-50/90 dark:bg-sky-950/50 p-2.5 text-[11px] space-y-1.5">
                    <div className="font-semibold text-sky-900 dark:text-sky-200">
                      {msg.draftAction.title}
                    </div>
                    <div className="text-slate-600 dark:text-slate-300">
                      {msg.draftAction.summary}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      Routed to standard Maker-Checker workflow (requires independent Reviewer sign-off)
                    </div>
                    {msg.draftSubmitted ? (
                      <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Submitted for approval workflow.
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (!activeUser) {
                            notify('Sign in first to submit draft actions.', 'error');
                            return;
                          }
                          const d = msg.draftAction!.data;
                          if (msg.draftAction!.type === 'DRAFT_PR') {
                            if (!can('mm', 'add')) {
                              notify('You do not have Add privilege on MM to submit a PR.', 'error');
                              return;
                            }
                            createPr({
                              materialCode: String(d.materialCode || 'MAT-DRAFT'),
                              materialName: String(d.materialName || 'Requested Material'),
                              qty: Number(d.qty) || 1,
                              uom: String(d.uom || 'kg'),
                              estimatedUnitCost: Number(d.estimatedUnitCost) || 100,
                              requiredDate: String(d.requiredDate || new Date().toISOString().slice(0, 10)),
                              department: String(d.department || activeUser.department || 'Procurement'),
                            });
                          } else if (msg.draftAction!.type === 'DRAFT_LEAVE') {
                            if (!can('hcm', 'add')) {
                              notify('You do not have Add privilege on HCM to submit a leave request.', 'error');
                              return;
                            }
                            createLeaveRequest({
                              empCode: String(d.empCode || activeUser.linkedEmployeeCode || 'EMP-001'),
                              empName: String(d.empName || activeUser.name),
                              department: String(d.department || activeUser.department || 'General'),
                              leaveType: (['PAID_EARNED', 'CASUAL_PAID', 'SICK_PAID', 'UNPAID'].includes(String(d.leaveType))
                                ? String(d.leaveType)
                                : 'CASUAL_PAID') as LeaveRequest['leaveType'],
                              fromDate: String(d.fromDate || new Date().toISOString().slice(0, 10)),
                              toDate: String(d.toDate || new Date().toISOString().slice(0, 10)),
                              days: Number(d.days) || 1,
                              reason: String(d.reason || 'Submitted via Sahayak draft'),
                            });
                          } else {
                            notify('Material Issue drafts are routed through Warehouse Dispensing.', 'info');
                            return;
                          }
                          setExecutingAction(true);
                          window.setTimeout(() => setExecutingAction(false), 1200);
                          setMessages((prev) =>
                            prev.map((m) => (m.id === msg.id ? { ...m, draftSubmitted: true } : m))
                          );
                        }}
                        className="mt-1 inline-flex items-center gap-1 rounded bg-[#0A6ED1] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#085CAF]"
                      >
                        Confirm & Submit Draft
                      </button>
                    )}
                  </div>
                )}
                {msg.role === 'assistant' && !msg.isError && (
                  <button
                    type="button"
                    onClick={() => void speakText(msg.text)}
                    className="mt-1 inline-flex items-center gap-1 text-[10px] font-medium text-slate-500 hover:text-[#0A6ED1] dark:hover:text-sky-400"
                  >
                    <Volume2 className="w-3 h-3" />
                    Listen ({voicePersona})
                  </button>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-start">
                <div className="rounded-xl px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 text-xs">
                  Sahayak is analyzing...
                </div>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Quick Help Prompts */}
          <div className="px-3.5 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 mb-1.5 flex items-center gap-1">
              <MessageSquare className="w-3 h-3" />
              Common App Questions
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendQuestion(q)}
                  className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-[#0A6ED1] text-[11px] text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>

          {/* Voice / Attachment / Text Input Footer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2"
          >
            {/* Attachment preview chips */}
            {pendingFiles.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pendingFiles.map((f, idx) => (
                  <span
                    key={`${f.name}-${idx}`}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-[10px] text-slate-700 dark:text-slate-200"
                  >
                    {f.mimeType.startsWith('image/') ? (
                      <ImageIcon className="w-3 h-3 text-[#0A6ED1] shrink-0" />
                    ) : (
                      <FileText className="w-3 h-3 text-emerald-600 shrink-0" />
                    )}
                    <span className="truncate max-w-[130px] font-medium">{f.name}</span>
                    {f.sizeBytes ? <span className="text-slate-400">{formatSize(f.sizeBytes)}</span> : null}
                    <button
                      type="button"
                      onClick={() => removeAttachment(idx)}
                      aria-label={`Remove ${f.name}`}
                      className="text-slate-400 hover:text-rose-600"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {(voiceStatus || interimTranscript) && (
              <div className="text-[11px] font-medium text-[#0A6ED1] dark:text-sky-400 px-1 truncate">
                {interimTranscript ? `"${interimTranscript}"` : voiceStatus}
              </div>
            )}

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".png,.jpg,.jpeg,.webp,.gif,.pdf,.xlsx,.xls,.csv,.txt"
              onChange={(e) => void handleAttachFiles(e)}
              className="hidden"
            />

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach image, PDF, Excel, CSV, or TXT (max 4 files, 5MB each)"
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:border-[#0A6ED1] hover:text-[#0A6ED1]"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleVoiceListen}
                title={listening ? 'Stop listening' : 'Speak question'}
                className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                  listening
                    ? 'bg-rose-600 text-white'
                    : 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100'
                }`}
              >
                {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask or attach Excel/PDF/image..."
                className="flex-1 h-9 px-3 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0A6ED1]"
              />
              <button
                type="submit"
                disabled={loading || (!input.trim() && pendingFiles.length === 0)}
                aria-label="Send question"
                className="w-9 h-9 rounded-lg bg-[#0A6ED1] text-white hover:bg-[#085CAF] disabled:opacity-50 flex items-center justify-center shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
