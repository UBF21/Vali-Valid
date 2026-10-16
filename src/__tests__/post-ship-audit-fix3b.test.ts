import { describe, it, expect } from 'vitest';
import { object } from '../schemas/object';
import { string } from '../schemas/string';
import { number } from '../schemas/number';
import { discriminatedUnion } from '../schemas/discriminated-union';

// ── Fix 3b: ObjectSchema ergonomics methods must preserve _checks/_unknownKeys/_catchallSchema ──

describe('post-ship audit fix 3b — ObjectSchema ergonomics must preserve accumulated state', () => {
  const Base = object({ x: number(), y: number() }).refine((v) => v.x >= 0, 'x must be non-negative');

  it('.extend() keeps the refine active — passes when still valid', () => {
    const S = Base.extend({ z: string() });
    expect(S.safeParse({ x: 1, y: 2, z: 'a' })).toEqual({ success: true, data: { x: 1, y: 2, z: 'a' } });
  });

  it('.extend() keeps the refine active — fails when the original invariant breaks (was silently true before the fix)', () => {
    const S = Base.extend({ z: string() });
    const result = S.safeParse({ x: -5, y: 2, z: 'a' });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('x must be non-negative');
  });

  it('.pick() keeps the refine active — passes when still valid', () => {
    const S = Base.pick(['x', 'y']);
    expect(S.safeParse({ x: 1, y: 2 })).toEqual({ success: true, data: { x: 1, y: 2 } });
  });

  it('.pick() keeps the refine active — fails when the original invariant breaks (was silently true before the fix)', () => {
    const S = Base.pick(['x', 'y']);
    const result = S.safeParse({ x: -5, y: 2 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('x must be non-negative');
  });

  it("discriminatedUnion's map-form runs a refine attached to one of its variants (transitively affected via .extend())", () => {
    const Click = object({ x: number() }).refine((v) => v.x >= 0, 'x must be non-negative');
    const S = discriminatedUnion('type', { click: Click });
    expect(S.safeParse({ type: 'click', x: 1 })).toEqual({ success: true, data: { type: 'click', x: 1 } });
    const result = S.safeParse({ type: 'click', x: -1 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('x must be non-negative');
  });
});
