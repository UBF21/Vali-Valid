import { Schema } from '../core/schema';
import { valid, INVALID, describeReceivedType } from '../core/types';
import { runChecks, runChecksAsync } from '../core/run-checks';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { RULE_REGISTRY } from '../registry/rule-registry';
import * as v from '../validators/string';

export class StringSchema extends Schema<string> {
  private _mutators: Array<(s: string) => string> = [];

  // Declared return type matches the (sync-only) base signature — `parse()`/`safeParse()` already
  // guard on `_hasAsync` before ever calling `_parse`, and `parseAsync()`/`safeParseAsync()` already
  // cast their `_parse()` call to `ParseResult<Output> | Promise<ParseResult<Output>>` before
  // `await`ing it (see schema.ts). `transform.ts`/`pipe.ts` achieve the same loosened override by
  // extending the base class through a wholesale type-erasing cast; this applies the equivalent
  // escape hatch locally on just the return value instead, to avoid widening the shared base type —
  // that would cascade into every sync-only container schema (object/map/record/set/tuple) that
  // assumes child `_parse()` results are never a Promise.
  _parse(input: unknown, ctx: ParseContext): ParseResult<string> {
    if (typeof input !== 'string') {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'string', received: describeReceivedType(input) } });
      return INVALID;
    }
    const mutated = this._mutators.reduce((acc, m) => m(acc), input);
    if (this._hasAsync) {
      return runChecksAsync(this._checks, mutated, ctx).then((ok) => (ok ? valid(mutated) : INVALID)) as unknown as ParseResult<string>;
    }
    return runChecks(this._checks, mutated, ctx) ? valid(mutated) : INVALID;
  }

  // ─── mutators (same-type, run before checks) ──────────────────────────
  trim(): this { this._mutators.push((s) => s.trim()); return this; }
  toLowerCase(): this { this._mutators.push((s) => s.toLowerCase()); return this; }
  toUpperCase(): this { this._mutators.push((s) => s.toUpperCase()); return this; }

  // ─── built-in checks — table of (method, code, predicate, params) ─────
  required(msg?: string) { return this._check('required', v.validateRequired, msg); }
  minLength(min: number, msg?: string) { return this._check('minLength', (val) => v.validateMinLength(val, min), msg, { min }); }
  maxLength(max: number, msg?: string) { return this._check('maxLength', (val) => v.validateMaxLength(val, max), msg, { max }); }
  exactLength(n: number, msg?: string) { return this._check('exactLength', (val) => v.validateExactLength(val, n), msg, { n }); }
  email(msg?: string) { return this._check('email', v.validateEmail, msg); }
  url(msg?: string) { return this._check('url', v.validateUrl, msg); }
  alpha(msg?: string) { return this._check('alpha', v.validateAlpha, msg); }
  alphaNumeric(msg?: string) { return this._check('alphaNumeric', v.validateAlphaNumeric, msg); }
  alphaDash(msg?: string) { return this._check('alphaDash', v.validateAlphaDash, msg); }
  lowerCase(msg?: string) { return this._check('lowerCase', v.validateLowerCase, msg); }
  upperCase(msg?: string) { return this._check('upperCase', v.validateUpperCase, msg); }
  noWhitespace(msg?: string) { return this._check('noWhitespace', v.validateNoWhitespace, msg); }
  notEmpty(msg?: string) { return this._check('notEmpty', v.validateNotEmpty, msg); }
  contains(needle: string, msg?: string) { return this._check('contains', (val) => v.validateContains(val, needle), msg, { needle }); }
  startsWith(prefix: string, msg?: string) { return this._check('startsWith', (val) => v.validateStartsWith(val, prefix), msg, { prefix }); }
  endsWith(suffix: string, msg?: string) { return this._check('endsWith', (val) => v.validateEndsWith(val, suffix), msg, { suffix }); }
  slug(msg?: string) { return this._check('slug', v.validateSlug, msg); }
  passwordStrength(msg?: string) { return this._check('passwordStrength', v.validatePasswordStrength, msg); }
  hexColor(msg?: string) { return this._check('hexColor', v.validateHexColor, msg); }
  ipv4(msg?: string) { return this._check('ipv4', v.validateIPv4, msg); }
  ipv6(msg?: string) { return this._check('ipv6', v.validateIPv6, msg); }
  uuid(version?: 1 | 3 | 4 | 5, msg?: string) { return this._check('uuid', (val) => v.validateUUID(val, version), msg, { version }); }
  json(msg?: string) { return this._check('json', v.validateJson, msg); }
  phone(msg?: string) { return this._check('phone', v.validatePhone, msg); }
  creditCard(msg?: string) { return this._check('creditCard', v.validateCreditCard, msg); }
  noHTML(msg?: string) { return this._check('noHTML', v.validateNoHTML, msg); }
  iban(msg?: string) { return this._check('iban', v.validateIBAN, msg); }
  postalCode(country: string, msg?: string) { return this._check('postalCode', (val) => v.validatePostalCode(val, country), msg, { country }); }
  semVer(msg?: string) { return this._check('semVer', v.validateSemVer, msg); }
  base64(msg?: string) { return this._check('base64', v.validateBase64, msg); }
  macAddress(msg?: string) { return this._check('macAddress', v.validateMACAddress, msg); }
  dataURI(msg?: string) { return this._check('dataURI', v.validateDataURI, msg); }
  mimeType(allowed: string[], msg?: string) { return this._check('mimeType', (val) => v.validateMimeType(val, allowed), msg, { allowed }); }
  jwt(msg?: string) { return this._check('jwt', v.validateJWT, msg); }
  digitsOnly(msg?: string) { return this._check('digitsOnly', v.validateDigitsOnly, msg); }
  pattern(re: RegExp, msg?: string) { return this._check('pattern', (val) => re.test(val), msg); }

  // NOTE: deviates from the brief's `require('../registry/rule-registry')` — that identifier has no
  // type under this project's ESM-only tsconfig (no @types/node, module: esnext) and would fail
  // `tsc --noEmit`. The stub registry module already exists (Step 6 of this task), so a normal
  // static import gives the exact same runtime behavior without needing CommonJS interop.
  check(name: string, ...args: unknown[]): this {
    const entry = RULE_REGISTRY.get(name);
    if (!entry) throw new Error(`[vali-valid] Unknown validator "${name}". Did you forget to call registerValidator()?`);
    if (entry.asyncFn) {
      return this._checkAsync(name, (val) => entry.asyncFn!(val, ...args), undefined, { args });
    }
    return this._check(name, (val) => entry.fn!(val, ...args), undefined, { args });
  }
}

export function string(): StringSchema {
  return new StringSchema();
}
