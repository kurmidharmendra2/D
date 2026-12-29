export interface ParsedApiErrorDetail {
  code: string;
  message: string;
  errorId?: string;
}

export interface ParsedApiPayload {
  ok?: boolean;
  success?: boolean;
  error?: string;
  errorDetail?: ParsedApiErrorDetail;
  code?: string;
  errorId?: string;
  message?: string;
  [key: string]: unknown;
}

/**
 * Coerces any error value (string, Error, or structured { code, message, errorId } object)
 * into a guaranteed safe display string so React can never crash with Error #31.
 */
export function toSafeErrorText(
  value: unknown,
  fallback = 'Request failed. Please retry.'
): string {
  if (typeof value === 'string') {
    return value.trim() ? value : fallback;
  }
  if (value instanceof Error) {
    return value.message && value.message.trim() ? value.message : fallback;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const rec = value as Record<string, unknown>;
    if (typeof rec.error === 'string' && rec.error.trim()) return rec.error;
    if (rec.error && typeof rec.error === 'object' && !Array.isArray(rec.error)) {
      const errRec = rec.error as Record<string, unknown>;
      if (typeof errRec.message === 'string' && errRec.message.trim()) {
        return errRec.message;
      }
      if (typeof errRec.code === 'string' && errRec.code.trim()) {
        return `${errRec.code}: ${fallback}`;
      }
    }
    if (typeof rec.message === 'string' && rec.message.trim()) {
      return rec.message;
    }
    if (typeof rec.code === 'string' && rec.code.trim()) {
      return `${rec.code}: ${fallback}`;
    }
  }
  return fallback;
}

/**
 * Extracts a safe display string from either a string error or nested { code, message, errorId } object.
 */
export function extractApiErrorMessage(
  payload: unknown,
  fallback = 'Request failed. Please retry.'
): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const rec = payload as Record<string, unknown>;
  const err = rec.error;
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err === 'object' && !Array.isArray(err)) {
    return toSafeErrorText(err, fallback);
  }
  if (typeof rec.message === 'string' && rec.message.trim() && rec.success === false) {
    return rec.message;
  }
  if (
    typeof rec.message === 'string' &&
    rec.message.trim() &&
    typeof rec.code === 'string' &&
    rec.code.trim()
  ) {
    return rec.message;
  }
  return fallback;
}

/**
 * Safely parses a fetch() Response without ever assuming JSON or throwing on HTML/empty bodies.
 * Always normalizes structured backend errors ({ error: { code, message, errorId } }) so UI code
 * receives a safe string `error` alongside `code`, `errorId`, and `errorDetail`.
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
    const msg = `Failed to read server response (HTTP ${status}). Please check your connection and retry.`;
    return {
      ok: false,
      success: false,
      code: 'NETWORK_READ_ERROR',
      error: msg,
      message: msg,
      errorDetail: { code: 'NETWORK_READ_ERROR', message: msg },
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
      const parsed = JSON.parse(trimmed) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const isFailure = !res.ok || parsed.ok === false || parsed.success === false;
        if (isFailure) {
          const errObj =
            parsed.error && typeof parsed.error === 'object' && !Array.isArray(parsed.error)
              ? (parsed.error as Record<string, unknown>)
              : null;
          const code =
            (typeof errObj?.code === 'string' && errObj.code.trim()) ||
            (typeof parsed.code === 'string' && parsed.code.trim()) ||
            (status === 401
              ? 'AUTH_REQUIRED'
              : status === 403
                ? 'FORBIDDEN'
                : status === 404
                  ? 'NOT_FOUND'
                  : status >= 500
                    ? 'SERVER_ERROR'
                    : 'API_ERROR');
          const message = extractApiErrorMessage(parsed, `Request failed (HTTP ${status}).`);
          const errorId =
            (typeof errObj?.errorId === 'string' && errObj.errorId.trim()) ||
            (typeof parsed.errorId === 'string' && parsed.errorId.trim()) ||
            (typeof parsed.requestId === 'string' && parsed.requestId.trim()) ||
            undefined;

          return {
            ...parsed,
            ok: false,
            success: false,
            code,
            error: message,
            message,
            ...(errorId ? { errorId } : {}),
            errorDetail: { code, message, ...(errorId ? { errorId } : {}) },
          } as T & ParsedApiPayload;
        }
        const normalizedSuccess: Record<string, unknown> = {
          ...parsed,
          ok: typeof parsed.ok === 'boolean' ? parsed.ok : true,
          success: typeof parsed.success === 'boolean' ? parsed.success : true,
        };
        if (parsed.error && typeof parsed.error === 'object' && !Array.isArray(parsed.error)) {
          const errObj = parsed.error as Record<string, unknown>;
          const code =
            (typeof errObj.code === 'string' && errObj.code.trim()) ||
            (typeof parsed.code === 'string' && parsed.code.trim()) ||
            'API_ERROR';
          const message = toSafeErrorText(errObj, `Request failed (HTTP ${status}).`);
          const errorId =
            (typeof errObj.errorId === 'string' && errObj.errorId.trim()) ||
            (typeof parsed.errorId === 'string' && parsed.errorId.trim()) ||
            undefined;
          normalizedSuccess.error = message;
          normalizedSuccess.errorDetail = { code, message, ...(errorId ? { errorId } : {}) };
          if (errorId && !normalizedSuccess.errorId) {
            normalizedSuccess.errorId = errorId;
          }
        }
        return normalizedSuccess as T & ParsedApiPayload;
      }
      if (Array.isArray(parsed)) {
        return { ok: res.ok, success: res.ok, data: parsed } as unknown as T & ParsedApiPayload;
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
    code = status === 204 ? 'EMPTY_SUCCESS' : 'EMPTY_RESPONSE';
    if (res.ok && status === 204) {
      return { ok: true, success: true, data: {}, message: 'Operation completed' } as unknown as T & ParsedApiPayload;
    }
    error =
      status >= 500
        ? `Server returned an empty error response (HTTP ${status}). Please check backend logs and retry.`
        : `Server returned an empty response (HTTP ${status}). Please retry.`;
  } else if (status === 401) {
    code = 'AUTH_REQUIRED';
    error = 'Session expired or authentication required (HTTP 401). Please sign in again.';
  } else if (status === 403) {
    code = 'FORBIDDEN';
    error = 'Access denied (HTTP 403). You do not have permission for this action.';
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
    message: error,
    errorDetail: { code, message: error },
  } as T & ParsedApiPayload;
}
