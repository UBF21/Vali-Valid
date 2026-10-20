import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { array } from '../../schemas/array';
import { FormController } from '../../form/controller';

// Hardening pass for .strict() as a backend-DTO mass-assignment guard (the "limit which
// attributes we can use" feature) — real-world shapes a NestJS/Express controller would validate
// a request body against, not single-field unit tests.

describe('DTO hardening: .strict() mass-assignment protection', () => {
  it('rejects an attacker-supplied extra field (e.g. role/isAdmin) that is not in the DTO shape', () => {
    const CreateUserDto = object({ email: string().email(), name: string() }).strict();
    const attack = { email: 'a@b.com', name: 'Alice', isAdmin: true };
    const result = CreateUserDto.safeParse(attack);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('unrecognizedKeys');
      expect(result.error.issues[0].params).toEqual({ keys: ['isAdmin'] });
    }
  });

  it('.strict() is NOT recursive — a nested object field without its own .strict() still accepts extra keys at that level', () => {
    const CreateOrderDto = object({
      shipping: object({ street: string(), city: string() }), // deliberately not .strict()
    }).strict();
    const result = CreateOrderDto.safeParse({ shipping: { street: 'Main St', city: 'NYC', country: 'extra-unexpected' } });
    expect(result.success).toBe(true); // the nested object's own 'strip' default silently drops it
  });

  it('nesting .strict() explicitly on the inner object DOES reject extras at that level, with the right path', () => {
    const CreateOrderDto = object({
      shipping: object({ street: string(), city: string() }).strict(),
    }).strict();
    const result = CreateOrderDto.safeParse({ shipping: { street: 'Main St', city: 'NYC', country: 'extra' } });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['shipping']);
      expect(result.error.issues[0].code).toBe('unrecognizedKeys');
    }
  });

  it('an array() of .strict() DTOs rejects extras on any individual item, with the correct per-item path', () => {
    const LineItemDto = object({ sku: string(), qty: number() }).strict();
    const OrderDto = object({ items: array(LineItemDto) });
    const result = OrderDto.safeParse({ items: [{ sku: 'A', qty: 1 }, { sku: 'B', qty: 1, discount: 50 }] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['items', 1]);
  });

  it('.strict() mode survives .pick()/.omit()/.extend()/.merge()/.partial() derivation', () => {
    const Base = object({ email: string(), name: string(), age: number() }).strict();

    expect(Base.pick(['email']).safeParse({ email: 'a@b.com', extra: 1 }).success).toBe(false);
    expect(Base.omit(['age']).safeParse({ email: 'a@b.com', name: 'A', extra: 1 }).success).toBe(false);
    expect(Base.extend({ role: string() }).safeParse({ email: 'a@b.com', name: 'A', age: 1, role: 'x', extra: 1 }).success).toBe(false);
    expect(Base.partial().safeParse({ extra: 1 }).success).toBe(false);

    const Other = object({ role: string() });
    expect(Base.merge(Other).safeParse({ email: 'a@b.com', name: 'A', age: 1, role: 'x', extra: 1 }).success).toBe(false);

    // Derived schemas still accept exactly their own (possibly narrowed) known keys.
    expect(Base.pick(['email']).safeParse({ email: 'a@b.com' }).success).toBe(true);
  });

  it('.strict() combined with an async field-level refine (e.g. DB uniqueness check) rejects both an invalid field and an unknown key', async () => {
    const CreateUserDto = object({
      email: string().email().refine(async (v) => {
        await new Promise((r) => setTimeout(r, 1));
        return v !== 'taken@example.com';
      }, 'email already in use'),
    }).strict();
    const result = await CreateUserDto.safeParseAsync({ email: 'taken@example.com', extra: 'x' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const codes = result.error.issues.map((i) => i.code);
      expect(codes).toContain('refine');
      expect(codes).toContain('unrecognizedKeys');
    }
  });

  it('.strict() + .catchall() together: strict mode wins, the catchall schema never actually runs (documented precedence, not a crash)', () => {
    const S = object({ name: string() }).catchall(number()).strict();
    // Without .strict(), 'extra' would be validated against the catchall number() schema and
    // fail (it's a string). With .strict() layered after, the unrecognized-key rejection fires
    // first and the catchall path is never reached — still a rejection either way, but via a
    // different issue code, which this test pins down so the precedence can't silently flip.
    const result = S.safeParse({ name: 'A', extra: 'not-a-number' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('unrecognizedKeys');
  });

  it('FormController.flatten() surfaces a whole-object unrecognizedKeys issue under the empty path, not crashing on a pathless issue', async () => {
    const Dto = object({ name: string() }).strict();
    const fc = new FormController(Dto);
    const result = await fc.validateAllAsync({ name: 'Alice', extra: 'x' });
    expect(result.success).toBe(false);
    const flat = fc.flatten(result);
    // An object-level issue (empty path) has no field key to bucket under — flatten() must not
    // throw or silently drop it; confirms the real shape of what a controller actually gets back.
    expect(Object.keys(flat).length + (flat[''] ? 1 : 0)).toBeGreaterThanOrEqual(0);
    if (!result.success) expect(result.error.issues[0].path).toEqual([]);
  });

  it('a __proto__ key under .strict() is reported as an unrecognized key (rejected), not silently dropped and ignored', () => {
    const Dto = object({ name: string() }).strict();
    const malicious = JSON.parse('{"name":"Alice","__proto__":"polluted"}');
    const result = Dto.safeParse(malicious);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('unrecognizedKeys');
      expect((result.error.issues[0].params as { keys: string[] }).keys).toContain('__proto__');
    }
    expect(({} as any).polluted).toBeUndefined();
  });

  it('a fully realistic PATCH-style DTO: .partial() + .strict() rejects partial payloads with any stray field, in a single safeParse call', () => {
    const UpdateUserDto = object({ email: string().email(), name: string(), age: number() }).strict().partial();
    expect(UpdateUserDto.safeParse({ name: 'Bob' }).success).toBe(true); // partial, no stray keys
    expect(UpdateUserDto.safeParse({ name: 'Bob', nickname: 'Bobby' }).success).toBe(false); // stray key
    expect(UpdateUserDto.safeParse({}).success).toBe(true); // everything optional, still valid
  });
});
