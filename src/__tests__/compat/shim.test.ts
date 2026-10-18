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
});
