/**
 * Modern password policy validator (NIST SP 800-63B aligned):
 * - 15 to 128 characters recommended (8 minimum ONLY when MFA is mandatory).
 * - Blocks common / breached passwords and repeated sequences.
 * - No forced periodic expiry unless PASSWORD_EXPIRY_DAYS > 0 is explicitly configured.
 */

const COMMON_BREACHED_PASSWORDS = new Set([
  'password',
  'password1',
  'password123',
  'password1234',
  '12345678',
  '123456789',
  '1234567890',
  'qwertyui',
  'qwerty123',
  'qwertyuiop',
  'admin123',
  'admin1234',
  'welcome1',
  'welcome123',
  'letmein1',
  'letmein123',
  'iloveyou',
  'abc12345',
  'changeme',
  'trustno1',
  'sunshine',
  'princess',
  'football',
  'monkey123',
  'dragon123',
  'master123',
  'passw0rd',
  'p@ssword',
  'p@ssw0rd',
  'dharmendra',
  'dharmendra123',
  'company123',
]);

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
}

export function validatePasswordStrength(
  password: string,
  options: { mfaMandatory?: boolean } = {}
): PasswordValidationResult {
  const minLength = options.mfaMandatory ? 8 : 15;
  const maxLength = 128;

  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password must be a string.' };
  }
  if (password.length < minLength) {
    return {
      valid: false,
      reason: options.mfaMandatory
        ? `Password must be at least ${minLength} characters (MFA enabled).`
        : `Password must be at least ${minLength} characters.`,
    };
  }
  if (password.length > maxLength) {
    return { valid: false, reason: `Password must not exceed ${maxLength} characters.` };
  }
  const lowered = password.trim().toLowerCase();
  if (COMMON_BREACHED_PASSWORDS.has(lowered)) {
    return {
      valid: false,
      reason: 'This password appears on a common/breached password list. Choose a stronger passphrase.',
    };
  }
  if (/^(.)\1{5,}$/.test(password)) {
    return {
      valid: false,
      reason: 'Password cannot consist of a single repeated character.',
    };
  }
  return { valid: true };
}
