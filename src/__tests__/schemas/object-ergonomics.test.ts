import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('ObjectSchema ergonomics', () => {
  const Base = object({ id: number(), name: string(), email: string().email() });

  it('.pick() keeps only listed keys', () => {
    const S = Base.pick(['id', 'name']);
    expect(S.safeParse({ id: 1, name: 'x', email: 'bad' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.omit() drops listed keys', () => {
    const S = Base.omit(['email']);
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.extend() adds fields', () => {
    const S = object({ id: number() }).extend({ name: string() });
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.merge() combines two object schemas', () => {
    const A = object({ id: number() });
    const B = object({ name: string() });
    const S = A.merge(B);
    expect(S.safeParse({ id: 1, name: 'x' })).toEqual({ success: true, data: { id: 1, name: 'x' } });
  });

  it('.partial() makes every field optional', () => {
    const S = Base.partial();
    expect(S.safeParse({})).toEqual({ success: true, data: {} });
  });
});
