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
});
