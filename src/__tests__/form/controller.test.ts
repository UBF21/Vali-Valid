import { describe, it, expect } from 'vitest';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { array } from '../../schemas/array';

describe('FormController', () => {
  const UserSchema = object({
    name: string().minLength(2),
    country: string(),
    state: string().when('country', { is: 'US', then: string().minLength(1) }),
  });

  it('validateField() validates one field using the full form context', () => {
    const fc = new FormController(UserSchema);
    expect(fc.validateField('name', 'A', { name: 'A', country: 'AR', state: '' })).toEqual(['The field must have at least 2 characters.']);
    expect(fc.validateField('name', 'Ana', { name: 'Ana', country: 'AR', state: '' })).toBeNull();
  });

  it('validateField() never mixes a warning-severity issue into its error messages (v4.7.2 fix)', () => {
    const Schema = object({
      password: string().refine((v) => v.length >= 8, 'Too short').refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }),
    });
    const fc = new FormController(Schema);
    // too short AND weak — only the blocking error should come back, not the warning mixed in
    expect(fc.validateField('password', 'short', { password: 'short' })).toEqual(['Too short']);
    // long enough but still weak — the warning alone must NOT make validateField() report an error
    expect(fc.validateField('password', 'longenough', { password: 'longenough' })).toBeNull();
  });

  it('validateFieldWithWarnings() returns both in one parse call, warnings never null', () => {
    const Schema = object({
      password: string().refine((v) => v.length >= 8, 'Too short').refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }),
    });
    const fc = new FormController(Schema);
    expect(fc.validateFieldWithWarnings('password', 'longenough', { password: 'longenough' })).toEqual({ errors: null, warnings: ['Weak (no uppercase)'] });
    expect(fc.validateFieldWithWarnings('password', 'short', { password: 'short' })).toEqual({ errors: ['Too short'], warnings: ['Weak (no uppercase)'] });
    expect(fc.validateFieldWithWarnings('password', 'LONGENOUGH1', { password: 'LONGENOUGH1' })).toEqual({ errors: null, warnings: [] });
  });

  it('validateFieldWithWarningsAsync() works the same way for an async warning check', async () => {
    const Schema = object({ username: string().refine(async (v) => v !== 'taken', 'Username looks similar to a taken one', { severity: 'warning' }) });
    const fc = new FormController(Schema);
    expect(await fc.validateFieldWithWarningsAsync('username', 'taken', { username: 'taken' })).toEqual({ errors: null, warnings: ['Username looks similar to a taken one'] });
  });

  it('validateFieldWithWarningsAsync() does not await an unrelated field\'s slow async check (regression, v4.7.3)', async () => {
    const Schema = object({
      slowField: string().refine(async (v) => { await new Promise((r) => setTimeout(r, 200)); return v !== 'bad'; }, 'slow check failed'),
      fastField: string().minLength(1),
    });
    const fc = new FormController(Schema);
    const start = Date.now();
    const result = await fc.validateFieldWithWarningsAsync('fastField', '', { slowField: 'ok', fastField: '' });
    expect(Date.now() - start).toBeLessThan(150); // well under slowField's 200ms, proves it wasn't awaited
    expect(result.errors).toEqual(['The field must have at least 1 characters.']);
  });

  it('validateFieldWithWarnings() still sees sibling data for a .when()-dependent field after the pick() optimization', () => {
    const fc = new FormController(UserSchema);
    expect(fc.validateFieldWithWarnings('state', '', { name: 'Ana', country: 'US', state: '' }).errors).toEqual(['The field must have at least 1 characters.']);
    expect(fc.validateFieldWithWarnings('state', '', { name: 'Ana', country: 'AR', state: '' }).errors).toBeNull();
  });

  it('falls back to a full-object parse (no pick() optimization) when the root schema has an object-level cross-field .refine() (regression, v4.7.3)', () => {
    // If `.pick(['confirm'])` were used here, the picked schema's own output would be
    // `{confirm}` only — `d.password` would be `undefined` and `.length` would throw, since the
    // root refine assumes the full object shape. The fallback must parse the full object instead.
    const Schema = object({ password: string(), confirm: string() }).refine((d) => d.password.length === d.confirm.length, 'Passwords must match length');
    const fc = new FormController(Schema);
    expect(() => fc.validateField('confirm', 'b', { password: 'a', confirm: 'b' })).not.toThrow();
  });

  it('flatten() excludes warnings, flattenWarnings() returns them grouped by field, even on a successful result', () => {
    const Schema = object({
      password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }),
    });
    const fc = new FormController(Schema);
    const result = Schema.safeParse({ password: 'longenough' });
    expect(fc.flatten(result)).toEqual({});
    expect(fc.flattenWarnings(result)).toEqual({ password: ['Weak (no uppercase)'] });
  });

  it('watchersOf() returns fields whose .when() depends on the given field', () => {
    const fc = new FormController(UserSchema);
    expect(fc.watchersOf('country')).toEqual(['state']);
  });

  it('watchersOf() returns an empty array for a field nothing watches', () => {
    const fc = new FormController(UserSchema);
    expect(fc.watchersOf('name')).toEqual([]);
  });

  it('registerWatchedFields() skips re-adding a watcher already registered for the same watched field', () => {
    // `.when(['country', 'country'], ...)` depends on the same watched field twice — the second
    // iteration must not push a duplicate watcher entry.
    const DupeSchema = object({
      name: string(),
      country: string(),
      state: string().when(['country', 'country'], { is: 'US', then: string().minLength(1) }),
    });
    const fc = new FormController(DupeSchema);
    expect(fc.watchersOf('country')).toEqual(['state']);
  });

  it("watchersOf() also tracks a hand-rolled .superRefine({ watches }) cross-field check — not just .when()", () => {
    const ConfirmSchema = object({
      password: string(),
      confirmPassword: string().superRefine(
        (v, ctx) => {
          if (v !== (ctx.parent as { password?: string } | undefined)?.password) {
            ctx.addIssue({ code: 'custom', message: 'Passwords must match' });
          }
        },
        { watches: ['password'] },
      ),
    });
    const fc = new FormController(ConfirmSchema);
    expect(fc.watchersOf('password')).toEqual(['confirmPassword']);
  });

  it('fieldMeta() returns whatever was passed to .meta() on that field', () => {
    const MetaSchema = object({
      email: string().meta({ label: 'Email', widget: 'email' }),
      age: number(),
    });
    const fc = new FormController(MetaSchema);
    expect(fc.fieldMeta('email')).toEqual({ label: 'Email', widget: 'email' });
    expect(fc.fieldMeta('age')).toBeUndefined();
  });

  it('validateArrayItem() validates one element against the array\'s item schema, ignoring the array\'s own min()', () => {
    const TagsSchema = object({ tags: array(string().minLength(2)).min(3, 'Need at least 3 tags') });
    const fc = new FormController(TagsSchema);
    expect(fc.validateArrayItem('tags', 'x')).toEqual(['The field must have at least 2 characters.']);
    expect(fc.validateArrayItem('tags', 'ok')).toBeNull(); // valid item even though the array itself has only 1 < 3
  });

  it('validateArrayItem() throws for a non-array field', () => {
    const fc = new FormController(UserSchema);
    expect(() => fc.validateArrayItem('name', 'x')).toThrow(/not a vv.array\(\) field/);
  });

  it('validateArrayItemAsync() validates one element against an async item schema', async () => {
    const AsyncTagsSchema = object({
      tags: array(string().refine(async (v) => v !== 'banned', 'Tag is banned')),
    });
    const fc = new FormController(AsyncTagsSchema);
    expect(await fc.validateArrayItemAsync('tags', 'banned')).toEqual(['Tag is banned']);
    expect(await fc.validateArrayItemAsync('tags', 'ok')).toBeNull();
  });

  it('validateArrayItemWithWarnings() exposes a warning-only item that validateArrayItem() alone would show as clean (regression, v4.7.4)', () => {
    const TagsSchema = object({
      tags: array(string().minLength(2).refine((v) => v === v.toLowerCase(), 'Tip: lowercase preferred', { severity: 'warning' })),
    });
    const fc = new FormController(TagsSchema);
    expect(fc.validateArrayItem('tags', 'OK')).toBeNull(); // warning-only item: errors alone show clean
    expect(fc.validateArrayItemWithWarnings('tags', 'OK')).toEqual({ errors: null, warnings: ['Tip: lowercase preferred'] });
    expect(fc.validateArrayItemWithWarnings('tags', 'x')).toEqual({ errors: ['The field must have at least 2 characters.'], warnings: [] });
  });

  it('validateArrayItemWithWarningsAsync() splits severity for an async item schema', async () => {
    const TagsSchema = object({
      tags: array(string().refine(async (v) => v !== 'banned', 'Tag is banned').refine((v) => v !== 'shout', 'Tip: avoid ALL CAPS', { severity: 'warning' })),
    });
    const fc = new FormController(TagsSchema);
    expect(await fc.validateArrayItemWithWarningsAsync('tags', 'shout')).toEqual({ errors: null, warnings: ['Tip: avoid ALL CAPS'] });
    expect(await fc.validateArrayItemWithWarningsAsync('tags', 'banned')).toEqual({ errors: ['Tag is banned'], warnings: [] });
  });

  it('flatten() converts a safeParse error into the v3-shaped flat map', () => {
    const fc = new FormController(UserSchema);
    const result = UserSchema.safeParse({ name: 'A', country: 'US', state: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(fc.flatten(result)).toMatchObject({ name: ['The field must have at least 2 characters.'] });
    }
  });

  it('flatten() returns {} for a successful result', () => {
    const fc = new FormController(UserSchema);
    const result = UserSchema.safeParse({ name: 'Ana', country: 'AR', state: '' });
    expect(result.success).toBe(true);
    expect(fc.flatten(result)).toEqual({});
  });

  it('validateField() returns null when the requested field is valid even though another field failed', () => {
    const fc = new FormController(UserSchema);
    // 'name' is too short (invalid), but 'country' itself is valid — validateField('country', ...)
    // must filter down to zero matching issues and return null, not the unrelated 'name' error.
    expect(fc.validateField('country', 'AR', { name: 'A', country: 'AR', state: '' })).toBeNull();
  });

  it('validateAll() delegates to schema.safeParse()', () => {
    const fc = new FormController(UserSchema);
    expect(fc.validateAll({ name: 'Ana', country: 'AR', state: '' }).success).toBe(true);
  });

  it('validateField()/validateAll() forward a passed options.criteriaMode to schema.safeParse()', () => {
    const MultiCheckSchema = object({ code: string().minLength(5).alpha() });
    const fc = new FormController(MultiCheckSchema);
    const allErrors = fc.validateField('code', '1', { code: '1' }, { criteriaMode: 'all' });
    expect(allErrors).toEqual(expect.arrayContaining([expect.any(String), expect.any(String)]));
    expect(allErrors?.length).toBeGreaterThan(1);
    const firstOnly = fc.validateField('code', '1', { code: '1' }, { criteriaMode: 'firstError' });
    expect(firstOnly?.length).toBe(1);
  });

  it('validateField()/validateAll() forward a passed options.locale to schema.safeParse()', () => {
    const fc = new FormController(UserSchema);
    const esErrors = fc.validateField('name', 'A', { name: 'A', country: 'AR', state: '' }, { locale: 'es' });
    expect(esErrors?.[0]).toMatch(/al menos|caracteres/i);
  });

  it('validateFieldAsync()/validateAllAsync() forward options the same way as their sync counterparts', async () => {
    const MultiCheckSchema = object({ code: string().minLength(5).alpha() });
    const fc = new FormController(MultiCheckSchema);
    const firstOnly = await fc.validateFieldAsync('code', '1', { code: '1' }, { criteriaMode: 'firstError' });
    expect(firstOnly?.length).toBe(1);
    const allResult = await fc.validateAllAsync({ name: 'A', country: 'AR', state: '' } as any, { locale: 'es' });
    expect(allResult.success).toBe(false);
  });

  it('options is optional — calling without it preserves prior default behavior (criteriaMode: all)', () => {
    const MultiCheckSchema = object({ code: string().minLength(5).alpha() });
    const fc = new FormController(MultiCheckSchema);
    const errors = fc.validateField('code', '1', { code: '1' });
    expect(errors?.length).toBeGreaterThan(1);
  });
});
