import { describe, it, expect, expectTypeOf } from 'vitest';
import { vv, object, string, number } from '../index';

describe('index.ts — named exports + vv namespace', () => {
  it('named exports work directly (max tree-shaking path)', () => {
    const S = object({ name: string().minLength(2), age: number() });
    expect(S.safeParse({ name: 'Ana', age: 30 })).toEqual({ success: true, data: { name: 'Ana', age: 30 } });
  });

  it('vv namespace re-groups the same factories', () => {
    const S = vv.object({ name: vv.string() });
    expect(S.safeParse({ name: 'x' })).toEqual({ success: true, data: { name: 'x' } });
  });

  it('vv.infer extracts the output type', () => {
    const S = vv.object({ name: vv.string(), age: vv.number().optional() });
    type T = vv.infer<typeof S>;
    expectTypeOf<T>().toEqualTypeOf<{ name: string; age?: number }>();
  });
});
