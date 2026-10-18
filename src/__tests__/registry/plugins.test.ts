import { describe, it, expect } from 'vitest';
import { registerValidator, registerValidatorAsync } from '../../registry/index';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('registerValidator()/registerValidatorAsync()', () => {
  it('registers a sync plugin usable via .check()', () => {
    registerValidator('CPF', { fn: (v) => typeof v === 'string' && v.length === 11, group: 'string' });
    expect(string().check('CPF').safeParse('12345678901')).toEqual({ success: true, data: '12345678901' });
    expect(string().check('CPF').safeParse('short').success).toBe(false);
  });

  it('registers an async plugin; marks the schema as async', async () => {
    registerValidatorAsync('UniqueHandle', { asyncFn: async (v) => v !== 'taken' });
    const s = string().check('UniqueHandle');
    expect(s._hasAsync).toBe(true);
    await expect(s.safeParseAsync('taken')).resolves.toMatchObject({ success: false });
    await expect(s.safeParseAsync('free')).resolves.toEqual({ success: true, data: 'free' });
  });

  it('.check() on an unregistered name throws a clear error', () => {
    expect(() => string().check('NotRegistered')).toThrow(/Unknown validator/);
  });

  it('registers an async plugin for NumberSchema; .check() + safeParseAsync work', async () => {
    registerValidatorAsync('IsPrimeAsync', { asyncFn: async (v) => typeof v === 'number' && v === 7 });
    const n = number().check('IsPrimeAsync');
    expect(n._hasAsync).toBe(true);
    await expect(n.safeParseAsync(4)).resolves.toMatchObject({ success: false });
    await expect(n.safeParseAsync(7)).resolves.toEqual({ success: true, data: 7 });
  });
});
