import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code2,
  Eye,
  Highlighter,
  Indent,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Outdent,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
} from 'lucide-react';
import { isSafeClientUrl, sanitizeEmailHtmlClient } from './emailClientSanitizer';

interface RichTextEmailEditorProps {
  valueHtml: string;
  onChangeHtml: (html: string) => void;
  placeholder?: string;
}

const FONT_FAMILIES = [
  { label: 'Default Sans', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Segoe / System', value: 'Segoe UI, Tahoma, sans-serif' },
  { label: 'Georgia Serif', value: 'Georgia, serif' },
  { label: 'Courier Mono', value: 'Courier New, monospace' },
];

const FONT_SIZES = [
  { label: 'Small', value: '2' },
  { label: 'Normal', value: '3' },
  { label: 'Large', value: '4' },
  { label: 'XL', value: '5' },
];

export const RichTextEmailEditor: React.FC<RichTextEmailEditorProps> = ({
  valueHtml,
  onChangeHtml,
  placeholder = 'Write your message here...',
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>('');
  const [previewMode, setPreviewMode] = useState(false);
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState('https://');
  const [linkError, setLinkError] = useState('');

  useEffect(() => {
    const el = editorRef.current;
    if (!el || previewMode) return;
    if (valueHtml !== lastHtmlRef.current) {
      el.innerHTML = sanitizeEmailHtmlClient(valueHtml);
      lastHtmlRef.current = valueHtml;
    }
  }, [valueHtml, previewMode]);

  const emit = () => {
    const el = editorRef.current;
    if (!el) return;
    const raw = el.innerHTML;
    lastHtmlRef.current = raw;
    onChangeHtml(raw);
  };

  const exec = (cmd: string, val?: string) => {
    if (previewMode) return;
    editorRef.current?.focus();
    try {
      document.execCommand(cmd, false, val);
    } catch {
      // ignore unsupported browser command
    }
    emit();
  };

  const handleInsertTable = () => {
    const tableHtml =
      '<table style="border-collapse: collapse; width: 100%; margin: 8px 0;"><thead><tr><th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">Column 1</th><th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">Column 2</th><th style="border: 1px solid #cbd5e1; padding: 6px; text-align: left;">Column 3</th></tr></thead><tbody><tr><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td></tr><tr><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td><td style="border: 1px solid #cbd5e1; padding: 6px;">&nbsp;</td></tr></tbody></table><p></p>';
    exec('insertHTML', tableHtml);
  };

  const handleInsertLink = () => {
    const safe = isSafeClientUrl(linkUrl, true);
    if (!safe) {
      setLinkError('Enter a valid http://, https://, or mailto: link.');
      return;
    }
    setLinkError('');
    exec('createLink', safe);
    setShowLinkInput(false);
    setLinkUrl('https://');
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const htmlData = e.clipboardData.getData('text/html');
    if (!htmlData) return;
    e.preventDefault();
    // Clean Word / Google Docs pasted XML/MSO styles safely
    const cleaned = sanitizeEmailHtmlClient(htmlData);
    exec('insertHTML', cleaned);
  };

  const btnCls =
    'p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 transition-colors disabled:opacity-40';

  return (
    <div className="flex flex-col border border-slate-200 dark:border-slate-700 rounded-md overflow-hidden bg-white dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-0.5 px-2 py-1.5 bg-slate-50 dark:bg-slate-800/70 border-b border-slate-200 dark:border-slate-700">
        <button type="button" onClick={() => exec('undo')} className={btnCls} title="Undo">
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('redo')} className={btnCls} title="Redo">
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-1" />

        <select
          aria-label="Block format"
          onChange={(e) => exec('formatBlock', e.target.value)}
          defaultValue="p"
          className="h-7 px-1.5 rounded text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
        >
          <option value="p">Paragraph</option>
          <option value="h2">Heading</option>
          <option value="h3">Subheading</option>
          <option value="blockquote">Quote</option>
          <option value="pre">Code Block</option>
        </select>

        <select
          aria-label="Font family"
          onChange={(e) => exec('fontName', e.target.value)}
          defaultValue={FONT_FAMILIES[0].value}
          className="h-7 px-1.5 rounded text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 max-w-[115px]"
        >
          {FONT_FAMILIES.map((f) => (
            <option key={f.label} value={f.value}>
              {f.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Font size"
          onChange={(e) => exec('fontSize', e.target.value)}
          defaultValue="3"
          className="h-7 px-1.5 rounded text-[11px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
        >
          {FONT_SIZES.map((s) => (
            <option key={s.label} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>

        <span className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-1" />

        <button type="button" onClick={() => exec('bold')} className={btnCls} title="Bold">
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('italic')} className={btnCls} title="Italic">
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('underline')} className={btnCls} title="Underline">
          <Underline className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('strikeThrough')} className={btnCls} title="Strikethrough">
          <Strikethrough className="w-3.5 h-3.5" />
        </button>

        <label className={`${btnCls} cursor-pointer inline-flex items-center`} title="Text Color">
          <span className="text-[11px] font-bold px-0.5 border-b-2 border-slate-700 dark:border-slate-200 leading-none">
            A
          </span>
          <input
            type="color"
            className="sr-only"
            onChange={(e) => exec('foreColor', e.target.value)}
          />
        </label>
        <label className={`${btnCls} cursor-pointer inline-flex items-center`} title="Highlight Color">
          <Highlighter className="w-3.5 h-3.5" />
          <input
            type="color"
            defaultValue="#fef08a"
            className="sr-only"
            onChange={(e) => exec('hiliteColor', e.target.value)}
          />
        </label>

        <span className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-1" />

        <button type="button" onClick={() => exec('justifyLeft')} className={btnCls} title="Align Left">
          <AlignLeft className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyCenter')} className={btnCls} title="Align Center">
          <AlignCenter className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyRight')} className={btnCls} title="Align Right">
          <AlignRight className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('justifyFull')} className={btnCls} title="Justify">
          <AlignJustify className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-1" />

        <button type="button" onClick={() => exec('insertUnorderedList')} className={btnCls} title="Bulleted List">
          <List className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertOrderedList')} className={btnCls} title="Numbered List">
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('outdent')} className={btnCls} title="Decrease Indent">
          <Outdent className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('indent')} className={btnCls} title="Increase Indent">
          <Indent className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'blockquote')} className={btnCls} title="Blockquote">
          <Quote className="w-3.5 h-3.5" />
        </button>

        <span className="h-4 w-px bg-slate-300 dark:bg-slate-600 mx-1" />

        <button
          type="button"
          onClick={() => setShowLinkInput((s) => !s)}
          className={btnCls}
          title="Insert Hyperlink"
        >
          <Link2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('insertHorizontalRule')} className={btnCls} title="Insert Divider">
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={handleInsertTable} className={btnCls} title="Insert Table">
          <Table2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('removeFormat')} className={btnCls} title="Remove Formatting">
          <RemoveFormatting className="w-3.5 h-3.5" />
        </button>

        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={() => setPreviewMode((p) => !p)}
            className={`px-2 py-1 rounded text-[11px] font-medium inline-flex items-center gap-1 transition-colors ${
              previewMode
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700'
            }`}
          >
            {previewMode ? <Code2 className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
            {previewMode ? 'Edit' : 'Preview'}
          </button>
        </div>
      </div>

      {showLinkInput && (
        <div className="px-3 py-2 bg-blue-50/70 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 flex flex-wrap items-center gap-2">
          <input
            type="url"
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://example.com"
            className="flex-1 min-w-[200px] px-2 py-1 rounded text-xs border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={handleInsertLink}
            className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700"
          >
            Insert
          </button>
          <button
            type="button"
            onClick={() => {
              setShowLinkInput(false);
              setLinkError('');
            }}
            className="px-2 py-1 rounded text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200/60"
          >
            Cancel
          </button>
          {linkError && <span className="w-full text-[11px] text-red-600">{linkError}</span>}
        </div>
      )}

      {/* Body area */}
      {previewMode ? (
        <div
          className="min-h-[220px] max-h-[380px] overflow-y-auto p-3 text-sm text-slate-800 dark:text-slate-100 prose prose-sm max-w-none"
          // Safe: sanitized by strict allowlist DOMParser sanitizer before rendering
          dangerouslySetInnerHTML={{ __html: sanitizeEmailHtmlClient(valueHtml) }}
        />
      ) : (
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emit}
          onPaste={handlePaste}
          data-placeholder={placeholder}
          className="min-h-[220px] max-h-[380px] overflow-y-auto p-3 text-sm text-slate-900 dark:text-slate-100 focus:outline-none leading-relaxed empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
        />
      )}
    </div>
  );
};
