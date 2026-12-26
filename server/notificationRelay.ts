import nodemailer from 'nodemailer';

export interface DeliveryRelayStatus {
  emailConfigured: boolean;
  smsConfigured: boolean;
  anyConfigured: boolean;
  emailProvider: 'SMTP' | 'NONE';
  smsProvider: 'FAST2SMS' | 'NONE';
}

export interface RecoveryDispatchResult {
  delivered: boolean;
  status: 'DISPATCHED' | 'PENDING_EXTERNAL_GATEWAY' | 'DELIVERY_FAILED';
  provider: 'SMTP' | 'FAST2SMS' | 'NONE';
  error?: string;
}

function getSmtpConfig() {
  const host = (process.env.SMTP_HOST ?? '').trim();
  const portRaw = Number(process.env.SMTP_PORT ?? '587');
  const port = Number.isInteger(portRaw) && portRaw > 0 && portRaw <= 65535 ? portRaw : 587;
  const secure = String(process.env.SMTP_SECURE ?? 'false').trim().toLowerCase() === 'true';
  const user = (process.env.SMTP_USER ?? '').trim();
  const rawPass = (process.env.SMTP_PASS ?? '').trim();
  const pass = host.toLowerCase().includes('gmail.com') ? rawPass.replace(/\s+/g, '') : rawPass;
  const fromName = (process.env.SMTP_FROM_NAME ?? 'Dharmendra.ai Studio').trim().slice(0, 80);
  const fromEmail = (process.env.SMTP_FROM_EMAIL ?? user).trim();
  const configured = Boolean(host && user && pass && fromEmail);
  return { host, port, secure, user, pass, fromName, fromEmail, configured };
}

function getFast2SmsApiKey(): string {
  return (process.env.FAST2SMS_API_KEY ?? process.env.SMS_API_KEY ?? '').trim();
}

/**
 * Returns safe boolean readiness flags without ever exposing secrets or credentials.
 */
export function getDeliveryRelayStatus(): DeliveryRelayStatus {
  const smtp = getSmtpConfig();
  const smsKey = getFast2SmsApiKey();
  return {
    emailConfigured: smtp.configured,
    smsConfigured: Boolean(smsKey),
    anyConfigured: smtp.configured || Boolean(smsKey),
    emailProvider: smtp.configured ? 'SMTP' : 'NONE',
    smsProvider: smsKey ? 'FAST2SMS' : 'NONE',
  };
}

/**
 * Normalizes an E.164 or local Indian mobile number to 10 digits for Fast2SMS.
 */
function toIndian10DigitMobile(rawMobile: string): string | null {
  const digits = String(rawMobile || '').replace(/\D/g, '');
  const local = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local) ? local : null;
}

function escapeHeaderValue(raw: string): string {
  return raw.replace(/[\r\n"]/g, '').trim();
}

async function sendRecoveryEmailViaSmtp(
  recipientEmail: string,
  otp: string,
  ttlMinutes: number
): Promise<RecoveryDispatchResult> {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return {
      delivered: false,
      status: 'PENDING_EXTERNAL_GATEWAY',
      provider: 'NONE',
      error: 'SMTP environment variables are not configured.',
    };
  }
  if (!/^\d{6}$/.test(otp)) {
    return {
      delivered: false,
      status: 'DELIVERY_FAILED',
      provider: 'SMTP',
      error: 'Invalid verification code format.',
    };
  }

  try {
    const transporter = nodemailer.createTransport({
      host: smtp.host,
      port: smtp.port,
      secure: smtp.secure,
      auth: {
        user: smtp.user,
        pass: smtp.pass,
      },
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 10000,
    });

    const safeFromName = escapeHeaderValue(smtp.fromName || 'Dharmendra.ai Studio');
    const subject = `${safeFromName} — Root Account Recovery Code`;
    const text = [
      `A password recovery request was initiated for the protected Super-Super Admin account.`,
      ``,
      `One-Time Verification Code: ${otp}`,
      `Expires in: ${ttlMinutes} minutes (single-use)`,
      ``,
      `If you did not request this, ignore this email and review your Security Activity log immediately.`,
    ].join('\n');

    const html = `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:10px;color:#0f172a;">
      <h2 style="margin:0 0 12px;font-size:18px;color:#0A6ED1;">Root Account Recovery Verification</h2>
      <p style="margin:0 0 16px;font-size:14px;line-height:1.5;">A password recovery request was initiated for the protected <strong>SUPER_SUPER_DEVELOPER</strong> account.</p>
      <div style="padding:14px 18px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:8px;text-align:center;font-family:Consolas,monospace;font-size:26px;font-weight:700;letter-spacing:6px;">${otp}</div>
      <p style="margin:14px 0 0;font-size:12px;color:#475569;">This code expires in <strong>${ttlMinutes} minutes</strong> and works exactly once.</p>
      <p style="margin:12px 0 0;font-size:12px;color:#64748b;">If you did not request this recovery, disregard this email and inspect your Security Events log.</p>
    </div>`;

    await transporter.sendMail({
      from: `"${safeFromName}" <${escapeHeaderValue(smtp.fromEmail)}>`,
      to: recipientEmail,
      subject,
      text,
      html,
    });

    return { delivered: true, status: 'DISPATCHED', provider: 'SMTP' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'SMTP dispatch error';
    return {
      delivered: false,
      status: 'DELIVERY_FAILED',
      provider: 'SMTP',
      error: msg.slice(0, 180),
    };
  }
}

async function sendRecoverySmsViaFast2Sms(
  recipientMobile: string,
  otp: string,
  ttlMinutes: number
): Promise<RecoveryDispatchResult> {
  const apiKey = getFast2SmsApiKey();
  if (!apiKey) {
    return {
      delivered: false,
      status: 'PENDING_EXTERNAL_GATEWAY',
      provider: 'NONE',
      error: 'FAST2SMS_API_KEY is not configured.',
    };
  }
  if (!/^\d{6}$/.test(otp)) {
    return {
      delivered: false,
      status: 'DELIVERY_FAILED',
      provider: 'FAST2SMS',
      error: 'Invalid verification code format.',
    };
  }
  const indianNumber = toIndian10DigitMobile(recipientMobile);
  if (!indianNumber) {
    return {
      delivered: false,
      status: 'DELIVERY_FAILED',
      provider: 'FAST2SMS',
      error: 'Fast2SMS requires a valid 10-digit Indian mobile number.',
    };
  }

  try {
    const response = await fetch('https://www.fast2sms.com/dev/bulkV2', {
      method: 'POST',
      headers: {
        authorization: apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        route: 'q',
        message: `Dharmendra.ai Studio Root Recovery OTP: ${otp}. Valid for ${ttlMinutes} min. Do not share.`,
        language: 'english',
        flash: 0,
        numbers: indianNumber,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      return?: boolean;
      message?: string | string[];
    };

    if (!response.ok || payload.return === false) {
      const reason = Array.isArray(payload.message)
        ? payload.message.join(' ')
        : String(payload.message || `Fast2SMS HTTP ${response.status}`);
      return {
        delivered: false,
        status: 'DELIVERY_FAILED',
        provider: 'FAST2SMS',
        error: reason.slice(0, 180),
      };
    }

    return { delivered: true, status: 'DISPATCHED', provider: 'FAST2SMS' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Fast2SMS network error';
    return {
      delivered: false,
      status: 'DELIVERY_FAILED',
      provider: 'FAST2SMS',
      error: msg.slice(0, 180),
    };
  }
}

/**
 * Dispatches a short-lived root recovery OTP over the requested verified channel.
 * Never logs or echoes secrets or OTP values.
 */
export async function dispatchRecoveryOtp(params: {
  channel: 'EMAIL' | 'MOBILE';
  recipient: string;
  otp: string;
  ttlMinutes?: number;
}): Promise<RecoveryDispatchResult> {
  const ttlMinutes = params.ttlMinutes ?? 10;
  if (params.channel === 'EMAIL') {
    return sendRecoveryEmailViaSmtp(params.recipient, params.otp, ttlMinutes);
  }
  return sendRecoverySmsViaFast2Sms(params.recipient, params.otp, ttlMinutes);
}
