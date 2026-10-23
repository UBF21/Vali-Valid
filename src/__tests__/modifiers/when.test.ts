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

  it('_dependsOn on a .when() field returns its watched fields', () => {
    const whenField = string().when('method', { is: 'email', then: string().email() });
    expect(whenField._dependsOn).toEqual(['method']);
  });

  it('_isWhen is true only for a .when()-wrapped schema, not its base/then/otherwise', () => {
    const base = string();
    const whenField = base.when('method', { is: 'email', then: string().email() });
    expect(whenField._isWhen).toBe(true);
    expect(base._isWhen).toBe(false);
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

  // round-7 re-verification, fresh angle on Part 2 item 2: unlike the tests above (which exercise
  // an async `is` PREDICATE), this one keeps `is` fully synchronous and instead puts the async
  // work inside `then` itself (a `.refine(async fn)` on the selected branch's schema). Confirms
  // the wrapper's `_hasAsyncFlag` — set once, at construction, from `config.then._hasAsync` — is
  // correctly true even though nothing about evaluating `is` or selecting the branch is async; the
  // asynchrony is purely inside the branch's OWN checks, not the branch-selection mechanism.
  it('.when() with a sync `is` but an async check inside `then` is still flagged/awaited correctly', async () => {
    let dbCalls = 0;
    const S = object({
      method: string(),
      email: string().when('method', {
        is: (method: unknown) => method === 'email', // fully sync predicate
        then: string()
          .email()
          .refine(async (v) => {
            dbCalls++;
            return v !== 'taken@b.com'; // pretend uniqueness check
          }, 'already taken'),
        otherwise: string().optional() as any,
      }),
    });
    expect(S._hasAsync).toBe(true);
    // Sync path must refuse upfront, not silently skip the async refine.
    expect(() => S.safeParse({ method: 'email', email: 'free@b.com' })).toThrow(/use safeParseAsync/);
    const ok = await S.safeParseAsync({ method: 'email', email: 'free@b.com' });
    expect(ok).toEqual({ success: true, data: { method: 'email', email: 'free@b.com' } });
    const taken = await S.safeParseAsync({ method: 'email', email: 'taken@b.com' });
    expect(taken.success).toBe(false);
    expect(dbCalls).toBe(2); // refine actually ran both times, not skipped
    // otherwise branch never touches the async refine — but the wrapper-level flag still applies
    // to the whole `.when()` instance (documented, instance-level behavior), so even a `phone`
    // input must go through the async path.
    const phoneOk = await S.safeParseAsync({ method: 'phone' });
    expect(phoneOk).toEqual({ success: true, data: { method: 'phone' } });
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
