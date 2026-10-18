import { describe, it, expect } from 'vitest';
import { Schema } from '../../core/schema';
import { valid, INVALID } from '../../core/types';
import type { ParseContext } from '../../core/context';

class TestAsyncSchema extends Schema<string> {
  constructor() {
    super();
    this._hasAsyncFlag = true;
  }
  unique(check: (v: string) => Promise<boolean>, msg?: string) {
    return this._checkAsync('unique', check, msg);
  }
  _parse(input: unknown, ctx: ParseContext) {
    return (async () => {
      if (typeof input !== 'string') {
        ctx.addIssue({ code: 'invalid_type', message: 'Expected string' });
        return INVALID;
      }
      for (const check of this._checks) {
        const ok = check.async ? await check.validate(input, ctx) : check.validate(input, ctx);
        if (!ok) {
          ctx.addIssue({ code: check.code, message: check.msg, params: check.params });
          if (ctx.criteriaMode === 'firstError') return INVALID;
        }
      }
      return ctx.issues.length > 0 ? INVALID : valid(input);
    })() as any;
  }
}

describe('Schema base — parseAsync/safeParseAsync', () => {
  it('parse() throws a clear error when the schema has async rules', () => {
    const s = new TestAsyncSchema();
    expect(() => s.parse('x')).toThrow(/parseAsync/);
  });

  it('parseAsync() awaits async checks and returns the value', async () => {
    const s = new TestAsyncSchema().unique(async (v) => v === 'free');
    await expect(s.parseAsync('free')).resolves.toBe('free');
  });

  it('safeParseAsync() never throws', async () => {
    const s = new TestAsyncSchema().unique(async (v) => v === 'free', 'taken');
    const result = await s.safeParseAsync('taken');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('taken');
  });
});
