import { describe, it, expect } from 'vitest';
import { ValiValid, rule } from '../../compat/index';

describe('vali-valid/compat shim', () => {
  it('emulates new ValiValid(configs).validateSync() over the v4 core', () => {
    const engine = new ValiValid([
      { field: 'email', validations: rule().required().email().build() },
    ]);
    expect(engine.validateSync({ email: 'bad' })).toEqual({ email: ['Does not have email format.'] });
    expect(engine.validateSync({ email: 'a@b.com' })).toEqual({ email: null });
  });

  it('emulates validateFieldSync() for a single field', () => {
    const engine = new ValiValid([
      { field: 'name', validations: rule().required().minLength(3).build() },
    ]);
    expect(engine.validateFieldSync('name', 'ab')).toEqual(['The field must have at least 3 characters.']);
    expect(engine.validateFieldSync('name', 'abc')).toBeNull();
  });

  it('validateSync() still reports a required field that is entirely absent from the input (round 10 regression)', () => {
    const engine = new ValiValid<{ name: string; email: string }>([
      { field: 'name', validations: rule().required().build() },
      { field: 'email', validations: rule().required().email().build() },
    ]);
    // 'email' key is missing entirely, not just an empty string — must still show up as an error,
    // not be silently dropped just because `Object.keys(fields)` wouldn't include it.
    const result = engine.validateSync({ name: 'Alice' } as any);
    expect(result.email).not.toBeNull();
    expect(result).toEqual({ name: null, email: ['Expected string, received undefined.'] });
  });
});
