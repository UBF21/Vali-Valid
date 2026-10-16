import { describe, it, expect } from 'vitest';
import { getMessage, getMessageForLocale, setLocale } from '../../i18n/index';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('i18n — named params', () => {
  it('getMessage() passes a params object, not positional args', () => {
    setLocale('en');
    expect(getMessage('minLength', { min: 3 })).toBe('The field must have at least 3 characters.');
  });

  it('getMessageForLocale() is SSR-safe (does not touch the global locale)', () => {
    setLocale('en');
    expect(getMessageForLocale('minLength', 'es', { min: 5 })).toContain('5');
    expect(getMessage('minLength', { min: 3 })).toContain('3'); // global 'en' untouched
  });

  it('string messages (no params) still work', () => {
    expect(getMessage('required')).toBe('Required field.');
  });
});

describe('i18n — end-to-end rendered messages via schema -> ctx.addIssue -> i18n (regression guard for [object Object])', () => {
  it('StringSchema.minLength() renders the real interpolated message, not [object Object]', () => {
    setLocale('en');
    const result = string().minLength(3).safeParse('ab');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The field must have at least 3 characters.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });

  it('StringSchema.maxLength() renders the real interpolated message', () => {
    setLocale('en');
    const result = string().maxLength(2).safeParse('abcdef');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The field cannot be more than 2 characters.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });

  it('NumberSchema.numberRange() renders the real interpolated message with both bounds', () => {
    setLocale('en');
    const result = number().numberRange(10, 20).safeParse(5);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The value must be between 10 and 20.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });
});
