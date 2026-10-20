import { describe, it, expect } from 'vitest';
import { symbol } from '../../schemas/symbol';
import { voidSchema } from '../../schemas/void';
import { never } from '../../schemas/never';

describe('SymbolSchema', () => {
  it('accepts only symbols', () => {
    const s = Symbol('x');
    expect(symbol().safeParse(s)).toEqual({ success: true, data: s });
    expect(symbol().safeParse('x').success).toBe(false);
    expect(symbol().safeParse(undefined).success).toBe(false);
  });

  it('refine() can still fail a valid-typed symbol', () => {
    const named = Symbol('named');
    expect(symbol().refine((v) => v.description === 'named', 'must be named').safeParse(Symbol('other')).success).toBe(false);
    expect(symbol().refine((v) => v.description === 'named', 'must be named').safeParse(named).success).toBe(true);
  });

  it('async refine() runs on the async code path', async () => {
    const result = await symbol()
      .refine(async (v) => v.description === 'named', 'must be named')
      .safeParseAsync(Symbol('other'));
    expect(result.success).toBe(false);
  });
});

describe('VoidSchema', () => {
  it('accepts only undefined', () => {
    expect(voidSchema().safeParse(undefined)).toEqual({ success: true, data: undefined });
    expect(voidSchema().safeParse(null).success).toBe(false);
    expect(voidSchema().safeParse(0).success).toBe(false);
  });

  it('refine() can still fail undefined', () => {
    expect(voidSchema().refine(() => false, 'always fails').safeParse(undefined).success).toBe(false);
  });

  it('async refine() runs on the async code path', async () => {
    const result = await voidSchema()
      .refine(async () => false, 'always fails')
      .safeParseAsync(undefined);
    expect(result.success).toBe(false);
  });
});

describe('NeverSchema', () => {
  it('rejects every input, including undefined', () => {
    expect(never().safeParse(undefined).success).toBe(false);
    expect(never().safeParse(null).success).toBe(false);
    expect(never().safeParse('x').success).toBe(false);
    expect(never().safeParse(0).success).toBe(false);
  });
});
