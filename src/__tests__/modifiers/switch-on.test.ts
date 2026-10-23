import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { FormController } from '../../form/controller';

describe('.switchOn()', () => {
  it('N-way switch — first matching .case() wins, no fallthrough', () => {
    const S = object({
      plan: string(),
      maxSeats: number().switchOn('plan').case('free', number().lessThanOrEqual(1)).case('pro', number().lessThanOrEqual(10)).case('enterprise', number()),
    });
    expect(S.safeParse({ plan: 'free', maxSeats: 1 }).success).toBe(true);
    expect(S.safeParse({ plan: 'free', maxSeats: 2 }).success).toBe(false);
    expect(S.safeParse({ plan: 'pro', maxSeats: 10 }).success).toBe(true);
    expect(S.safeParse({ plan: 'pro', maxSeats: 11 }).success).toBe(false);
    expect(S.safeParse({ plan: 'enterprise', maxSeats: 9999 }).success).toBe(true);
  });

  it('falls back to .default() when no .case() matches', () => {
    const S = object({
      plan: string(),
      maxSeats: number().switchOn('plan').case('free', number().lessThanOrEqual(1)).default(number().lessThanOrEqual(5)),
    });
    expect(S.safeParse({ plan: 'trial', maxSeats: 5 }).success).toBe(true);
    expect(S.safeParse({ plan: 'trial', maxSeats: 6 }).success).toBe(false);
  });

  it('falls back to the base schema itself when no .case() matches and .default() was never called', () => {
    const S = object({
      plan: string(),
      maxSeats: number().positive().switchOn('plan').case('free', number().lessThanOrEqual(1)),
    });
    expect(S.safeParse({ plan: 'unknown', maxSeats: 50 }).success).toBe(true); // base's own .positive() still applies
    expect(S.safeParse({ plan: 'unknown', maxSeats: -1 }).success).toBe(false);
  });

  it('async .case()/.default() schemas correctly propagate _hasAsync and resolve via safeParseAsync', async () => {
    const S = object({
      plan: string(),
      code: string().switchOn('plan').case(
        'pro',
        string().refine(async (v) => v === 'VALID', 'Invalid code'),
      ),
    });
    expect(S._hasAsync).toBe(true);
    expect(() => S.safeParse({ plan: 'pro', code: 'anything' })).toThrow();
    await expect(S.safeParseAsync({ plan: 'pro', code: 'VALID' })).resolves.toMatchObject({ success: true });
    await expect(S.safeParseAsync({ plan: 'pro', code: 'nope' })).resolves.toMatchObject({ success: false });
  });

  it('_isWhen is true and _dependsOn includes the discriminator field', () => {
    const switched = string().switchOn('plan').case('free', string());
    expect(switched._isWhen).toBe(true);
    expect(switched._dependsOn).toEqual(['plan']);
  });

  it("FormController.watchersOf() tracks a .switchOn() field's discriminator, same as .when()", () => {
    const S = object({
      plan: string(),
      maxSeats: number().switchOn('plan').case('free', number().lessThanOrEqual(1)),
    });
    const fc = new FormController(S);
    expect(fc.watchersOf('plan')).toEqual(['maxSeats']);
  });

  it('called in isolation (no containing object, ctx.parent undefined) falls back to .default()/base instead of throwing', () => {
    const switched = number().switchOn('plan').case('free', number().lessThanOrEqual(1)).default(number().lessThanOrEqual(5));
    expect(switched.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(switched.safeParse(6).success).toBe(false);
  });

  it('a .refine() chained onto the .switchOn() wrapper itself still runs (runOwnChecks convention)', () => {
    const S = object({
      plan: string(),
      maxSeats: number()
        .switchOn('plan')
        .case('free', number())
        .refine((v) => v !== 13, 'Unlucky number'),
    });
    expect(S.safeParse({ plan: 'free', maxSeats: 13 }).success).toBe(false);
    expect(S.safeParse({ plan: 'free', maxSeats: 5 }).success).toBe(true);
  });
});
