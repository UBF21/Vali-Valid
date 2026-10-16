import { describe, it, expect } from 'vitest';
import { preprocess } from '../../modifiers/preprocess';
import { number } from '../../schemas/number';

describe('preprocess()', () => {
  it('transforms the raw input before the wrapped schema parses it', () => {
    const s = preprocess((input) => (typeof input === 'string' ? input.trim() : input), number());
    expect(s.safeParse(' ' as any).success).toBe(false); // trimmed to '', not a number — still rejected by NumberSchema
  });

  it('is useful for normalizing messy input shapes', () => {
    const s = preprocess((input: any) => (Array.isArray(input) ? input[0] : input), number());
    expect(s.safeParse([5] as any)).toEqual({ success: true, data: 5 });
  });
});
