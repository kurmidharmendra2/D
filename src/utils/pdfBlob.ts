export const PDF_MIME_TYPE = 'application/pdf';
export const DOCX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/**
 * Detects whether a document is PDF or DOCX using MIME type, extension, and
 * binary magic bytes (%PDF- vs PK\x03\x04 ZIP header when not PDF).
 */
export function detectDocumentFormatFromBytes(
  bytes?: Uint8Array | null,
  mimeType?: string,
  fileName?: string
): 'PDF' | 'DOCX' | 'UNKNOWN' {
  const mime = String(mimeType || '').toLowerCase().trim();
  const lowerName = String(fileName || '').toLowerCase().trim();
  const hasPdfMagic =
    Boolean(bytes && bytes.length >= 4) &&
    bytes![0] === 0x25 && // %
    bytes![1] === 0x50 && // P
    bytes![2] === 0x44 && // D
    bytes![3] === 0x46;   // F
  const hasZipMagic =
    Boolean(bytes && bytes.length >= 4) &&
    bytes![0] === 0x50 && // P
    bytes![1] === 0x4b && // K
    bytes![2] === 0x03 &&
    bytes![3] === 0x04;

  if (hasPdfMagic) return 'PDF';
  if (hasZipMagic && (mime === DOCX_MIME_TYPE || lowerName.endsWith('.docx') || !mime.includes('pdf'))) {
    return 'DOCX';
  }
  if (mime === PDF_MIME_TYPE || lowerName.endsWith('.pdf')) return 'PDF';
  if (mime === DOCX_MIME_TYPE || lowerName.endsWith('.docx')) return 'DOCX';
  return 'UNKNOWN';
}

/**
 * Decodes a data:application/pdf;base64,... URI (or raw base64 string) into PDF bytes.
 */
export function decodePdfDataUriOrBase64(input: string): Uint8Array<ArrayBuffer> {
  const trimmed = input.trim();
  const base64Part = trimmed.includes(',')
    ? trimmed.slice(trimmed.indexOf(',') + 1)
    : trimmed;
  const normalized = base64Part.replace(/\s+/g, '');
  const binary = atob(normalized);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Wraps raw PDF bytes into a same-origin blob: URL explicitly typed as application/pdf.
 */
export function createPdfBlobUrlFromBytes(
  input: ArrayBuffer | Uint8Array
): string {
  const src = input instanceof Uint8Array ? input : new Uint8Array(input);
  const copy = new Uint8Array(new ArrayBuffer(src.byteLength));
  copy.set(src);
  const blob = new Blob([copy], { type: PDF_MIME_TYPE });
  return URL.createObjectURL(blob);
}

/**
 * Converts a raw data URI, base64 payload, or byte buffer into a same-origin blob: URL.
 * Existing blob: URLs are returned as-is with ownsUrl=false so callers only revoke URLs they created.
 */
export function ensurePdfBlobUrl(
  source: string | ArrayBuffer | Uint8Array
): { url: string; ownsUrl: boolean } {
  if (typeof source !== 'string') {
    return { url: createPdfBlobUrlFromBytes(source), ownsUrl: true };
  }
  const trimmed = source.trim();
  if (trimmed.startsWith('blob:')) {
    return { url: trimmed, ownsUrl: false };
  }
  if (/^data:application\/pdf/i.test(trimmed) || /^data:.*;base64,/i.test(trimmed)) {
    const bytes = decodePdfDataUriOrBase64(trimmed);
    return { url: createPdfBlobUrlFromBytes(bytes), ownsUrl: true };
  }
  // If caller passed raw base64 PDF header (JVBERi0 = "%PDF-")
  if (/^JVBERi0/.test(trimmed)) {
    const bytes = decodePdfDataUriOrBase64(trimmed);
    return { url: createPdfBlobUrlFromBytes(bytes), ownsUrl: true };
  }
  return { url: trimmed, ownsUrl: false };
}

/**
 * Safely revokes an in-memory blob: URL without throwing on invalid or non-blob values.
 */
export function revokePdfBlobUrl(url?: string | null): void {
  if (!url || !url.startsWith('blob:')) return;
  try {
    URL.revokeObjectURL(url);
  } catch {
    // ignore revocation errors on already-released URLs
  }
}
