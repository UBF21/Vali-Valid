import { describe, it, expect } from 'vitest';
import { union } from '../../schemas/union';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { registerValidatorAsync } from '../../registry/index';
import type { ParseContext } from '../../core/context';
import { valid, INVALID } from '../../core/types';
import type { ParseResult } from '../../core/types';
import { Schema } from '../../core/schema';

describe('UnionSchema', () => {
  it('passes if any branch passes (first match wins)', () => {
    const S = union([string().uuid(), number().int()]);
    expect(S.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(S.safeParse('123e4567-e89b-42d3-a456-426614174000').success).toBe(true);
  });

  it('reports a clean "union" issue + unionErrors when all branches fail', () => {
    const S = union([string().uuid(), number().int()]);
    const result = S.safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('union');
      expect(result.error.issues[0].unionErrors).toHaveLength(2);
    }
  });

  it('.or() is sugar for a 2-member union', () => {
    const S = string().uuid().or(number().int());
    expect(S.safeParse(5)).toEqual({ success: true, data: 5 });
  });

  it('3-member union reports flat unionErrors (one entry per member, not nested)', () => {
    const S = union([string().uuid(), number().int(), string().minLength(10)]);
    const result = S.safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('union');
      expect(result.error.issues[0].unionErrors).toHaveLength(3);
    }
  });

  it('a member schema being async: safeParseAsync() awaits it and resolves (no longer throws) when the check fails', async () => {
    registerValidatorAsync('UniqueUnionMemberHandle', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = union([string().check('UniqueUnionMemberHandle'), number()]);
    expect(S._hasAsync).toBe(true);
    const result = await S.safeParseAsync('taken');
    expect(result.success).toBe(false);
  });

  it('safeParseAsync() resolves {success: true} when the async member check passes', async () => {
    registerValidatorAsync('UniqueUnionMemberHandle2', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = union([string().check('UniqueUnionMemberHandle2'), number()]);
    const result = await S.safeParseAsync('free');
    expect(result).toEqual({ success: true, data: 'free' });
  });

  it('TRUE sync entry points (.parse()/.safeParse()) still throw the original _hasAsync guard error', () => {
    registerValidatorAsync('UniqueUnionMemberHandle3', { asyncFn: async (v: unknown) => v !== 'taken' });
    const S = union([string().check('UniqueUnionMemberHandle3'), number()]);
    expect(() => S.parse('free')).toThrow(/parseAsync/i);
    expect(() => S.safeParse('free')).toThrow(/safeParseAsync/i);
  });

  // Instrumented schema: records when its own `_parse()` is invoked, and resolves
  // async-or-sync per-instance so the test can assert true sequential ordering (member 3 must
  // never be invoked before member 2's Promise actually resolves — not just "look right" due to
  // incidental microtask ordering).
  class RecordingSchema extends Schema<string> {
    constructor(
      private label: string,
      private calls: string[],
      private outcome: 'match' | 'fail',
      private async: boolean,
    ) {
      super();
      this._hasAsyncFlag = async;
    }
    _parse(_input: unknown, ctx: ParseContext): ParseResult<string> {
      this.calls.push(this.label);
      const compute = (): ParseResult<string> => {
        if (this.outcome === 'match') return valid(this.label);
        ctx.addIssue({ code: 'refine', message: `${this.label} failed` });
        return INVALID;
      };
      if (!this.async) return compute();
      return Promise.resolve().then(compute) as unknown as ParseResult<string>;
    }
  }

  it('3-member union with member 2 async: member 3 is never tried before member 2 resolves, and member 3 still wins', async () => {
    const calls: string[] = [];
    const m1 = new RecordingSchema('m1', calls, 'fail', false);
    const m2 = new RecordingSchema('m2', calls, 'fail', true);
    const m3 = new RecordingSchema('m3', calls, 'match', false);
    const S = union([m1, m2, m3]);
    expect(S._hasAsync).toBe(true);

    const result = await S.safeParseAsync('whatever');
    expect(result).toEqual({ success: true, data: 'm3' });
    // True sequential order: m3 is pushed onto `calls` only after m2 (proves m3 wasn't started
    // before m2's Promise settled — if it had, m3's push would race ahead of m2's resolution).
    expect(calls).toEqual(['m1', 'm2', 'm3']);
  });

  it('when ALL members fail (including an async one), unionErrors contains exactly member 1 and member 2 issues', async () => {
    const calls: string[] = [];
    const m1 = new RecordingSchema('m1', calls, 'fail', false);
    const m2 = new RecordingSchema('m2', calls, 'fail', true);
    const S = union([m1, m2]);

    const result = await S.safeParseAsync('whatever');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('union');
      expect(result.error.issues[0].unionErrors).toHaveLength(2);
    }
    expect(calls).toEqual(['m1', 'm2']);
  });
});
