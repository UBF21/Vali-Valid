import { describe, it, expect } from 'vitest';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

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
});
