// Predicates ported unchanged from v3 `src/constants/index.ts` — same regex, same algorithms.
// Do not reimplement — any change here must mirror a change in the v3 source.

// --- Regex patterns (verbatim from v3) ---
const REGEX_ONLY_NUMBERS_STRING = /^[0-9]+$/;
const REGEX_EMAIL = /^[a-zA-Z0-9._%+\-]{1,64}@[a-zA-Z0-9.\-]{1,253}\.[a-zA-Z]{2,}$/;
const REGEX_URL = /^(https?|ftp):\/\/[^\s/$.?#][^\s]{0,2048}$/;
const REGEX_ALPHA = /^[a-zA-Z]+$/;
const REGEX_ALPHA_NUMERIC = /^[a-zA-Z0-9]+$/;
const REGEX_LOWER_CASE = /^[a-z]+$/;
const REGEX_UPPER_CASE = /^[A-Z]+$/;
const REGEX_NO_WHITESPACE = /^\S+$/;
const REGEX_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REGEX_PASSWORD_STRENGTH = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;
const REGEX_HEX_COLOR = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
const REGEX_IPV4 = /^(25[0-5]|2[0-4]\d|[01]?\d\d?)\.(25[0-5]|2[0-4]\d|[01]?\d\d?)\.(25[0-5]|2[0-4]\d|[01]?\d\d?)\.(25[0-5]|2[0-4]\d|[01]?\d\d?)$/;
const REGEX_PHONE = /^\+?[1-9]\d{6,14}$/;
const REGEX_ALPHA_DASH = /^[a-zA-Z0-9_-]+$/;
const REGEX_JWT = /^[A-Za-z0-9-_]+\.[A-Za-z0-9-_]+\.[A-Za-z0-9-_]*$/;
const REGEX_UUID_V1 = /^[0-9a-f]{8}-[0-9a-f]{4}-1[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REGEX_UUID_V3 = /^[0-9a-f]{8}-[0-9a-f]{4}-3[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REGEX_UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REGEX_UUID_V5 = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REGEX_SEMVER = /^\d+\.\d+\.\d+(\-[a-zA-Z0-9._-]+)?(\+[a-zA-Z0-9._-]+)?$/;
const REGEX_BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const REGEX_IPV6 = /^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,5}(:[0-9a-fA-F]{1,4}){1,2}|([0-9a-fA-F]{1,4}:){1,4}(:[0-9a-fA-F]{1,4}){1,3}|([0-9a-fA-F]{1,4}:){1,3}(:[0-9a-fA-F]{1,4}){1,4}|([0-9a-fA-F]{1,4}:){1,2}(:[0-9a-fA-F]{1,4}){1,5}|[0-9a-fA-F]{1,4}:(:[0-9a-fA-F]{1,4}){1,6}|:(:[0-9a-fA-F]{1,4}){1,7}|fe80:(:[0-9a-fA-F]{0,4}){0,4}%[0-9a-zA-Z]{1,}|::(ffff(:0{1,4})?:)?(25[0-5]|(2[0-4]|1?[0-9])?[0-9])(\.(25[0-5]|(2[0-4]|1?[0-9])?[0-9])){3}|([0-9a-fA-F]{1,4}:){1,4}:(25[0-5]|(2[0-4]|1?[0-9])?[0-9])(\.(25[0-5]|(2[0-4]|1?[0-9])?[0-9])){3}|::)$/;
const REGEX_MAC = /^([0-9a-fA-F]{2}[:-]){5}[0-9a-fA-F]{2}$/;
const REGEX_DATA_URI = /^data:[a-zA-Z0-9]{1,50}[a-zA-Z0-9!#$&\-^_]{0,50}\/[a-zA-Z0-9]{1,50}[a-zA-Z0-9!#$&\-^_]{0,50};base64,[A-Za-z0-9+/]{4,10485760}={0,2}$/;

const POSTAL_CODE_PATTERNS: Record<string, RegExp> = {
  US: /^\d{5}(-\d{4})?$/,
  CA: /^[A-Za-z]\d[A-Za-z] ?\d[A-Za-z]\d$/,
  UK: /^[A-Za-z]{1,2}\d[A-Za-z\d]? ?\d[A-Za-z]{2}$/,
  DE: /^\d{5}$/,
  FR: /^\d{5}$/,
  ES: /^\d{5}$/,
  IT: /^\d{5}$/,
  AU: /^\d{4}$/,
  NL: /^\d{4} ?[A-Za-z]{2}$/,
  BR: /^\d{5}-?\d{3}$/,
  MX: /^\d{5}$/,
  AR: /^\d{4}$|^[A-Za-z]\d{4}[A-Za-z]{3}$/,
};

// --- Predicates (verbatim bodies from v3) ---

export const validateRequired = (value: any): boolean => {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'number') return true; // 0 is valid
  if (typeof value === 'boolean') return true;
  if (value instanceof File) return value !== null && value !== undefined;
  if (value instanceof Date) return !isNaN(value.getTime());
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined;
};

export const validateMinLength = (value: string, min: number): boolean =>
  typeof value === 'string' && value.length >= min;

export const validateMaxLength = (value: string, max: number): boolean =>
  typeof value === 'string' && value.length <= max;

export const validateExactLength = (value: string, exact: number): boolean =>
  typeof value === 'string' && value.length === exact;

export const validateEmail = (value: string): boolean => REGEX_EMAIL.test(value);

export const validateUrl = (value: string): boolean => REGEX_URL.test(value);

export const validateAlpha = (value: string): boolean => REGEX_ALPHA.test(value);

export const validateAlphaNumeric = (value: string): boolean => REGEX_ALPHA_NUMERIC.test(value);

export const validateAlphaDash = (v: string): boolean => REGEX_ALPHA_DASH.test(v);

export const validateLowerCase = (value: string): boolean => REGEX_LOWER_CASE.test(value);

export const validateUpperCase = (value: string): boolean => REGEX_UPPER_CASE.test(value);

export const validateNoWhitespace = (value: string): boolean => REGEX_NO_WHITESPACE.test(value);

export const validateNotEmpty = (v: any): boolean => typeof v === 'string' && v.trim() !== '';

export const validateContains = (value: string, substring: string): boolean =>
  typeof value === 'string' && value.includes(substring);

export const validateStartsWith = (value: string, prefix: string): boolean =>
  typeof value === 'string' && value.startsWith(prefix);

export const validateEndsWith = (value: string, suffix: string): boolean =>
  typeof value === 'string' && value.endsWith(suffix);

export const validateSlug = (value: string): boolean => REGEX_SLUG.test(value);

export const validatePasswordStrength = (value: string): boolean => {
  if (typeof value !== 'string' || value.length > 128) return false;
  return REGEX_PASSWORD_STRENGTH.test(value);
};

export const validateHexColor = (value: string): boolean => REGEX_HEX_COLOR.test(value);

export const validateIPv4 = (value: string): boolean => REGEX_IPV4.test(value);

export const validateIPv6 = (value: string): boolean =>
  typeof value === 'string' && value.length <= 45 && REGEX_IPV6.test(value);

export const validateUUID = (value: string, version?: 1 | 3 | 4 | 5): boolean => {
  if (version === 1) return REGEX_UUID_V1.test(value);
  if (version === 3) return REGEX_UUID_V3.test(value);
  if (version === 5) return REGEX_UUID_V5.test(value);
  return REGEX_UUID_V4.test(value); // default v4
};

export const validateJson = (value: string): boolean => {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
};

export const validatePhone = (value: string): boolean => REGEX_PHONE.test(value.replace(/\s/g, ''));

export const validateCreditCard = (value: string): boolean => {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let isEven = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = parseInt(digits[i], 10);
    if (isEven) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    isEven = !isEven;
  }
  return sum % 10 === 0;
};

export const validateNoHTML = (value: string): boolean =>
  typeof value === 'string' && !/<[^>]*>/.test(value);

export const validateIBAN = (value: string): boolean => {
  const iban = value.replace(/\s+/g, '').toUpperCase();
  if (iban.length < 15 || iban.length > 34) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.split('').map((c) => {
    const code = c.charCodeAt(0);
    return code >= 65 && code <= 90 ? String(code - 55) : c;
  }).join('');
  let remainder = 0;
  for (let i = 0; i < numeric.length; i++) {
    remainder = (remainder * 10 + parseInt(numeric[i], 10)) % 97;
  }
  return remainder === 1;
};

export const validatePostalCode = (value: string, country: string): boolean => {
  const pattern = POSTAL_CODE_PATTERNS[country.toUpperCase()];
  if (!pattern) return /^\S+$/.test(value);
  return pattern.test(value);
};

export const validateSemVer = (value: string): boolean => REGEX_SEMVER.test(value);

export const validateBase64 = (value: string): boolean =>
  typeof value === 'string' && value.length > 0 && REGEX_BASE64.test(value) && value.length % 4 === 0;

export const validateMACAddress = (value: string): boolean => REGEX_MAC.test(value);

// Pre-check bails before the regex runs, same precedent as validateIPv6 (45) / validatePasswordStrength
// (128) in this file — a data URI legitimately carries a base64-encoded file, so the cap is far
// higher than those: ~350KB of URI text (~256KB decoded), enough for a real embedded image/icon
// while still rejecting a megabytes-sized synchronous regex scan.
const MAX_DATA_URI_LENGTH = 350_000;

export const validateDataURI = (value: string): boolean =>
  typeof value === 'string' && value.length <= MAX_DATA_URI_LENGTH && REGEX_DATA_URI.test(value);

export const validateMimeType = (value: any, allowedTypes: string[]): boolean => {
  const mimeType: string =
    typeof value === 'string' ? value :
    value != null && typeof value.type === 'string' ? value.type : '';
  if (!mimeType) return false;
  return allowedTypes.some((pattern) => {
    if (pattern.endsWith('/*')) {
      const prefix = pattern.slice(0, -1); // e.g. "image/"
      return mimeType.startsWith(prefix);
    }
    return mimeType === pattern;
  });
};

export const validateJWT = (v: string): boolean => REGEX_JWT.test(v);

export const validateDigitsOnly = (value: any): boolean =>
  typeof value === 'string' && REGEX_ONLY_NUMBERS_STRING.test(value);
