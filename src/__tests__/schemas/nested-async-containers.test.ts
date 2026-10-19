import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { array } from '../../schemas/array';
import { tuple } from '../../schemas/tuple';
import { record } from '../../schemas/record';
import { mapSchema } from '../../schemas/map';
import { setSchema } from '../../schemas/set';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { registerValidatorAsync } from '../../registry/index';

// Phase A fix: container schemas (object/array/tuple/record/map/set) must correctly AWAIT a
// nested async check via safeParseAsync()/parseAsync() instead of throwing the sync guard error —
// the guard must still fire for the true sync entry points (parse/safeParse), unchanged.

describe('ObjectSchema — nested async field', () => {
  registerValidatorAsync('NA_ObjPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = object({ name: string().check('NA_ObjPass') });
    expect(() => S.safeParse({ name: 'bob' })).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() awaits the nested async check and resolves success', async () => {
    const S = object({ name: string().check('NA_ObjPass') });
    const result = await S.safeParseAsync({ name: 'bob' });
    expect(result).toEqual({ success: true, data: { name: 'bob' } });
  });

  it('safeParseAsync() awaits and resolves failure with correct path/code', async () => {
    const S = object({ name: string().check('NA_ObjPass') });
    const result = await S.safeParseAsync({ name: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['name']);
      expect(result.error.issues[0].code).toBe('NA_ObjPass');
    }
  });

  it('reports a sync-failing field AND an async-failing field together', async () => {
    const S = object({
      age: number().min(18),
      name: string().check('NA_ObjPass'),
    });
    const result = await S.safeParseAsync({ age: 5, name: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([['age'], ['name']]));
      expect(result.error.issues).toHaveLength(2);
    }
  });

  it('criteriaMode "firstError" with async present does not produce wrong results', async () => {
    const S = object({
      age: number().min(18),
      name: string().check('NA_ObjPass'),
    });
    const result = await S.safeParseAsync({ age: 5, name: 'taken' }, { criteriaMode: 'firstError' });
    expect(result.success).toBe(false);
    if (!result.success) {
      // Both fields genuinely fail; firstError must not hide the failure, even if it
      // does slightly more work than the pure-sync case (documented trade-off).
      expect(result.error.issues.length).toBeGreaterThanOrEqual(1);
    }
  });
});

describe('ArraySchema — nested async item', () => {
  registerValidatorAsync('NA_ArrPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = array(string().check('NA_ArrPass'));
    expect(() => S.safeParse(['free'])).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() resolves success', async () => {
    const S = array(string().check('NA_ArrPass'));
    const result = await S.safeParseAsync(['free', 'also-free']);
    expect(result).toEqual({ success: true, data: ['free', 'also-free'] });
  });

  it('safeParseAsync() resolves failure with correct indexed path', async () => {
    const S = array(string().check('NA_ArrPass'));
    const result = await S.safeParseAsync(['free', 'taken']);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([1]);
    }
  });

  it('reports a sync-failing item AND an async-failing item together', async () => {
    const S = array(string().minLength(2).check('NA_ArrPass'));
    const result = await S.safeParseAsync(['x', 'taken']);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([[0], [1]]));
    }
  });
});

describe('TupleSchema — nested async position', () => {
  registerValidatorAsync('NA_TuplePass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = tuple([string().check('NA_TuplePass'), number()]);
    expect(() => S.safeParse(['free', 1])).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() resolves success for fixed positions', async () => {
    const S = tuple([string().check('NA_TuplePass'), number()]);
    const result = await S.safeParseAsync(['free', 1]);
    expect(result).toEqual({ success: true, data: ['free', 1] });
  });

  it('safeParseAsync() resolves failure with correct position path', async () => {
    const S = tuple([string().check('NA_TuplePass'), number()]);
    const result = await S.safeParseAsync(['taken', 1]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([0]);
    }
  });

  it('supports an async rest schema too, and mixed sync+async failures', async () => {
    const S = tuple([number().min(18)], string().check('NA_TuplePass'));
    const result = await S.safeParseAsync([5, 'free', 'taken']);
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([[0], [2]]));
    }
  });
});

describe('RecordSchema — nested async value', () => {
  registerValidatorAsync('NA_RecordPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = record(string(), string().check('NA_RecordPass'));
    expect(() => S.safeParse({ a: 'free' })).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() resolves success', async () => {
    const S = record(string(), string().check('NA_RecordPass'));
    const result = await S.safeParseAsync({ a: 'free', b: 'also-free' });
    expect(result).toEqual({ success: true, data: { a: 'free', b: 'also-free' } });
  });

  it('safeParseAsync() resolves failure with correct key path', async () => {
    const S = record(string(), string().check('NA_RecordPass'));
    const result = await S.safeParseAsync({ a: 'free', b: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['b']);
    }
  });

  it('reports a sync-failing entry AND an async-failing entry together', async () => {
    const S = record(string(), string().minLength(3).check('NA_RecordPass'));
    const result = await S.safeParseAsync({ a: 'x', b: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([['a'], ['b']]));
    }
  });
});

describe('MapSchema — nested async value', () => {
  registerValidatorAsync('NA_MapPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = mapSchema(string(), string().check('NA_MapPass'));
    expect(() => S.safeParse(new Map([['a', 'free']]))).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() resolves success', async () => {
    const S = mapSchema(string(), string().check('NA_MapPass'));
    const result = await S.safeParseAsync(new Map([['a', 'free']]));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(new Map([['a', 'free']]));
    }
  });

  it('safeParseAsync() resolves failure with correct indexed path', async () => {
    const S = mapSchema(string(), string().check('NA_MapPass'));
    const result = await S.safeParseAsync(new Map([['a', 'free'], ['b', 'taken']]));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([1]);
    }
  });

  it('reports a sync-failing entry AND an async-failing entry together', async () => {
    const S = mapSchema(string(), string().minLength(3).check('NA_MapPass'));
    const result = await S.safeParseAsync(new Map([['a', 'x'], ['b', 'taken']]));
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([[0], [1]]));
    }
  });
});

describe('SetSchema — nested async item', () => {
  registerValidatorAsync('NA_SetPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('sync safeParse() still throws early (unchanged)', () => {
    const S = setSchema(string().check('NA_SetPass'));
    expect(() => S.safeParse(new Set(['free']))).toThrow(/parseAsync/i);
  });

  it('safeParseAsync() resolves success', async () => {
    const S = setSchema(string().check('NA_SetPass'));
    const result = await S.safeParseAsync(new Set(['free', 'also-free']));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual(new Set(['free', 'also-free']));
    }
  });

  it('safeParseAsync() resolves failure with correct indexed path', async () => {
    const S = setSchema(string().check('NA_SetPass'));
    const result = await S.safeParseAsync(new Set(['free', 'taken']));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual([1]);
    }
  });

  it('reports a sync-failing item AND an async-failing item together', async () => {
    const S = setSchema(string().minLength(3).check('NA_SetPass'));
    const result = await S.safeParseAsync(new Set(['x', 'taken']));
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path);
      expect(paths).toEqual(expect.arrayContaining([[0], [1]]));
    }
  });
});

describe('ObjectSchema — nested async catchall', () => {
  registerValidatorAsync('NA_CatchallPass', { asyncFn: async (v: unknown) => v !== 'taken' });

  it('safeParseAsync() awaits an async catchall schema and resolves failure with correct path', async () => {
    const S = object({ name: string() }).catchall(string().check('NA_CatchallPass'));
    const result = await S.safeParseAsync({ name: 'bob', extra: 'taken' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['extra']);
    }
  });
});
