import { describe, it, expect } from 'vitest';
import { string } from '../../schemas/string';

describe('StringSchema', () => {
  it('rejects non-strings', () => {
    expect(string().safeParse(5).success).toBe(false);
  });

  it('email() check', () => {
    expect(string().email().safeParse('a@b.com')).toEqual({ success: true, data: 'a@b.com' });
    expect(string().email().safeParse('nope').success).toBe(false);
  });

  it('minLength()/maxLength() checks carry params for i18n', () => {
    const result = string().minLength(3).safeParse('ab');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].params).toEqual({ min: 3 });
  });

  it('mutators trim()/toLowerCase() run before checks, same type', () => {
    expect(string().trim().minLength(3).safeParse('  ab  ').success).toBe(false); // trimmed to 'ab', len 2
    expect(string().toLowerCase().safeParse('ABC')).toEqual({ success: true, data: 'abc' });
  });

  it.each([
    ['url', 'https://x.com', 'not a url'],
    ['alpha', 'abc', '123'],
    ['uuid', '123e4567-e89b-42d3-a456-426614174000', 'nope'],
    ['iban', 'DE89370400440532013000', 'nope'],
  ] as const)('%s() check accepts valid, rejects invalid', (method, validValue, invalidValue) => {
    const s = (string() as any)[method]();
    expect(s.safeParse(validValue).success).toBe(true);
    expect(s.safeParse(invalidValue).success).toBe(false);
  });

  // Every remaining no-arg (or simple-arg) built-in check — exercises both the
  // StringSchema method and the underlying `src/validators/string.ts` predicate
  // it delegates to, with one valid and one invalid value each.
  it.each([
    ['required', 'x', ''],
    ['alphaNumeric', 'abc123', 'abc-123'],
    ['alphaDash', 'abc-123_x', 'abc!123'],
    ['lowerCase', 'abc', 'ABC'],
    ['upperCase', 'ABC', 'abc'],
    ['noWhitespace', 'abc', 'a b'],
    ['notEmpty', 'abc', '   '],
    ['slug', 'my-slug-1', 'My Slug'],
    ['passwordStrength', 'Abcdef1!', 'weak'],
    ['hexColor', '#fff', 'red'],
    ['ipv4', '192.168.0.1', '999.999.999.999'],
    ['ipv6', '::1', 'not-ipv6'],
    ['json', '{"a":1}', 'not json'],
    ['phone', '+14155552671', 'abc'],
    ['creditCard', '4532015112830366', '1234'],
    ['noHTML', 'plain text', '<b>bold</b>'],
    ['semVer', '1.2.3', 'v1'],
    ['base64', 'aGVsbG8=', 'not base64!'],
    ['macAddress', '00:1A:2B:3C:4D:5E', 'zz:zz'],
    ['dataURI', 'data:text/plain;base64,aGVsbG8=', 'not-a-uri'],
    ['jwt', 'a.b.c', 'not-a-jwt'],
    ['digitsOnly', '12345', '123a5'],
  ] as const)('%s() check accepts valid, rejects invalid', (method, validValue, invalidValue) => {
    const s = (string() as any)[method]();
    expect(s.safeParse(validValue).success).toBe(true);
    expect(s.safeParse(invalidValue).success).toBe(false);
  });

  it('maxLength() check accepts valid, rejects invalid', () => {
    expect(string().maxLength(3).safeParse('ab').success).toBe(true);
    expect(string().maxLength(3).safeParse('abcd').success).toBe(false);
  });

  it('exactLength() check accepts valid, rejects invalid', () => {
    expect(string().exactLength(3).safeParse('abc').success).toBe(true);
    expect(string().exactLength(3).safeParse('ab').success).toBe(false);
  });

  it('contains() check accepts valid, rejects invalid', () => {
    expect(string().contains('foo').safeParse('xfooy').success).toBe(true);
    expect(string().contains('foo').safeParse('bar').success).toBe(false);
  });

  it('startsWith() check accepts valid, rejects invalid', () => {
    expect(string().startsWith('foo').safeParse('foobar').success).toBe(true);
    expect(string().startsWith('foo').safeParse('barfoo').success).toBe(false);
  });

  it('endsWith() check accepts valid, rejects invalid', () => {
    expect(string().endsWith('foo').safeParse('barfoo').success).toBe(true);
    expect(string().endsWith('foo').safeParse('foobar').success).toBe(false);
  });

  it('postalCode() check accepts valid, rejects invalid for a known country', () => {
    expect(string().postalCode('US').safeParse('90210').success).toBe(true);
    expect(string().postalCode('US').safeParse('abcde').success).toBe(false);
  });

  it('postalCode() rejects an unmapped country code instead of a permissive fallback', () => {
    expect(string().postalCode('ZZ').safeParse('anything-nonempty').success).toBe(false);
  });

  it('mimeType() check accepts an exact match and a wildcard match, rejects a mismatch', () => {
    expect(string().mimeType(['image/png']).safeParse('image/png').success).toBe(true);
    expect(string().mimeType(['image/*']).safeParse('image/jpeg').success).toBe(true);
    expect(string().mimeType(['image/png']).safeParse('text/html').success).toBe(false);
  });

  it('pattern() check accepts valid, rejects invalid', () => {
    expect(string().pattern(/^\d+$/).safeParse('123').success).toBe(true);
    expect(string().pattern(/^\d+$/).safeParse('abc').success).toBe(false);
  });

  it('uuid() with an explicit version checks that version only', () => {
    expect(string().uuid(1).safeParse('123e4567-e89b-12d3-a456-426614174000').success).toBe(true);
    expect(string().uuid(1).safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(false);
  });

  it('uuid() checks v3 and v5 explicitly', () => {
    expect(string().uuid(3).safeParse('123e4567-e89b-32d3-a456-426614174000').success).toBe(true);
    expect(string().uuid(3).safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(false);
    expect(string().uuid(5).safeParse('123e4567-e89b-52d3-a456-426614174000').success).toBe(true);
    expect(string().uuid(5).safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(false);
  });

  it('uuid(7) checks v7 explicitly', () => {
    expect(string().uuid(7).safeParse('123e4567-e89b-72d3-a456-426614174000').success).toBe(true);
    expect(string().uuid(7).safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(false);
  });

  it("uuid('any') accepts any RFC-4122 version (1/3/4/5/7), unlike the no-argument v4-only default", () => {
    const anyUuid = string().uuid('any');
    expect(anyUuid.safeParse('123e4567-e89b-12d3-a456-426614174000').success).toBe(true); // v1
    expect(anyUuid.safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(true); // v4
    expect(anyUuid.safeParse('123e4567-e89b-72d3-a456-426614174000').success).toBe(true); // v7
    expect(string().uuid().safeParse('123e4567-e89b-12d3-a456-426614174000').success).toBe(false); // v1 rejected by the v4-only default
  });

  it('passwordStrength() rejects a string longer than 128 characters before running the regex', () => {
    expect(string().passwordStrength().safeParse('Ab1!'.repeat(40)).success).toBe(false);
  });

  it('toUpperCase() mutator runs before checks', () => {
    expect(string().toUpperCase().safeParse('abc')).toEqual({ success: true, data: 'ABC' });
  });

  describe('Zod-familiarity aliases', () => {
    it('min() is identical to minLength() for a passing and a failing case', () => {
      expect(string().min(3).safeParse('abc')).toEqual(string().minLength(3).safeParse('abc'));
      const alias = string().min(3).safeParse('ab');
      const canonical = string().minLength(3).safeParse('ab');
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('max() is identical to maxLength() for a passing and a failing case', () => {
      expect(string().max(3).safeParse('ab')).toEqual(string().maxLength(3).safeParse('ab'));
      const alias = string().max(3).safeParse('abcd');
      const canonical = string().maxLength(3).safeParse('abcd');
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });

    it('length() is identical to exactLength() for a passing and a failing case', () => {
      expect(string().length(3).safeParse('abc')).toEqual(string().exactLength(3).safeParse('abc'));
      const alias = string().length(3).safeParse('ab');
      const canonical = string().exactLength(3).safeParse('ab');
      expect(alias.success).toBe(false);
      expect(alias).toEqual(canonical);
    });
  });
});
