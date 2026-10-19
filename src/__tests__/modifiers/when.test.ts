import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('.when()', () => {
  it('literal is + otherwise — single watched field', () => {
    const S = object({
      method: string(),
      email: string().when('method', { is: 'email', then: string().email(), otherwise: string().optional() as any }),
    });
    expect(S.safeParse({ method: 'email', email: 'a@b.com' })).toEqual({ success: true, data: { method: 'email', email: 'a@b.com' } });
    expect(S.safeParse({ method: 'email', email: 'bad' }).success).toBe(false);
    expect(S.safeParse({ method: 'phone' })).toEqual({ success: true, data: { method: 'phone' } });
  });

  it('predicate is + multi-field watch', () => {
    const S = object({
      country: string(),
      state: string().optional(),
      notes: string().when(['country', 'state'], {
        is: (country: unknown, state: unknown) => country === 'US' && !state,
        then: string().minLength(2),
      }),
    });
    const result = S.safeParse({ country: 'US', notes: '' });
    expect(result.success).toBe(false);
  });

  it('.when() keeps the base inferred type — runtime-only (spec §6.3)', () => {
    const emailField = string().when('method', { is: 'email', then: string().email() });
    expect(typeof emailField.safeParse('x')).toBe('object'); // still a string-typed schema at runtime
  });

  // Round-6 stress test, bug #11: an `async (...) => boolean` `is` predicate returns a Promise,
  // which is truthy — so without detection, `matches` was always `true` regardless of what the
  // predicate actually resolved to, silently selecting `then` and reporting a wrong-but-valid-
  // looking result instead of throwing or correctly picking `otherwise`. Fixed by detecting an
  // async `is` (same `AsyncFunction` convention as `.refine()`/`.superRefine()`), folding it into
  // `_hasAsync`, and awaiting it before branching.
  it('async `is` predicate resolving false correctly selects `otherwise`, not `then`', async () => {
    const S = object({
      method: string(),
      email: string().when('method', {
        is: async (method: unknown) => method === 'email',
        then: string().email(),
        otherwise: string().optional() as any,
      }),
    });
    expect(S._hasAsync).toBe(true);
    const r = await S.safeParseAsync({ method: 'phone' });
    expect(r).toEqual({ success: true, data: { method: 'phone' } });
  });

  it('async `is` predicate resolving true correctly selects `then`', async () => {
    const S = object({
      method: string(),
      email: string().when('method', {
        is: async (method: unknown) => method === 'email',
        then: string().email(),
        otherwise: string().optional() as any,
      }),
    });
    const ok = await S.safeParseAsync({ method: 'email', email: 'a@b.com' });
    expect(ok).toEqual({ success: true, data: { method: 'email', email: 'a@b.com' } });
    const bad = await S.safeParseAsync({ method: 'email', email: 'not-an-email' });
    expect(bad.success).toBe(false);
  });

  it('async `is` predicate makes sync parse()/safeParse() throw the upfront "use *Async" error, not silently misbehave', () => {
    const S = object({
      method: string(),
      email: string().when('method', {
        is: async (method: unknown) => method === 'email',
        then: string().email(),
        otherwise: string().optional() as any,
      }),
    });
    expect(() => S.safeParse({ method: 'phone' })).toThrow(/use safeParseAsync/);
    expect(() => S.parse({ method: 'phone' })).toThrow(/use parseAsync/);
  });

  it('nested when() inside when() — both levels resolve correctly', async () => {
    const S = object({
      country: string(),
      region: string().optional(),
      zip: string().when('country', {
        is: (c: unknown) => c === 'US',
        then: string().minLength(5).when('region', {
          is: async (r: unknown) => r === 'CA',
          then: string().minLength(5).refine((z) => z.startsWith('9'), 'CA zips start with 9'),
          otherwise: string().minLength(5),
        }) as any,
        otherwise: string().optional() as any,
      }),
    });
    const ok = await S.safeParseAsync({ country: 'US', region: 'CA', zip: '94105' });
    expect(ok.success).toBe(true);
    const bad = await S.safeParseAsync({ country: 'US', region: 'CA', zip: '10001' });
    expect(bad.success).toBe(false);
    const other = await S.safeParseAsync({ country: 'US', region: 'NY', zip: '10001' });
    expect(other.success).toBe(true);
    const skipped = await S.safeParseAsync({ country: 'MX' });
    expect(skipped).toEqual({ success: true, data: { country: 'MX' } });
  });
});
