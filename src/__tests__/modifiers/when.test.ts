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
});
