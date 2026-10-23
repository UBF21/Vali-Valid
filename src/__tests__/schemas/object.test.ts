import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { date } from '../../schemas/date';
import { coerce } from '../../coerce/index';
import { setLocale, setDisplayNameResolver } from '../../i18n/index';
import { registerValidatorAsync } from '../../registry/index';

describe('ObjectSchema', () => {
  it('parses a matching shape and strips unknown keys by default', () => {
    const S = object({ name: string(), age: number() });
    const result = S.safeParse({ name: 'Ana', age: 30, extra: 'nope' });
    expect(result).toEqual({ success: true, data: { name: 'Ana', age: 30 } });
  });

  it('collects ALL field errors in one pass (F8)', () => {
    const S = object({ name: string().minLength(2), age: number().positive() });
    const result = S.safeParse({ name: 'A', age: -1 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.path)).toEqual([['name'], ['age']]);
    }
  });

  it('nested object path tracking', () => {
    const Address = object({ city: string().minLength(2) });
    const S = object({ address: Address });
    const result = S.safeParse({ address: { city: 'X' } });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['address', 'city']);
  });

  it('.strict() rejects unknown keys instead of stripping', () => {
    const S = object({ name: string() }).strict();
    expect(S.safeParse({ name: 'Ana', extra: 1 }).success).toBe(false);
  });

  it('.passthrough() keeps unknown keys', () => {
    const S = object({ name: string() }).passthrough();
    const result = S.safeParse({ name: 'Ana', extra: 1 });
    expect(result).toEqual({ success: true, data: { name: 'Ana', extra: 1 } });
  });

  it('rejects non-object input', () => {
    expect(object({ name: string() }).safeParse('nope').success).toBe(false);
    expect(object({ name: string() }).safeParse(null).success).toBe(false);
  });

  it('.passthrough() drops a __proto__ key instead of polluting the returned object prototype (security)', () => {
    const S = object({ name: string() }).passthrough();
    const payload = JSON.parse('{"name":"Ana","__proto__":{"polluted":1}}');
    const result = S.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
      expect((result.data as any).polluted).toBeUndefined();
    }
  });

  it('.catchall() drops a __proto__ key instead of polluting the returned object prototype (security)', () => {
    const S = object({ name: string() }).catchall(number());
    const payload = JSON.parse('{"name":"Ana","__proto__":{"polluted":1},"extra":1}');
    const result = S.safeParse(payload);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Object.getPrototypeOf(result.data)).toBe(Object.prototype);
      expect((result.data as any).polluted).toBeUndefined();
      expect(result.data).toMatchObject({ name: 'Ana', extra: 1 });
    }
  });

  it('a plain shape field being async: safeParse() still throws early, safeParseAsync() correctly awaits it (Phase A fix)', async () => {
    registerValidatorAsync('UniqueFieldHandle', { asyncFn: async (v) => v !== 'taken' });
    const S = object({ name: string().check('UniqueFieldHandle') });
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse({ name: 'taken' })).toThrow(/ParseAsync/i);
    // Phase A fix: `safeParseAsync()` is exactly the API meant to handle a nested async check —
    // it now awaits it correctly instead of throwing the sync-guard error.
    const result = await S.safeParseAsync({ name: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['name']);
    }
  });

  it('.catchall() marks the schema async when the catchall schema is async (regression: setting it post-construction must update _hasAsync)', () => {
    registerValidatorAsync('UniqueCatchallHandle', { asyncFn: async (v) => v !== 'taken' });
    const S = object({ name: string() }).catchall(string().check('UniqueCatchallHandle'));
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse({ name: 'Ana', extra: 'taken' })).toThrow(/ParseAsync/i);
  });

  it('.catchall() with an async catchall schema: safeParseAsync() correctly awaits it, even with a macrotask-based async validator (Phase A fix)', async () => {
    registerValidatorAsync('MacrotaskCatchallHandle', {
      asyncFn: (v: unknown) => new Promise<boolean>((resolve) => setTimeout(() => resolve(v !== 'taken'), 10)),
    });
    const S = object({ name: string() }).catchall(string().check('MacrotaskCatchallHandle'));
    // Phase A fix: the catchall loop's `instanceof Promise` branch now awaits the macrotask-based
    // async validator correctly (sequentially, see object.ts's `applyCatchallAsync()`) instead of
    // throwing the sync-guard error — `extra` is genuinely validated, not silently dropped.
    const result = await S.safeParseAsync({ name: 'Ana', extra: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['extra']);
    }
    const passing = await S.safeParseAsync({ name: 'Ana', extra: 'free' });
    expect(passing).toEqual({ success: true, data: { name: 'Ana', extra: 'free' } });
  });

  // Perf-fix baseline (post-ship audit): ObjectSchema._parse() skips unknown-key bookkeeping
  // entirely in 'strip' mode with no catchall. These cover the 3 modes + catchall with NO
  // extra keys present — the gap the existing suite above didn't exercise (it only covered
  // each mode WITH extra keys) — plus a combined strict+invalid-field case to confirm issue
  // counts/paths are unaffected by the optimization.
  it('.strict() succeeds when there are no unknown keys', () => {
    const S = object({ name: string() }).strict();
    expect(S.safeParse({ name: 'Ana' })).toEqual({ success: true, data: { name: 'Ana' } });
  });

  it('.passthrough() with no extra keys returns exactly the known fields', () => {
    const S = object({ name: string() }).passthrough();
    expect(S.safeParse({ name: 'Ana' })).toEqual({ success: true, data: { name: 'Ana' } });
  });

  it('.catchall() reports an issue when an extra key fails the catchall schema', () => {
    const S = object({ name: string() }).catchall(number());
    const result = S.safeParse({ name: 'Ana', extra: 'not-a-number' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path[0] === 'extra')).toBe(true);
    }
  });

  it('.catchall() with no extra keys returns exactly the known fields', () => {
    const S = object({ name: string() }).catchall(number());
    expect(S.safeParse({ name: 'Ana' })).toEqual({ success: true, data: { name: 'Ana' } });
  });

  it('.strict() with both an invalid known field AND an unknown key reports both issues', () => {
    const S = object({ name: string().minLength(2) }).strict();
    const result = S.safeParse({ name: 'A', extra: 1 });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toHaveLength(2);
      expect(result.error.issues.map((i) => i.code)).toEqual(
        expect.arrayContaining(['unrecognizedKeys', expect.anything()])
      );
    }
  });

  describe('.dateAfterField() / .dateBeforeField()', () => {
    it('dateAfterField passes when the field is strictly after the reference field', () => {
      const S = object({ start: coerce.date(), end: coerce.date() }).dateAfterField('end', 'start');
      const result = S.safeParse({ start: '2026-01-01', end: '2026-01-02' });
      expect(result.success).toBe(true);
    });

    it('dateAfterField fails (code/path/params) when the field is before or equal to the reference field', () => {
      const S = object({ start: coerce.date(), end: coerce.date() }).dateAfterField('end', 'start');
      const result = S.safeParse({ start: '2026-01-02', end: '2026-01-02' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toHaveLength(1);
        expect(result.error.issues[0]).toMatchObject({
          code: 'dateAfterField',
          path: ['end'],
          params: { field: 'start' },
        });
      }
    });

    it('dateBeforeField passes when the field is strictly before the reference field', () => {
      const S = object({ start: coerce.date(), end: coerce.date() }).dateBeforeField('start', 'end');
      const result = S.safeParse({ start: '2026-01-01', end: '2026-01-02' });
      expect(result.success).toBe(true);
    });

    it('dateBeforeField fails (code/path/params) when the field is after or equal to the reference field', () => {
      const S = object({ start: coerce.date(), end: coerce.date() }).dateBeforeField('start', 'end');
      const result = S.safeParse({ start: '2026-01-02', end: '2026-01-02' });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]).toMatchObject({
          code: 'dateBeforeField',
          path: ['start'],
          params: { field: 'end' },
        });
      }
    });

    it('renders a localized message naming the reference field', () => {
      setLocale('es');
      try {
        const S = object({ start: coerce.date(), end: coerce.date() }).dateAfterField('end', 'start');
        const result = S.safeParse({ start: '2026-01-02', end: '2026-01-01' });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0].message).toMatch(/start/);
        }
      } finally {
        setLocale('en');
      }
    });

    it("setDisplayNameResolver() transforms the reference field's name inside the default message (v4.7.0), not the issue's path/params key", () => {
      setDisplayNameResolver((field) => (field === 'start' ? 'Start Date' : field));
      try {
        const S = object({ start: coerce.date(), end: coerce.date() }).dateAfterField('end', 'start');
        const result = S.safeParse({ start: '2026-01-02', end: '2026-01-01' });
        expect(result.success).toBe(false);
        if (!result.success) {
          expect(result.error.issues[0].message).toContain('Start Date');
          expect(result.error.issues[0].path).toEqual(['end']); // path is never transformed, only the display text
        }
      } finally {
        setDisplayNameResolver((field) => field);
      }
    });

    it('an explicit msg argument bypasses the resolver entirely (resolver only affects the default-template message)', () => {
      setDisplayNameResolver((field) => `RESOLVED(${field})`);
      try {
        const S = object({ start: coerce.date(), end: coerce.date() }).dateAfterField('end', 'start', 'end must be after start');
        const result = S.safeParse({ start: '2026-01-02', end: '2026-01-01' });
        expect(result.success).toBe(false);
        if (!result.success) expect(result.error.issues[0].message).toBe('end must be after start');
      } finally {
        setDisplayNameResolver((field) => field);
      }
    });

    it('integrates with other object-level checks (runOwnChecks runs both .refine() and .dateAfterField())', () => {
      const S = object({ eventStart: date(), eventEnd: date(), name: string() })
        .refine((data) => data.name.length > 0, 'name required')
        .dateAfterField('eventEnd', 'eventStart');
      const bad = S.safeParse({ eventStart: new Date('2026-02-01'), eventEnd: new Date('2026-01-01'), name: '' });
      expect(bad.success).toBe(false);
      if (!bad.success) {
        expect(bad.error.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['dateAfterField']));
      }
      const good = S.safeParse({ eventStart: new Date('2026-02-01'), eventEnd: new Date('2026-03-01'), name: 'Ana' });
      expect(good.success).toBe(true);
    });

    it('skips the check (no throw, no false-positive fail) when an optional reference field is omitted', () => {
      const S = object({ start: coerce.date().optional(), end: coerce.date() }).dateAfterField('end', 'start');
      const result = S.safeParse({ end: '2026-01-01' });
      expect(result.success).toBe(true);
    });

    it('skips the check when an optional target field is omitted', () => {
      const S = object({ start: coerce.date(), end: coerce.date().optional() }).dateBeforeField('start', 'end');
      const result = S.safeParse({ start: '2026-01-01' });
      expect(result.success).toBe(true);
    });
  });
});
