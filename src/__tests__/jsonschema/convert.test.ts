import { describe, it, expect } from 'vitest';
import {
  toJSONSchema, toOpenAPI,
  string, number, boolean, date, bigint, literal, enumSchema, nativeEnum,
  object, array, tuple, record, setSchema, mapSchema, union, discriminatedUnion,
  intersection, lazy, never, voidSchema, symbol, functionSchema, promise, instanceOf,
  codec, preprocess,
} from '../../index';

describe('toJSONSchema() — primitives', () => {
  it('string() -> { type: "string" }', () => {
    expect(toJSONSchema(string())).toMatchObject({ type: 'string' });
  });

  it('number() -> { type: "number" }, int() -> { type: "integer" }', () => {
    expect(toJSONSchema(number())).toMatchObject({ type: 'number' });
    expect(toJSONSchema(number().int())).toMatchObject({ type: 'integer' });
  });

  it('boolean() -> { type: "boolean" }', () => {
    expect(toJSONSchema(boolean())).toMatchObject({ type: 'boolean' });
  });

  it('literal(5) -> { const: 5 }', () => {
    expect(toJSONSchema(literal(5))).toMatchObject({ const: 5 });
  });

  it('every emitted fragment carries the top-level $schema key', () => {
    expect(toJSONSchema(string())).toHaveProperty('$schema', 'http://json-schema.org/draft-07/schema#');
  });
});

describe('toJSONSchema() — string checks map to JSON Schema keywords', () => {
  it('minLength/maxLength', () => {
    expect(toJSONSchema(string().minLength(3).maxLength(10))).toMatchObject({ minLength: 3, maxLength: 10 });
  });
  it('exactLength -> minLength+maxLength', () => {
    expect(toJSONSchema(string().exactLength(5))).toMatchObject({ minLength: 5, maxLength: 5 });
  });
  it('email -> format: email', () => {
    expect(toJSONSchema(string().email())).toMatchObject({ format: 'email' });
  });
  it('pattern() -> pattern: source', () => {
    expect(toJSONSchema(string().pattern(/^[a-z]+$/))).toMatchObject({ pattern: '^[a-z]+$' });
  });
  it('url()/uuid()/ipv4()/ipv6() -> format', () => {
    expect(toJSONSchema(string().url())).toMatchObject({ format: 'uri' });
    expect(toJSONSchema(string().uuid())).toMatchObject({ format: 'uuid' });
    expect(toJSONSchema(string().ipv4())).toMatchObject({ format: 'ipv4' });
    expect(toJSONSchema(string().ipv6())).toMatchObject({ format: 'ipv6' });
  });
  it('a check with no JSON Schema equivalent lands in x-vali-valid, not a wrong keyword', () => {
    const fragment = toJSONSchema(string().passwordStrength());
    expect(fragment).not.toHaveProperty('passwordStrength');
    expect((fragment as any)['x-vali-valid'].checks).toEqual([{ code: 'passwordStrength' }]);
  });
  it('an unmapped check WITH params preserves them in x-vali-valid', () => {
    const fragment = toJSONSchema(string().contains('needle')) as any;
    expect(fragment['x-vali-valid'].checks).toEqual([{ code: 'contains', params: { needle: 'needle' } }]);
  });
});

describe('toJSONSchema() — number checks', () => {
  it('numberRange -> minimum/maximum', () => {
    expect(toJSONSchema(number().numberRange(1, 10))).toMatchObject({ minimum: 1, maximum: 10 });
  });
  it('greaterThan/lessThan -> exclusiveMinimum/exclusiveMaximum', () => {
    expect(toJSONSchema(number().greaterThan(0).lessThan(100))).toMatchObject({ exclusiveMinimum: 0, exclusiveMaximum: 100 });
  });
  it('multipleOf', () => {
    expect(toJSONSchema(number().multipleOf(5))).toMatchObject({ multipleOf: 5 });
  });
  it('positive/negative -> exclusiveMinimum/exclusiveMaximum 0', () => {
    expect(toJSONSchema(number().positive())).toMatchObject({ exclusiveMinimum: 0 });
    expect(toJSONSchema(number().negative())).toMatchObject({ exclusiveMaximum: 0 });
  });
  it('greaterThanOrEqual -> minimum', () => {
    expect(toJSONSchema(number().greaterThanOrEqual(1))).toMatchObject({ minimum: 1 });
  });
});

describe('toJSONSchema() — array', () => {
  it('array(string()) -> items', () => {
    expect(toJSONSchema(array(string()))).toMatchObject({ type: 'array', items: { type: 'string' } });
  });
  it('arrayMinLength/arrayMaxLength -> minItems/maxItems', () => {
    expect(toJSONSchema(array(string()).arrayMinLength(1).arrayMaxLength(5))).toMatchObject({ minItems: 1, maxItems: 5 });
  });
  it('arrayUnique -> uniqueItems', () => {
    expect(toJSONSchema(array(string()).arrayUnique())).toMatchObject({ uniqueItems: true });
  });
});

describe('toJSONSchema() — object', () => {
  it('required fields vs optional fields', () => {
    const schema = object({ name: string(), nickname: string().optional() });
    const fragment = toJSONSchema(schema) as any;
    expect(fragment.type).toBe('object');
    expect(fragment.properties.name).toMatchObject({ type: 'string' });
    expect(fragment.properties.nickname).toMatchObject({ type: 'string' });
    expect(fragment.required).toEqual(['name']);
  });

  it('.strict() -> additionalProperties: false', () => {
    expect(toJSONSchema(object({ a: string() }).strict())).toMatchObject({ additionalProperties: false });
  });

  it('.passthrough() -> additionalProperties: true', () => {
    expect(toJSONSchema(object({ a: string() }).passthrough())).toMatchObject({ additionalProperties: true });
  });

  it('.catchall(schema) -> additionalProperties: <converted schema>', () => {
    const fragment = toJSONSchema(object({ a: string() }).catchall(number())) as any;
    expect(fragment.additionalProperties).toMatchObject({ type: 'number' });
  });
});

describe('toJSONSchema() — enums', () => {
  it('enumSchema() -> enum + type string', () => {
    expect(toJSONSchema(enumSchema(['a', 'b']))).toMatchObject({ type: 'string', enum: ['a', 'b'] });
  });
  it('nativeEnum() -> enum', () => {
    enum Color { Red = 'red', Blue = 'blue' }
    const fragment = toJSONSchema(nativeEnum(Color)) as any;
    expect(fragment.enum.sort()).toEqual(['blue', 'red']);
  });
});

describe('toJSONSchema() — composition', () => {
  it('union() -> anyOf', () => {
    expect(toJSONSchema(union([string(), number()]))).toMatchObject({ anyOf: [{ type: 'string' }, { type: 'number' }] });
  });

  it('intersection() -> allOf', () => {
    const a = object({ x: string() });
    const b = object({ y: number() });
    const fragment = toJSONSchema(intersection(a, b)) as any;
    expect(fragment.allOf).toHaveLength(2);
  });

  it('discriminatedUnion() -> oneOf over variants', () => {
    const schema = discriminatedUnion('kind', {
      a: object({ kind: literal('a'), x: string() }),
      b: object({ kind: literal('b'), y: number() }),
    });
    const fragment = toJSONSchema(schema) as any;
    expect(fragment.oneOf).toHaveLength(2);
  });

  it('tuple() -> items array (draft-07 tuple form) + additionalItems: false without rest', () => {
    const fragment = toJSONSchema(tuple([string(), number()])) as any;
    expect(fragment.items).toEqual([{ type: 'string' }, { type: 'number' }]);
    expect(fragment.additionalItems).toBe(false);
  });

  it('record() -> additionalProperties + propertyNames', () => {
    const fragment = toJSONSchema(record(string(), number())) as any;
    expect(fragment.type).toBe('object');
    expect(fragment.additionalProperties).toMatchObject({ type: 'number' });
  });

  it('setSchema() -> array + uniqueItems: true', () => {
    expect(toJSONSchema(setSchema(string()))).toMatchObject({ type: 'array', items: { type: 'string' }, uniqueItems: true });
  });

  it('mapSchema() -> array of [key, value] pairs (best-effort — Maps are not JSON-native)', () => {
    const fragment = toJSONSchema(mapSchema(string(), number())) as any;
    expect(fragment.type).toBe('array');
    expect(fragment.items.type).toBe('array');
  });
});

describe('toJSONSchema() — modifiers', () => {
  it('optional() does not affect the field fragment itself, only the parent\'s required list', () => {
    expect(toJSONSchema(string().optional())).toMatchObject({ type: 'string' });
  });

  it('nullable() -> type becomes [X, "null"]', () => {
    const fragment = toJSONSchema(string().nullable()) as any;
    expect(fragment.type.sort()).toEqual(['null', 'string']);
  });

  it('default() -> carries the default value', () => {
    expect(toJSONSchema(string().default('x'))).toMatchObject({ type: 'string', default: 'x' });
  });

  it('.describe() -> description', () => {
    expect(toJSONSchema(string().describe('a name'))).toMatchObject({ description: 'a name' });
  });

  it('.meta() keys merge directly into the fragment', () => {
    expect(toJSONSchema(string().meta({ title: 'Name' }))).toMatchObject({ title: 'Name' });
  });
});

describe('toJSONSchema() — lazy()/recursive schemas', () => {
  it('resolves a non-recursive lazy() schema transparently', () => {
    expect(toJSONSchema(lazy(() => string() as any))).toMatchObject({ type: 'string' });
  });

  it('throws a clear error for a genuinely self-referential schema (no $ref/$defs support)', () => {
    const category: any = object({
      name: string(),
      children: array(lazy(() => category)),
    });
    expect(() => toJSONSchema(category)).toThrow(/recursive/i);
  });
});

describe('toJSONSchema() — codec()', () => {
  it('represents the wire (input-schema) side', () => {
    const isoDate = codec(string(), date(), { decode: (s) => new Date(s), encode: (d) => d.toISOString() });
    expect(toJSONSchema(isoDate)).toMatchObject({ type: 'string' });
  });
});

describe('toJSONSchema() — types with no native JSON representation (documented best-effort)', () => {
  it('never() -> { not: {} }', () => {
    expect(toJSONSchema(never())).toMatchObject({ not: {} });
  });
  it('bigint() -> best-effort numeric-string pattern, flagged via x-vali-valid', () => {
    const fragment = toJSONSchema(bigint()) as any;
    expect(fragment.type).toBe('string');
    expect(fragment['x-vali-valid'].representable).toBe(false);
  });
  it('voidSchema()/symbol()/functionSchema()/promise()/instanceOf() fall back to an unconstrained fragment flagged not representable', () => {
    const schemas: any[] = [voidSchema(), symbol(), functionSchema(), promise(string()), instanceOf(Date)];
    for (const s of schemas) {
      const fragment = toJSONSchema(s) as any;
      expect(fragment['x-vali-valid'].representable).toBe(false);
    }
  });
});

describe('toJSONSchema() — remaining branch coverage', () => {
  it('number().lessThanOrEqual()', () => {
    expect(toJSONSchema(number().lessThanOrEqual(10))).toMatchObject({ maximum: 10 });
  });
  it('array().arrayExactLength()/arrayContains()', () => {
    expect(toJSONSchema(array(string()).arrayExactLength(3))).toMatchObject({ minItems: 3, maxItems: 3 });
    expect(toJSONSchema(array(string()).arrayContains('x'))).toMatchObject({ contains: { const: 'x' } });
  });
  it('nullable() applied to an anyOf fragment (no single `type` key) wraps instead of mutating', () => {
    const fragment = toJSONSchema(union([string(), number()]).nullable()) as any;
    expect(fragment.anyOf).toHaveLength(2);
    expect(fragment.anyOf[1]).toEqual({ type: 'null' });
  });
  it('double nullable() hits the type-array branch', () => {
    const fragment = toJSONSchema(string().nullable().nullable()) as any;
    expect(fragment.type).toEqual(['string', 'null', 'null']);
  });
  it('object() with every field optional has no `required` key', () => {
    expect(toJSONSchema(object({ a: string().optional() }))).not.toHaveProperty('required');
  });
  it('discriminatedUnion() + toOpenAPI() adds the discriminator keyword', () => {
    const schema = discriminatedUnion('kind', { a: object({ kind: literal('a') }) });
    const fragment = toOpenAPI(schema) as any;
    expect(fragment.discriminator).toEqual({ propertyName: 'kind' });
  });
  it('tuple() with a rest schema -> additionalItems: <converted rest>', () => {
    const fragment = toJSONSchema(tuple([string()], number())) as any;
    expect(fragment.additionalItems).toMatchObject({ type: 'number' });
  });
  it('nativeEnum() of numeric values -> type: number (plain object, not a TS enum — TS numeric enums reverse-map, mixing string keys into Object.values())', () => {
    expect(toJSONSchema(nativeEnum({ Low: 1, High: 2 } as const))).toMatchObject({ type: 'number' });
  });
  it('nativeEnum() of mixed string/number values -> enum only, no `type` guess', () => {
    const fragment = toJSONSchema(nativeEnum({ a: 'x', b: 2 } as const)) as any;
    expect(fragment).not.toHaveProperty('type');
    expect(fragment.enum.sort()).toEqual([2, 'x']);
  });
  it('date() -> best-effort date-time string, flagged via x-vali-valid', () => {
    const fragment = toJSONSchema(date()) as any;
    expect(fragment).toMatchObject({ type: 'string', format: 'date-time' });
    expect(fragment['x-vali-valid'].representable).toBe(false);
  });
  it('default() with a factory function resolves it', () => {
    expect(toJSONSchema(string().default(() => 'computed'))).toMatchObject({ default: 'computed' });
  });
  it('default() with a factory function that throws falls back to no default', () => {
    const fragment = toJSONSchema(
      string().default(() => {
        throw new Error('boom');
      }),
    );
    expect(fragment).not.toHaveProperty('default');
  });
  it('preprocess() converts via its wrapped (output-side) schema', () => {
    expect(toJSONSchema(preprocess((v) => String(v), string()))).toMatchObject({ type: 'string' });
  });
  it('nullish()/catch()/transform()/pipe()/when() all convert via their wrapped schema', () => {
    expect(toJSONSchema(string().nullish())).toMatchObject({ type: ['string', 'null'] });
    expect(toJSONSchema(string().catch('fallback'))).toMatchObject({ type: 'string' });
    expect(toJSONSchema(string().transform((s) => s.length))).toMatchObject({ type: 'string' });
    expect(toJSONSchema(string().pipe(string().minLength(1)))).toMatchObject({ type: 'string' });
    const schema = object({ a: string(), b: string().when(['a'], { is: () => true, then: string() }) });
    expect((toJSONSchema(schema) as any).properties.b).toMatchObject({ type: 'string' });
  });
});

describe('toOpenAPI()', () => {
  it('does not emit a $schema key', () => {
    expect(toOpenAPI(string())).not.toHaveProperty('$schema');
  });

  it('nullable() -> { type, nullable: true } (OpenAPI 3.0 style, not a type array)', () => {
    const fragment = toOpenAPI(string().nullable()) as any;
    expect(fragment).toMatchObject({ type: 'string', nullable: true });
  });
});
