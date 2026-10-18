import { describe, it, expect } from 'vitest';
import { intersection } from '../../schemas/intersection';
import { lazy } from '../../schemas/lazy';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { array } from '../../schemas/array';
import type { Schema } from '../../core/schema';

describe('intersection()/.and()', () => {
  it('requires both schemas to pass; merges object outputs', () => {
    const A = object({ id: string() });
    const B = object({ name: string() });
    const S = intersection(A, B);
    expect(S.safeParse({ id: 'x', name: 'y' })).toEqual({ success: true, data: { id: 'x', name: 'y' } });
  });

  it('.and() is sugar for intersection', () => {
    const S = object({ id: string() }).and(object({ name: string() }));
    expect(S.safeParse({ id: 'x', name: 'y' })).toEqual({ success: true, data: { id: 'x', name: 'y' } });
  });
});

describe('lazy()', () => {
  it('supports recursive schemas', () => {
    type Category = { name: string; subs: Category[] };
    const CategorySchema: Schema<Category> = object({
      name: string(),
      subs: array(lazy(() => CategorySchema)),
    }) as any;

    const result = CategorySchema.safeParse({ name: 'root', subs: [{ name: 'child', subs: [] }] });
    expect(result).toEqual({ success: true, data: { name: 'root', subs: [{ name: 'child', subs: [] }] } });
  });
});
