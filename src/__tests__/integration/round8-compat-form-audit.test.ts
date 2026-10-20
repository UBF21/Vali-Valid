import { describe, it, expect } from 'vitest';
import { ValiValid, rule, RuleBuilder } from '../../compat/index';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

/**
 * Round 8 — adversarial audit of `src/compat/` and `src/form/`, the two layers no prior round
 * touched. Both are documented as fully synchronous: `compat`'s `RuleBuilder`/`rule()` only
 * expose `required`/`email`/`minLength`/`maxLength` (all sync checks), and `FormController`
 * is a thin, stateless passthrough to `schema.safeParse()`/`.safeParse()` on each call — no
 * internal pending/valid state is ever cached between calls. This file documents and locks down
 * both the expected LOUD failure (async schema fed into a sync-only call site) and the engine's
 * per-call isolation (no shared mutable state that an out-of-order async resolution could corrupt).
 */
describe('round 8 — compat/ audit', () => {
  it('RuleBuilder only exposes sync checks — no API surface accepts a user callback at all', () => {
    // Exhaustive inventory: required/email/minLength/maxLength, build(). None take a callback.
    const b = rule().required().email().minLength(1).maxLength(50);
    expect(b).toBeInstanceOf(RuleBuilder);
    expect(b.build()._hasAsync).toBe(false);
  });

  it('ValiValid.validateSync()/validateFieldSync() stay sync for the documented compat subset', () => {
    const engine = new ValiValid([{ field: 'email', validations: rule().required().email().build() }]);
    expect(engine.validateSync({ email: 'bad' })).toEqual({ email: ['Does not have email format.'] });
    expect(engine.validateFieldSync('email', 'a@b.com')).toBeNull();
  });

  it('a schema with async validation smuggled past the type system into ValiValid fails LOUDLY, not silently', () => {
    // `V3Config['validations']` is typed as `ReturnType<RuleBuilder['build']>` (a plain
    // StringSchema), but nothing at runtime stops a JS caller (or a TS caller reaching for
    // `as any`) from handing it a schema with an async `.refine()` attached instead. Confirms
    // the "SILENT shape" is NOT present here: the v4 core's own `_hasAsync` guard in
    // `Schema.safeParse()` throws a clear, documented error — `compat` does not swallow or
    // mask it, and does not return a wrong-but-plausible sync result.
    const asyncField = string().refine(async (v) => v.length > 2, 'too short') as any;
    const engine = new ValiValid([{ field: 'name', validations: asyncField }]);
    expect(() => engine.validateSync({ name: 'ab' })).toThrow(/async rules/i);
    expect(() => engine.validateFieldSync('name', 'ab')).toThrow(/async rules/i);
  });
});

describe('round 8 — form/ audit', () => {
  const AsyncSchema = object({
    name: string().refine(async (v) => v.length > 2, 'too short'),
  });

  it('validateField() on an async-validated schema throws LOUDLY instead of returning a wrong sync verdict', () => {
    // FormController has no async-aware method at all (no validateFieldAsync/validateAllAsync) —
    // every call is a thin passthrough to `schema.safeParse()`. Confirms it does not catch/
    // swallow the engine's "use safeParseAsync()" throw into a generic/silent result.
    const fc = new FormController(AsyncSchema);
    expect(() => fc.validateField('name', 'ab', { name: 'ab' })).toThrow(/safeParseAsync/i);
  });

  it('validateAll() on an async-validated schema throws LOUDLY for the same reason', () => {
    const fc = new FormController(AsyncSchema);
    expect(() => fc.validateAll({ name: 'ab' })).toThrow(/safeParseAsync/i);
  });

  it('watchersOf()/.when() detection works independent of the async flag of the watched schema', () => {
    const WhenAsync = object({
      country: string(),
      state: string().when('country', {
        is: async (c: unknown) => c === 'US',
        then: string().minLength(1),
      }),
    });
    const fc = new FormController(WhenAsync);
    expect(fc.watchersOf('country')).toEqual(['state']);
  });
});

describe('round 8 — part 3: fresh adversarial compat + form + core combinations', () => {
  it('a compat-built schema used inside a FormController, with an async rule smuggled in, fails loudly at the FormController boundary (not halfway through)', () => {
    const smuggled = rule().required().build();
    // Attach an async check the same way a JS caller could, even though RuleBuilder itself
    // never exposes `.refine()`.
    (smuggled as any).refine(async (v: string) => v !== 'blocked', 'blocked value');
    const schema = object({ name: smuggled as any });
    const fc = new FormController(schema);
    expect(() => fc.validateField('name', 'ok', { name: 'ok' })).toThrow(/safeParseAsync/i);
    // Confirm it fails BEFORE producing any partial/corrupted output — safeParse never gets
    // called in a way that could return a stale success.
    expect(() => fc.validateAll({ name: 'ok' })).toThrow(/safeParseAsync/i);
  });

  it('rapid out-of-order async resolutions on the same schema never cross-contaminate concurrent parses', async () => {
    // Simulates "fast typing": 20 concurrent `safeParseAsync()` calls on the SAME schema
    // instance, each with a different input and a randomized resolve delay so results settle
    // out of order. Each call must get back the result that matches ITS OWN input — proving
    // the core's per-call `ParseContext` (fresh object, see core/context.ts) isn't shared
    // mutable state that an out-of-order resolution could corrupt. This is the engine-level
    // precondition a form controller's own debouncing/"last call wins" logic would need —
    // FormController itself exposes no async method, so this guards the layer underneath it.
    const schema = object({
      value: string().refine(async (v) => {
        const delayMs = Math.floor(Math.random() * 20);
        await new Promise((r) => setTimeout(r, delayMs));
        return v.length > 0;
      }),
    });
    const calls = Array.from({ length: 20 }, (_, i) => schema.safeParseAsync({ value: `input-${i}` }));
    const results = await Promise.all(calls);
    results.forEach((result, i) => {
      expect(result.success).toBe(true);
      if (result.success) expect(result.data.value).toBe(`input-${i}`);
    });
  });
});
