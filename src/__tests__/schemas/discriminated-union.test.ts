import { describe, it, expect } from 'vitest';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { object } from '../../schemas/object';
import { literal } from '../../schemas/literal';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('discriminatedUnion()', () => {
  it('map form — O(1) lookup, injects the discriminator literal', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number(), y: number() }),
      keypress: object({ key: string() }),
    });
    expect(S.safeParse({ type: 'click', x: 1, y: 2 })).toEqual({ success: true, data: { type: 'click', x: 1, y: 2 } });
    expect(S.safeParse({ type: 'keypress', key: 'a' })).toEqual({ success: true, data: { type: 'keypress', key: 'a' } });
  });

  it('array form — each variant declares its own literal', () => {
    const S = discriminatedUnion('type', [
      object({ type: literal('click'), x: number() }),
      object({ type: literal('keypress'), key: string() }),
    ]);
    expect(S.safeParse({ type: 'click', x: 1 })).toEqual({ success: true, data: { type: 'click', x: 1 } });
  });

  it('unknown discriminator value → invalid_discriminator issue with valid options', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number() }),
      keypress: object({ key: string() }),
    });
    const result = S.safeParse({ type: 'scroll' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].code).toBe('invalid_discriminator');
      expect(result.error.issues[0].params).toEqual({ key: 'type', options: ['click', 'keypress'] });
    }
  });
});
