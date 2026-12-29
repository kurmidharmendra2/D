import path from 'node:path';

const ALLOWED_EMAIL_TAGS = new Set([
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'del',
  'sub',
  'sup',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'pre',
  'code',
  'img',
]);

const VOID_TAGS = new Set(['br', 'hr', 'img']);

const ALLOWED_STYLE_PROPS = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-align',
  'margin',
  'margin-top',
  'margin-bottom',
  'margin-left',
  'margin-right',
  'padding',
  'padding-left',
  'padding-right',
  'padding-top',
  'padding-bottom',
  'border',
  'border-collapse',
  'border-top',
  'border-left',
  'border-bottom',
  'border-right',
  'width',
  'max-width',
  'line-height',
  'letter-spacing',
  'border-radius',
  'vertical-align',
]);

export function escapeHtml(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function stripHeaderInjection(raw: string, maxLen = 300): string {
  return String(raw ?? '')
    .replace(/[\r\n\0]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function isValidEmailAddress(email: string): boolean {
  const clean = String(email ?? '').trim();
  if (!clean || clean.length > 254) return false;
  if (/[\r\n\0\s<>]/.test(clean)) return false;
  return EMAIL_RE.test(clean);
}

export function normalizeEmailAddress(email: string): string {
  return stripHeaderInjection(email, 254).toLowerCase();
}

export function sanitizeSafeUrl(rawUrl: string, allowMailto = true): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) return null;
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'https:' || proto === 'http:') return parsed.toString();
    if (allowMailto && proto === 'mailto:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function sanitizeStyleAttr(rawStyle: string): string {
  const safeDecls: string[] = [];
  for (const part of String(rawStyle || '').split(';')) {
    const idx = part.indexOf(':');
    if (idx <= 0) continue;
    const prop = part.slice(0, idx).trim().toLowerCase();
    const val = part.slice(idx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) continue;
    if (!val || /url\s*\(|expression\s*\(|javascript:|vbscript:|behavior\s*:|@import/i.test(val)) {
      continue;
    }
    if (val.length > 120) continue;
    safeDecls.push(`${prop}: ${val.replace(/[<>"]/g, '')}`);
  }
  return safeDecls.join('; ');
}

function sanitizeAttributes(tag: string, rawAttrs: string): string {
  const out: string[] = [];
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(rawAttrs)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    if (name.startsWith('on')) continue;

    if (name === 'style') {
      const cleaned = sanitizeStyleAttr(val);
      if (cleaned) out.push(`style="${escapeHtml(cleaned)}"`);
      continue;
    }
    if (tag === 'a' && name === 'href') {
      const safe = sanitizeSafeUrl(val, true);
      if (safe) {
        out.push(`href="${escapeHtml(safe)}"`);
        out.push('target="_blank"');
        out.push('rel="noopener noreferrer nofollow"');
      }
      continue;
    }
    if (tag === 'img' && name === 'src') {
      const safe = sanitizeSafeUrl(val, false);
      if (safe) out.push(`src="${escapeHtml(safe)}"`);
      continue;
    }
    if (tag === 'img' && (name === 'alt' || name === 'width' || name === 'height')) {
      const cleanVal = name === 'alt' ? val.slice(0, 200) : val.replace(/[^0-9%px]/g, '').slice(0, 12);
      if (cleanVal) out.push(`${name}="${escapeHtml(cleanVal)}"`);
      continue;
    }
    if ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) {
      const num = Math.max(1, Math.min(20, Number.parseInt(val, 10) || 1));
      out.push(`${name}="${num}"`);
      continue;
    }
    if (name === 'align' && /^(left|center|right|justify)$/i.test(val)) {
      out.push(`align="${val.toLowerCase()}"`);
      continue;
    }
  }
  return out.length > 0 ? ` ${out.join(' ')}` : '';
}

/**
 * Strips Microsoft Word XML/MSO noise, script/style/iframe/object blocks, event handlers,
 * unsafe schemes, and any non-allowlisted HTML tags.
 */
export function sanitizeEmailHtml(rawHtml: string): string {
  if (!rawHtml || typeof rawHtml !== 'string') return '';

  let html = rawHtml
    // Remove HTML comments including Word conditional comments <!--[if ...]>...<![endif]-->
    .replace(/<!--[\s\S]*?-->/g, '')
    // Remove dangerous containers with their inner content
    .replace(/<(script|style|iframe|frame|frameset|object|embed|applet|svg|math|form|input|button|textarea|select|meta|link|base|xml|o:p)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(script|style|iframe|frame|frameset|object|embed|applet|meta|link|base|input|button)[^>]*\/?>/gi, '')
    // Remove Microsoft Office namespaced tags like <o:p>, <w:WordDocument>
    .replace(/<\/?[a-z]+:[a-z0-9_-]+[^>]*>/gi, '')
    // Remove null bytes
    .replace(/\u0000/g, '');

  // Tokenize tags strictly against allowlist
  html = html.replace(/<(\/?)([a-zA-Z0-9]+)([^>]*)>/g, (_match, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_EMAIL_TAGS.has(tag)) return '';
    if (slash === '/') {
      return VOID_TAGS.has(tag) ? '' : `</${tag}>`;
    }
    const attrs = sanitizeAttributes(tag, rawAttrs || '');
    return VOID_TAGS.has(tag) ? `<${tag}${attrs} />` : `<${tag}${attrs}>`;
  });

  return html.trim();
}

export function htmlToPlainText(rawHtml: string): string {
  const sanitized = sanitizeEmailHtml(rawHtml);
  return sanitized
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr|blockquote)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<hr\s*\/?>/gi, '\n---\n')
    .replace(/<\/(td|th)>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildMessageSnippet(htmlOrText: string, maxLen = 160): string {
  const plain = htmlOrText.includes('<') ? htmlToPlainText(htmlOrText) : String(htmlOrText || '');
  return plain.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Flags potentially risky URLs inside HTML email bodies (raw IP links, punycode/IDN, mismatched text vs href).
 */
export function inspectEmailLinks(sanitizedHtml: string): {
  hasExternalLinks: boolean;
  suspiciousLinkCount: number;
} {
  let hasExternalLinks = false;
  let suspiciousLinkCount = 0;
  const linkRe = /<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  while ((m = linkRe.exec(sanitizedHtml)) !== null) {
    const href = m[1];
    const anchorText = m[2].replace(/<[^>]+>/g, '').trim();
    try {
      const u = new URL(href);
      if (u.protocol === 'http:' || u.protocol === 'https:') {
        hasExternalLinks = true;
        const host = u.hostname.toLowerCase();
        // Raw IPv4, punycode host, or HTTP link with misleading HTTPS/domain anchor text
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host) || host.includes('xn--') || u.protocol === 'http:') {
          suspiciousLinkCount++;
        } else if (
          /^https?:\/\//i.test(anchorText) &&
          !anchorText.toLowerCase().includes(host)
        ) {
          suspiciousLinkCount++;
        }
      }
    } catch {
      suspiciousLinkCount++;
    }
  }
  return { hasExternalLinks, suspiciousLinkCount };
}

export const ALLOWED_ATTACHMENT_EXTENSIONS = new Set([
  '.pdf',
  '.docx',
  '.xlsx',
  '.csv',
  '.png',
  '.jpg',
  '.jpeg',
  '.txt',
  '.zip',
]);

export const ALLOWED_ATTACHMENT_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'image/png',
  'image/jpeg',
  'text/plain',
  'application/zip',
  'application/x-zip-compressed',
]);

export const BLOCKED_ATTACHMENT_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.ps1',
  '.sh',
  '.js',
  '.mjs',
  '.ts',
  '.vbs',
  '.scr',
  '.msi',
  '.dll',
  '.php',
  '.py',
  '.jar',
  '.html',
  '.htm',
  '.svg',
]);

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB per file

export function sanitizeAttachmentFileName(rawName: string): string {
  const base = path.basename(String(rawName || 'attachment')).replace(/[\r\n\0<>:"/\\|?*]+/g, '_');
  const trimmed = base.trim().replace(/^\.+/, '');
  return (trimmed || 'attachment').slice(0, 140);
}

export function validateAttachmentUpload(params: {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  allowZip?: boolean;
}): { ok: true; safeName: string; ext: string } | { ok: false; error: string } {
  const safeName = sanitizeAttachmentFileName(params.fileName);
  const ext = path.extname(safeName).toLowerCase();
  const mime = String(params.mimeType || '').toLowerCase().split(';')[0].trim();

  if (BLOCKED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return { ok: false, error: `File extension "${ext}" is blocked by email security policy.` };
  }
  if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
    return {
      ok: false,
      error: `Unsupported attachment type "${ext || 'unknown'}". Allowed: PDF, DOCX, XLSX, CSV, PNG, JPG, TXT${params.allowZip ? ', ZIP' : ''}.`,
    };
  }
  if (ext === '.zip' && params.allowZip === false) {
    return { ok: false, error: 'ZIP attachments are disabled by organisation security policy.' };
  }
  if (mime && mime !== 'application/octet-stream' && !ALLOWED_ATTACHMENT_MIMES.has(mime)) {
    return { ok: false, error: `MIME type "${mime}" is not permitted for email attachments.` };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'Attachment file is empty.' };
  }
  if (params.sizeBytes > MAX_ATTACHMENT_BYTES) {
    return { ok: false, error: 'Attachment exceeds the 10 MB per-file security limit.' };
  }
  return { ok: true, safeName, ext };
}

export function validateAttachmentMagicBytes(buffer: Buffer, ext: string): boolean {
  if (buffer.length === 0) return false;
  if (ext === '.pdf') return buffer.subarray(0, 4).toString('ascii') === '%PDF';
  if (ext === '.png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (ext === '.docx' || ext === '.xlsx' || ext === '.zip') {
    return buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  }
  // .csv and .txt: reject binary null bytes
  if (ext === '.txt' || ext === '.csv') {
    return !buffer.subarray(0, Math.min(buffer.length, 4096)).includes(0x00);
  }
  return false;
}
