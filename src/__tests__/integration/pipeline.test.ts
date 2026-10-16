import { describe, it, expect } from 'vitest';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { coerce } from '../../coerce/index';

describe('pipeline integration — order of operations (spec §4.1)', () => {
  it('mutators run before checks, same type', () => {
    const s = string().trim().minLength(3);
    expect(s.safeParse('  ab  ').success).toBe(false); // trimmed to 'ab' (len 2) before minLength(3)
    expect(s.safeParse('  abc  ')).toEqual({ success: true, data: 'abc' });
  });

  it('transform is terminal; pipe re-validates the new type', () => {
    const s = string().trim().minLength(1).transform((v) => v.length).pipe(number().positive());
    expect(s.safeParse('  hello  ')).toEqual({ success: true, data: 5 });
    expect(s.safeParse('  ').success).toBe(false); // trimmed to '', fails minLength(1) — never reaches transform
  });

  it('coerce schemas accept unknown input and type-check after conversion', () => {
    const s = coerce.number().pipe(number().int().positive());
    expect(s.safeParse('42')).toEqual({ success: true, data: 42 });
    expect(s.safeParse('42.5').success).toBe(false); // coerces to 42.5, fails int()
  });
});
