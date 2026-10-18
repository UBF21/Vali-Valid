import { describe, it, expect, expectTypeOf } from 'vitest';
import { number } from '../../schemas/number';
import { string } from '../../schemas/string';
import type { vv } from '../../index';

describe('brand()/readonly()', () => {
  it('brand() does not change runtime behavior', () => {
    const UserId = number().int().brand<'UserId'>();
    expect(UserId.safeParse(5)).toEqual({ success: true, data: 5 });
    expect(UserId.safeParse(-1.5).success).toBe(false);
  });

  it('readonly() does not change runtime behavior', () => {
    const s = string().readonly();
    expect(s.safeParse('x')).toEqual({ success: true, data: 'x' });
  });

  it('brand() changes the inferred type (compile-time check)', () => {
    const UserId = number().brand<'UserId'>();
    type T = vv.infer<typeof UserId>;
    expectTypeOf<T>().not.toEqualTypeOf<number>();
  });
});
