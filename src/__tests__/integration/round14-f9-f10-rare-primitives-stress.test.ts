import { describe, it, expect } from 'vitest';
import {
  string, number, object, array, union, intersection, record, tuple, setSchema, mapSchema,
  discriminatedUnion, literal, lazy, enumSchema, date,
  symbol, voidSchema, never, functionSchema, promise, instanceOf,
  codec, toJSONSchema, toOpenAPI,
} from '../../index';

describe('round14 stress — rare primitives under modifier combinations', () => {
  it('symbol()/voidSchema()/never()/functionSchema()/promise()/instanceOf() survive optional/nullable/nullish/default stacking', () => {
    expect(symbol().optional().safeParse(undefined).success).toBe(true);
    expect(voidSchema().nullable().safeParse(null).success).toBe(true);
    expect(functionSchema().nullish().safeParse(undefined).success).toBe(true);
    expect(promise(string()).default(() => Promise.resolve('x')).safeParse(undefined).success).toBe(true);
    expect(instanceOf(Date).optional().nullable().safeParse(null).success).toBe(true);
    // never() stays never even through optional() — undefined short-circuits optional, but any
    // real value must still hit never()'s unconditional rejection.
    expect(never().optional().safeParse(5).success).toBe(false);
    expect(never().optional().safeParse(undefined).success).toBe(true);
  });

  it('symbol()/instanceOf() inside array()/object() containers, including async refine races', async () => {
    const schema = object({
      tag: symbol(),
      owner: instanceOf(Date).refine(async (d) => d.getFullYear() >= 2000, 'too old'),
    });
    const ok = await schema.safeParseAsync({ tag: Symbol('x'), owner: new Date('2026-01-01') });
    expect(ok.success).toBe(true);
    const bad = await schema.safeParseAsync({ tag: Symbol('x'), owner: new Date('1999-01-01') });
    expect(bad.success).toBe(false);
  });

  it('promise()/functionSchema() inside union() — correct member selection, no cross-contamination', () => {
    const schema = union([promise(string()), functionSchema()]);
    expect(schema.safeParse(Promise.resolve('x')).success).toBe(true);
    expect(schema.safeParse(() => 1).success).toBe(true);
    expect(schema.safeParse('neither').success).toBe(false);
  });

  it('instanceOf() rejects a lookalike object from a DIFFERENT constructor with the same shape', () => {
    class Real {}
    class Fake {}
    const r = new Real();
    Object.setPrototypeOf(r, Fake.prototype);
    // after reassigning the prototype, `r` is no longer `instanceof Real`
    expect(instanceOf(Real).safeParse(r).success).toBe(false);
  });
});

describe('round14 stress — codec() under concurrency and nesting', () => {
  const isoDate = codec(string(), date(), { decode: (s) => new Date(s), encode: (d) => d.toISOString() });

  it('50 concurrent decode + encode calls never cross-contaminate (no shared mutable state)', async () => {
    const decodes = Array.from({ length: 50 }, (_, i) => isoDate.safeParseAsync(`2026-01-${String((i % 28) + 1).padStart(2, '0')}T00:00:00.000Z`));
    const encodes = Array.from({ length: 50 }, (_, i) => isoDate.safeEncodeAsync(new Date(2026, 0, (i % 28) + 1)));
    const [decodeResults, encodeResults] = await Promise.all([Promise.all(decodes), Promise.all(encodes)]);
    expect(decodeResults.every((r) => r.success)).toBe(true);
    expect(encodeResults.every((r) => r.success)).toBe(true);
    decodeResults.forEach((r, i) => {
      if (r.success) expect((r.data as Date).getUTCDate()).toBe((i % 28) + 1);
    });
  });

  it('codec() nested inside object()/array() — decode direction only reachable via the parent parse', () => {
    const schema = object({ events: array(isoDate) });
    const result = schema.safeParse({ events: ['2026-01-01T00:00:00.000Z', '2026-06-15T00:00:00.000Z'] });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.events[0]).toBeInstanceOf(Date);
      expect(result.data.events[1]).toBeInstanceOf(Date);
    }
  });

  it('codec() whose inputSchema is itself a union — encode must re-validate against the union, not just assume success', () => {
    const flexDate = codec(union([string(), number()]), date(), {
      decode: (v) => (typeof v === 'string' ? new Date(v) : new Date(v)),
      encode: (d) => d.toISOString(),
    });
    const result = flexDate.safeEncode(new Date('2026-01-01T00:00:00.000Z'));
    expect(result.success).toBe(true);
    if (result.success) expect(typeof result.data).toBe('string');
  });

  it('a decode function that throws synchronously is NOT silently swallowed — it propagates, matching .transform()\'s documented behavior for a throwing fn', () => {
    const boom = codec(string(), date(), {
      decode: () => {
        throw new Error('boom');
      },
      encode: (d) => d.toISOString(),
    });
    expect(() => boom.safeParse('x')).toThrow('boom');
  });

  it('.refine() chained onto a codec() nested three levels deep (object > array > codec) still fires', () => {
    const strictDate = isoDate.refine((d) => d.getFullYear() >= 2020, 'too old');
    const schema = object({ list: array(strictDate) });
    const bad = schema.safeParse({ list: ['1999-01-01T00:00:00.000Z'] });
    expect(bad.success).toBe(false);
    const ok = schema.safeParse({ list: ['2026-01-01T00:00:00.000Z'] });
    expect(ok.success).toBe(true);
  });
});

describe('round14 stress — toJSONSchema()/toOpenAPI() adversarial schema trees', () => {
  it('multi-level recursive lazy() (object > array > lazy > object > array > lazy) throws cleanly, no stack overflow', () => {
    const node: any = object({
      value: string(),
      children: array(lazy(() => node)),
    });
    const wrapper: any = object({ root: node });
    expect(() => toJSONSchema(wrapper)).toThrow(/recursive/i);
  });

  it('two SEPARATE (non-cyclic) lazy() references to the same target schema do not falsely trigger the cycle guard', () => {
    const leaf = string();
    const shared = lazy(() => leaf as any);
    const schema = object({ a: shared, b: shared });
    const fragment = toJSONSchema(schema) as any;
    expect(fragment.properties.a).toMatchObject({ type: 'string' });
    expect(fragment.properties.b).toMatchObject({ type: 'string' });
  });

  it('nested intersection(intersection(a, b), c) flattens correctly via recursive allOf', () => {
    const a = object({ x: string() });
    const b = object({ y: number() });
    const c = object({ z: string() });
    const fragment = toJSONSchema(intersection(intersection(a, b), c)) as any;
    expect(fragment.allOf).toHaveLength(2);
    expect(fragment.allOf[0].allOf).toHaveLength(2);
  });

  it('discriminatedUnion() with 10 variants converts every one, in toOpenAPI() with discriminator', () => {
    const variants: Record<string, ReturnType<typeof object>> = {};
    for (let i = 0; i < 10; i++) variants[`v${i}`] = object({ kind: literal(`v${i}`), n: number() });
    const schema = discriminatedUnion('kind', variants as any);
    const fragment = toOpenAPI(schema) as any;
    expect(fragment.oneOf).toHaveLength(10);
    expect(fragment.discriminator).toEqual({ propertyName: 'kind' });
  });

  it('object().strict() with deeply nested optional/nullable/default fields computes `required` correctly', () => {
    const schema = object({
      a: string(),
      b: string().optional(),
      c: string().nullable(),
      d: string().nullish(),
      e: string().default('x'),
    }).strict();
    const fragment = toJSONSchema(schema) as any;
    expect(fragment.required).toEqual(['a', 'c']);
    expect(fragment.additionalProperties).toBe(false);
  });

  it('record() whose key schema is a refined/branded string still converts without crashing', () => {
    const keySchema = string().pattern(/^[a-z]+$/);
    const fragment = toJSONSchema(record(keySchema, number())) as any;
    expect(fragment.propertyNames).toMatchObject({ pattern: '^[a-z]+$' });
  });

  it('tuple() with zero fixed items + a rest schema converts to an empty-prefix tuple', () => {
    const fragment = toJSONSchema(tuple([], number())) as any;
    expect(fragment.items).toEqual([]);
    expect(fragment.additionalItems).toMatchObject({ type: 'number' });
  });

  it('setSchema()/mapSchema() nested inside a union() alongside a primitive convert without throwing', () => {
    const schema = union([setSchema(string()), mapSchema(string(), number()), string()]);
    const fragment = toJSONSchema(schema) as any;
    expect(fragment.anyOf).toHaveLength(3);
    expect(fragment.anyOf[0].uniqueItems).toBe(true);
    expect(fragment.anyOf[1]['x-vali-valid'].representable).toBe(false);
  });

  it('enumSchema() with 200 options converts without truncation', () => {
    const options = Array.from({ length: 200 }, (_, i) => `opt${i}`);
    const fragment = toJSONSchema(enumSchema(options as any)) as any;
    expect(fragment.enum).toHaveLength(200);
  });

  it('calling toJSONSchema() twice on the SAME schema instance produces independent, non-mutated output', () => {
    const schema = object({ a: string().minLength(3) });
    const first = toJSONSchema(schema) as any;
    first.properties.a.minLength = 999; // mutate the first result
    const second = toJSONSchema(schema) as any;
    expect(second.properties.a.minLength).toBe(3); // unaffected — confirms no shared/cached fragment
  });

  it('100 concurrent toJSONSchema() calls on a shared complex schema are all consistent (pure function, no shared mutable state)', async () => {
    const schema = object({
      id: string().uuid(),
      tags: array(string()).arrayMinLength(1),
      status: enumSchema(['active', 'inactive'] as const),
    });
    const results = await Promise.all(Array.from({ length: 100 }, () => Promise.resolve(toJSONSchema(schema))));
    const first = JSON.stringify(results[0]);
    expect(results.every((r) => JSON.stringify(r) === first)).toBe(true);
  });
});
