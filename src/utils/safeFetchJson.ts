export interface ParsedApiPayload {
  ok?: boolean;
  success?: boolean;
  error?: string;
  code?: string;
  requestId?: string;
  [key: string]: unknown;
}

/**
 * Safely parses a fetch() Response as JSON without ever throwing on HTML/empty error bodies
 * or leaking raw markup. Produces clear, actionable user-facing errors for non-JSON responses.
 */
export async function parseApiResponse<T = ParsedApiPayload>(
  res: Response
): Promise<T & ParsedApiPayload> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const status = res.status;

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      success: false,
      code: 'NETWORK_READ_ERROR',
      error: `Failed to read server response (HTTP ${status}). Please check your connection and retry.`,
    } as T & ParsedApiPayload;
  }

  const trimmed = rawText.trim();
  const looksLikeJson =
    contentType.includes('application/json') ||
    contentType.includes('+json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (trimmed && looksLikeJson) {
    try {
      const parsed = JSON.parse(trimmed) as T & ParsedApiPayload;
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // Fall through to structured non-JSON diagnostic message
    }
  }

  // Non-JSON response (HTML error page, gateway timeout, serverless crash, proxy error, or empty body)
  const isHtml = contentType.includes('text/html') || /^<!doctype html|^<html/i.test(trimmed);
  let code = 'NON_JSON_RESPONSE';
  let error: string;

  if (!trimmed) {
    code = 'EMPTY_RESPONSE';
    error =
      status >= 500
        ? `Server returned an empty error response (HTTP ${status}). Please check backend logs and retry.`
        : `Server returned an empty response (HTTP ${status}). Please retry.`;
  } else if (status === 504 || /FUNCTION_INVOCATION_TIMEOUT|GATEWAY_TIMEOUT/i.test(trimmed)) {
    code = 'GATEWAY_TIMEOUT';
    error = 'Server timed out while processing the request (HTTP 504). Please retry in a moment.';
  } else if (status === 502 || status === 503 || /FUNCTION_INVOCATION_FAILED|SERVICE_UNAVAILABLE/i.test(trimmed)) {
    code = 'SERVICE_UNAVAILABLE';
    error = `Backend service is temporarily unavailable (HTTP ${status}). Check database connectivity and Vercel function logs.`;
  } else if (status === 413 || /PAYLOAD_TOO_LARGE|Request Entity Too Large/i.test(trimmed)) {
    code = 'PAYLOAD_TOO_LARGE';
    error = 'Uploaded payload is too large for the server (HTTP 413). Reduce file size and retry.';
  } else if (status === 404 && isHtml) {
    code = 'ENDPOINT_NOT_FOUND';
    error = 'API endpoint was not found on the server (HTTP 404 HTML). Verify deployment routing.';
  } else if (isHtml) {
    code = 'UNEXPECTED_HTML_RESPONSE';
    error =
      status >= 500
        ? `Server encountered an unexpected error (HTTP ${status}). Check Vercel runtime logs and environment variables.`
        : `Server returned an unexpected HTML page instead of JSON (HTTP ${status}). Verify API routing and session state.`;
  } else {
    error = `Server returned an unexpected non-JSON response (HTTP ${status}). Please retry or contact your administrator.`;
  }

  return {
    ok: false,
    success: false,
    code,
    error,
  } as T & ParsedApiPayload;
}
