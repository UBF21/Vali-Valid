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
const REGEX_UUID_V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Any RFC 4122 version (1-5 or 7 — version 6/8 are rarer draft/experimental variants not matched
// here) with a valid variant nibble (8/9/a/b) — i.e. "it's A uuid", not pinned to one version.
const REGEX_UUID_ANY = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-57][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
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

/** True unless `value` is "empty" for its type: blank/whitespace-only string, `null`/`undefined`,
 * empty array, or an invalid `Date`. `0` and `false` are valid (not "empty"). */
export const validateRequired = (value: any): boolean => {
  if (typeof value === 'string') return value.trim() !== '';
  if (typeof value === 'number') return true; // 0 is valid
  if (typeof value === 'boolean') return true;
  if (value instanceof File) return value !== null && value !== undefined;
  if (value instanceof Date) return !isNaN(value.getTime());
  if (Array.isArray(value)) return value.length > 0;
  return value !== null && value !== undefined;
};

/** Length >= `min` (inclusive). */
export const validateMinLength = (value: string, min: number): boolean =>
  typeof value === 'string' && value.length >= min;

/** Length <= `max` (inclusive). */
export const validateMaxLength = (value: string, max: number): boolean =>
  typeof value === 'string' && value.length <= max;

/** Length === `exact`. */
export const validateExactLength = (value: string, exact: number): boolean =>
  typeof value === 'string' && value.length === exact;

/** RFC-5321-ish email shape: local part <= 64 chars, domain <= 253 chars, TLD of letters only. */
export const validateEmail = (value: string): boolean => REGEX_EMAIL.test(value);

/** `http(s)://`/`ftp://` URL with no whitespace, up to 2048 chars after the scheme. */
export const validateUrl = (value: string): boolean => REGEX_URL.test(value);

/** Letters only (`a-zA-Z`), at least one character. */
export const validateAlpha = (value: string): boolean => REGEX_ALPHA.test(value);

/** Letters and digits only, at least one character. */
export const validateAlphaNumeric = (value: string): boolean => REGEX_ALPHA_NUMERIC.test(value);

/** Letters, digits, `_` and `-` only, at least one character. */
export const validateAlphaDash = (v: string): boolean => REGEX_ALPHA_DASH.test(v);

/** All-lowercase letters only, at least one character (no digits/symbols). */
export const validateLowerCase = (value: string): boolean => REGEX_LOWER_CASE.test(value);

/** All-uppercase letters only, at least one character (no digits/symbols). */
export const validateUpperCase = (value: string): boolean => REGEX_UPPER_CASE.test(value);

/** Non-empty and contains no whitespace characters anywhere. */
export const validateNoWhitespace = (value: string): boolean => REGEX_NO_WHITESPACE.test(value);

/** String type and non-blank after trimming (same semantics as `validateRequired` for strings only). */
export const validateNotEmpty = (v: any): boolean => typeof v === 'string' && v.trim() !== '';

/** `value` contains `substring` (case-sensitive, via `String.prototype.includes`). */
export const validateContains = (value: string, substring: string): boolean =>
  typeof value === 'string' && value.includes(substring);

/** `value` starts with `prefix` (case-sensitive). */
export const validateStartsWith = (value: string, prefix: string): boolean =>
  typeof value === 'string' && value.startsWith(prefix);

/** `value` ends with `suffix` (case-sensitive). */
export const validateEndsWith = (value: string, suffix: string): boolean =>
  typeof value === 'string' && value.endsWith(suffix);

/** Lowercase, URL-safe slug: lowercase alphanumeric segments joined by single hyphens (e.g. `my-post-title`). */
export const validateSlug = (value: string): boolean => REGEX_SLUG.test(value);

/** >= 8 chars with at least one lowercase, one uppercase, one digit, and one symbol.
 * Length-checked (`> 128`) BEFORE the regex runs — the pattern's lookaheads re-scan the whole
 * string per assertion, so an unbounded input would let a caller force a disproportionately
 * expensive regex pass; 128 is comfortably above any real password while capping worst-case scan size. */
export const validatePasswordStrength = (value: string): boolean => {
  if (typeof value !== 'string' || value.length > 128) return false;
  return REGEX_PASSWORD_STRENGTH.test(value);
};

/** 3- or 6-digit hex color, with a leading `#` (e.g. `#fff`, `#a1b2c3`). */
export const validateHexColor = (value: string): boolean => REGEX_HEX_COLOR.test(value);

/** Dotted-quad IPv4 address with each octet in `0-255`. */
export const validateIPv4 = (value: string): boolean => REGEX_IPV4.test(value);

/** IPv6 address (all standard forms incl. `::` compression, zone IDs, IPv4-mapped).
 * Length-checked (`<= 45`, the longest possible valid IPv6 literal) BEFORE the regex runs,
 * for the same reason as `validatePasswordStrength`/`validateDataURI` — the alternation-heavy
 * pattern is expensive to backtrack over, so bounding input length up front caps worst-case scan size. */
export const validateIPv6 = (value: string): boolean =>
  typeof value === 'string' && value.length <= 45 && REGEX_IPV6.test(value);

/** UUID of the given RFC-4122 version (1/3/4/5/7); defaults to v4 when `version` is omitted (kept
 * for backward compatibility with every existing `.uuid()` call site — changing the no-argument
 * default to "any version" would silently loosen validation for every caller already relying on
 * it). Pass `'any'` explicitly to accept any RFC-4122 version instead of pinning to one. */
export const validateUUID = (value: string, version?: 1 | 3 | 4 | 5 | 7 | 'any'): boolean => {
  if (version === 1) return REGEX_UUID_V1.test(value);
  if (version === 3) return REGEX_UUID_V3.test(value);
  if (version === 5) return REGEX_UUID_V5.test(value);
  if (version === 7) return REGEX_UUID_V7.test(value);
  if (version === 'any') return REGEX_UUID_ANY.test(value);
  return REGEX_UUID_V4.test(value); // default v4
};

/** Parses as valid JSON (any JSON value, not just objects/arrays). */
export const validateJson = (value: string): boolean => {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
};

/** E.164-ish phone number (optional leading `+`, 7-15 digits, no leading `0`); internal
 * whitespace is stripped before matching, so `"+1 555 123 4567"` is accepted. */
export const validatePhone = (value: string): boolean => REGEX_PHONE.test(value.replace(/\s/g, ''));

/** Passes the Luhn checksum and has a plausible card-number length (13-19 digits after
 * stripping non-digit separators). Does NOT check issuer/BIN ranges — any Luhn-valid
 * 13-19 digit sequence passes. */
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

/** Contains no HTML-tag-shaped substring (`<...>`). A naive guard — not an XSS/sanitization
 * tool, just rejects obvious markup in plain-text fields. */
export const validateNoHTML = (value: string): boolean =>
  typeof value === 'string' && !/<[^>]*>/.test(value);

/** Valid IBAN: length in range, and passes the mod-97 checksum (ISO 7064 MOD 97-10) after
 * rearranging and converting letters to their numeric equivalents. Does not verify the
 * country-specific BBAN length/format beyond the generic bounds check. */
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

/** Matches the postal-code pattern for `country` (ISO 3166-1 alpha-2, case-insensitive) against
 * `POSTAL_CODE_PATTERNS`. A `country` with no entry in that table is REJECTED (returns `false`),
 * not treated as a pass-through — there is no permissive fallback for unmapped countries. */
export const validatePostalCode = (value: string, country: string): boolean => {
  const pattern = POSTAL_CODE_PATTERNS[country.toUpperCase()];
  if (!pattern) return false;
  return pattern.test(value);
};

/** Valid Semantic Versioning 2.0.0 string (`MAJOR.MINOR.PATCH` with optional `-prerelease`/`+build`). */
export const validateSemVer = (value: string): boolean => REGEX_SEMVER.test(value);

/** Non-empty, valid Base64 alphabet, and length is a multiple of 4 (standard padding rules). */
export const validateBase64 = (value: string): boolean =>
  typeof value === 'string' && value.length > 0 && REGEX_BASE64.test(value) && value.length % 4 === 0;

/** MAC address in colon- or hyphen-separated hex-octet form (e.g. `00:1A:2B:3C:4D:5E`). */
export const validateMACAddress = (value: string): boolean => REGEX_MAC.test(value);

// Pre-check bails before the regex runs, same precedent as validateIPv6 (45) / validatePasswordStrength
// (128) in this file — a data URI legitimately carries a base64-encoded file, so the cap is far
// higher than those: ~350KB of URI text (~256KB decoded), enough for a real embedded image/icon
// while still rejecting a megabytes-sized synchronous regex scan.
const MAX_DATA_URI_LENGTH = 350_000;

/** Valid `data:<mime>;base64,<payload>` URI. See `MAX_DATA_URI_LENGTH` above for why length is
 * capped before the regex runs. */
export const validateDataURI = (value: string): boolean =>
  typeof value === 'string' && value.length <= MAX_DATA_URI_LENGTH && REGEX_DATA_URI.test(value);

/** `value`'s MIME type (a string directly, or a `.type` property on a File/Blob-like object) is
 * one of `allowedTypes`. Entries ending in `/*` match by prefix (e.g. `"image/*"` matches
 * `"image/png"`); other entries require an exact match. */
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

/** Shape-only JWT check: three `.`-separated base64url segments (signature segment may be empty,
 * e.g. an `alg: none` token). Does NOT verify the signature or decode/validate the payload. */
export const validateJWT = (v: string): boolean => REGEX_JWT.test(v);

/** Non-empty string of ASCII digits only (no sign, no decimal point). */
export const validateDigitsOnly = (value: any): boolean =>
  typeof value === 'string' && REGEX_ONLY_NUMBERS_STRING.test(value);
