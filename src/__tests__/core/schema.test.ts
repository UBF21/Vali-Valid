import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

/** Smallest possible concrete Schema for testing the base class in isolation. */
class TestNumberSchema extends Schema<number> {
  _parse(input: unknown, ctx: ParseContext) {
    if (typeof input !== 'number') {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected number' });
      return INVALID;
    }
    for (const check of this._checks) {
      if (!check.validate(input, ctx)) {
        ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
        if (ctx.criteriaMode === 'firstError') return INVALID;
      }
    }
    return this._checks.every((c) => c.validate(input, ctx)) ? valid(input) : INVALID;
  }
  positive(msg?: string) {
    return this._check('numberPositive', (v: number) => v > 0, msg);
  }
}

describe('Schema base — parse/safeParse', () => {
  it('parse() returns the value when valid', () => {
    const s = new TestNumberSchema();
    expect(s.parse(5)).toBe(5);
  });

  it('parse() throws ValiValidError when invalid', () => {
    const s = new TestNumberSchema();
    expect(() => s.parse('nope')).toThrow('Expected number');
  });

  it('safeParse() never throws, returns discriminated result', () => {
    const s = new TestNumberSchema().positive('must be positive');
    const bad = s.safeParse(-1);
    expect(bad.success).toBe(false);
    if (!bad.success) expect(bad.error.issues[0].code).toBe('numberPositive');

    const ok = s.safeParse(5);
    expect(ok).toEqual({ success: true, data: 5 });
  });

  it('describe()/meta() are chainable and store metadata', () => {
    const s = new TestNumberSchema().describe('an amount').meta({ example: 10 });
    expect((s as any)._metaInfo).toEqual({ description: 'an amount', data: { example: 10 } });
  });
});
