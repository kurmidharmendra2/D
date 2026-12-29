const ALLOWED_TAGS = new Set([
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
  'ul',
  'ol',
  'li',
  'blockquote',
  'hr',
  'a',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'pre',
  'code',
  'img',
]);

const ALLOWED_STYLES = new Set([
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
  'border-top',
  'border-left',
  'border-bottom',
  'border-right',
  'border-collapse',
  'width',
  'max-width',
  'line-height',
]);

export function isValidClientEmail(email: string): boolean {
  const clean = email.trim();
  if (!clean || clean.length > 254) return false;
  return /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(
    clean
  );
}

export function isSafeClientUrl(raw: string, allowMailto = true): string | null {
  const t = raw.trim();
  if (!t) return null;
  if (t.startsWith('/')) return t;
  try {
    const parsed = new URL(t);
    const proto = parsed.protocol.toLowerCase();
    if (proto === 'https:' || proto === 'http:') return parsed.toString();
    if (allowMailto && proto === 'mailto:') return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

export function sanitizeEmailHtmlClient(rawHtml: string): string {
  if (!rawHtml) return '';
  if (typeof DOMParser === 'undefined') {
    return rawHtml.replace(/<script[\s\S]*?<\/script>/gi, '');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(
    rawHtml
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<\/?[a-z]+:[a-z0-9_-]+[^>]*>/gi, ''),
    'text/html'
  );

  const walk = (node: Node) => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.COMMENT_NODE) {
        child.remove();
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;
      const tag = el.tagName.toLowerCase();

      if (
        ['script', 'style', 'iframe', 'frame', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'meta', 'link', 'base'].includes(tag)
      ) {
        el.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        while (el.firstChild) {
          node.insertBefore(el.firstChild, el);
        }
        el.remove();
        continue;
      }

      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const val = attr.value;
        if (name.startsWith('on')) {
          el.removeAttribute(attr.name);
          continue;
        }
        if (name === 'style') {
          const safeStyles: string[] = [];
          for (const decl of val.split(';')) {
            const idx = decl.indexOf(':');
            if (idx <= 0) continue;
            const p = decl.slice(0, idx).trim().toLowerCase();
            const v = decl.slice(idx + 1).trim();
            if (
              ALLOWED_STYLES.has(p) &&
              v &&
              !/url\s*\(|expression\s*\(|javascript:|@import/i.test(v)
            ) {
              safeStyles.push(`${p}: ${v}`);
            }
          }
          if (safeStyles.length > 0) el.setAttribute('style', safeStyles.join('; '));
          else el.removeAttribute('style');
          continue;
        }
        if (tag === 'a' && name === 'href') {
          const safe = isSafeClientUrl(val, true);
          if (safe) {
            el.setAttribute('href', safe);
            el.setAttribute('target', '_blank');
            el.setAttribute('rel', 'noopener noreferrer nofollow');
          } else {
            el.removeAttribute('href');
          }
          continue;
        }
        if (tag === 'img' && name === 'src') {
          const safe = isSafeClientUrl(val, false);
          if (safe) el.setAttribute('src', safe);
          else el.remove();
          continue;
        }
        if (
          (tag === 'img' && (name === 'alt' || name === 'width' || name === 'height')) ||
          ((tag === 'td' || tag === 'th') && (name === 'colspan' || name === 'rowspan')) ||
          (name === 'align' && /^(left|center|right|justify)$/i.test(val))
        ) {
          continue;
        }
        if (tag === 'a' && (name === 'target' || name === 'rel')) continue;
        el.removeAttribute(attr.name);
      }

      walk(el);
    }
  };

  walk(doc.body);
  return doc.body.innerHTML;
}

export function stripHtmlToTextClient(html: string): string {
  if (!html) return '';
  if (typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const safe = sanitizeEmailHtmlClient(html);
  const doc = new DOMParser().parseFromString(safe.replace(/<br\s*\/?>/gi, '\n'), 'text/html');
  return (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim();
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatEmailDate(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
  return d.toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
}

export function escapeClientText(raw: string): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
