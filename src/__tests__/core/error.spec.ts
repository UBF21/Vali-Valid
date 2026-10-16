import { describe, it, expect } from 'vitest';
import { ValiValidError } from '../../core/error';

describe('ValiValidError', () => {
  it('flatten() serializes nested + indexed paths', () => {
    const err = new ValiValidError([
      { path: ['address', 'zip'], code: 'exactLength', message: 'Must be exactly 5 digits' },
      { path: ['contacts', 0, 'city'], code: 'required', message: 'Required' },
    ]);
    expect(err.flatten()).toEqual({
      'address.zip': ['Must be exactly 5 digits'],
      'contacts[0].city': ['Required'],
    });
  });

  it('format() builds a nested tree with leaf _errors', () => {
    const err = new ValiValidError([
      { path: ['address', 'zip'], code: 'exactLength', message: 'Must be exactly 5 digits' },
    ]);
    expect(err.format()).toEqual({ address: { zip: { _errors: ['Must be exactly 5 digits'] } } });
  });

  it('format() puts top-level issues under root _errors', () => {
    const err = new ValiValidError([{ path: [], code: 'custom', message: 'Bad root value' }]);
    expect(err.format()).toEqual({ _errors: ['Bad root value'] });
  });
});
