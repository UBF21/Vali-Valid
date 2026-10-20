import { describe, it, expect } from 'vitest';
import { codec } from '../../schemas/codec';
import { string } from '../../schemas/string';
import { date } from '../../schemas/date';

const isoDate = codec(string(), date(), {
  decode: (iso) => new Date(iso),
  encode: (d) => d.toISOString(),
});

describe('codec()', () => {
  it('decode direction: parse() validates the input schema, runs decode(), then the output schema', () => {
    const result = isoDate.safeParse('2026-01-01T00:00:00.000Z');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual(new Date('2026-01-01T00:00:00.000Z'));
  });

  it('decode direction: fails upfront if input schema rejects, before decode() ever runs', () => {
    expect(isoDate.safeParse(123).success).toBe(false);
  });

  it('decode direction: fails if the decoded value fails the output schema', () => {
    const badCodec = codec(string(), date(), { decode: () => new Date('not-a-date'), encode: (d) => d.toISOString() });
    expect(badCodec.safeParse('anything').success).toBe(false);
  });

  it('encode direction: safeEncode() validates the output schema, runs encode(), then the input schema', () => {
    const d = new Date('2026-01-01T00:00:00.000Z');
    const result = isoDate.safeEncode(d);
    expect(result).toEqual({ success: true, data: '2026-01-01T00:00:00.000Z' });
  });

  it('encode direction: fails upfront if the value does not match the output schema', () => {
    expect(isoDate.safeEncode('not a date' as unknown as Date).success).toBe(false);
  });

  it('encode(): throws ValiValidError on failure, like parse()', () => {
    expect(() => isoDate.encode('not a date' as unknown as Date)).toThrow();
  });

  it('encode(): returns the encoded value on success', () => {
    expect(isoDate.encode(new Date('2026-01-01T00:00:00.000Z'))).toBe('2026-01-01T00:00:00.000Z');
  });

  it('.refine() chained onto the codec applies to the decoded (output-schema) value', () => {
    const futureOnly = isoDate.refine((d) => d.getFullYear() > 2000, 'must be after 2000');
    expect(futureOnly.safeParse('1999-01-01T00:00:00.000Z').success).toBe(false);
    expect(futureOnly.safeParse('2026-01-01T00:00:00.000Z').success).toBe(true);
  });

  describe('async decode/encode functions', () => {
    const asyncCodec = codec(string(), date(), {
      decode: async (iso) => new Date(iso),
      encode: async (d) => d.toISOString(),
    });

    it('decodeAsync via safeParseAsync()', async () => {
      const result = await asyncCodec.safeParseAsync('2026-01-01T00:00:00.000Z');
      expect(result.success).toBe(true);
    });

    it('encodeAsync()', async () => {
      const result = await asyncCodec.safeEncodeAsync(new Date('2026-01-01T00:00:00.000Z'));
      expect(result).toEqual({ success: true, data: '2026-01-01T00:00:00.000Z' });
    });

    it('parse()/encode() throw a clear error when decode/encode fns are async', () => {
      expect(() => asyncCodec.safeParse('2026-01-01T00:00:00.000Z')).toThrow();
      expect(() => asyncCodec.safeEncode(new Date())).toThrow();
      expect(() => asyncCodec.encode(new Date())).toThrow();
    });

    it('encodeAsync() returns the encoded value on success and throws ValiValidError on failure', async () => {
      const d = new Date('2026-01-01T00:00:00.000Z');
      expect(await asyncCodec.encodeAsync(d)).toBe('2026-01-01T00:00:00.000Z');
      await expect(asyncCodec.encodeAsync('not a date' as unknown as Date)).rejects.toThrow();
    });

    it('safeEncodeAsync() fails when the value does not match the output schema', async () => {
      const result = await asyncCodec.safeEncodeAsync('not a date' as unknown as Date);
      expect(result.success).toBe(false);
    });
  });

  describe('async input/output schemas (not just async decode/encode fns)', () => {
    const asyncSchemaCodec = codec(
      string().refine(async (v) => v.length > 0, 'must not be empty'),
      date().refine(async (d) => d.getFullYear() > 2000, 'must be after 2000'),
      { decode: (iso) => new Date(iso), encode: (d) => d.toISOString() },
    );

    it('decode direction awaits an async input schema and an async output schema', async () => {
      const ok = await asyncSchemaCodec.safeParseAsync('2026-01-01T00:00:00.000Z');
      expect(ok.success).toBe(true);
      const badInput = await asyncSchemaCodec.safeParseAsync('');
      expect(badInput.success).toBe(false);
      const badOutput = await asyncSchemaCodec.safeParseAsync('1999-01-01T00:00:00.000Z');
      expect(badOutput.success).toBe(false);
    });

    it('encode direction awaits an async output schema', async () => {
      const ok = await asyncSchemaCodec.safeEncodeAsync(new Date('2026-01-01T00:00:00.000Z'));
      expect(ok).toEqual({ success: true, data: '2026-01-01T00:00:00.000Z' });
      const bad = await asyncSchemaCodec.safeEncodeAsync(new Date('1999-01-01T00:00:00.000Z'));
      expect(bad.success).toBe(false);
    });
  });
});
