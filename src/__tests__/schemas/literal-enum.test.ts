import { describe, it, expect } from 'vitest';
import { literal } from '../../schemas/literal';
import { enumSchema } from '../../schemas/enum';
import { nativeEnum } from '../../schemas/native-enum';

enum Role { Admin = 'ADMIN', User = 'USER' }

describe('literal/enum/nativeEnum', () => {
  it('literal() accepts only the exact value', () => {
    const s = literal('admin');
    expect(s.safeParse('admin')).toEqual({ success: true, data: 'admin' });
    expect(s.safeParse('user').success).toBe(false);
  });

  it('enumSchema() accepts only listed string values', () => {
    const s = enumSchema(['a', 'b'] as const);
    expect(s.safeParse('a')).toEqual({ success: true, data: 'a' });
    expect(s.safeParse('c').success).toBe(false);
  });

  it('nativeEnum() accepts only TS enum values', () => {
    const s = nativeEnum(Role);
    expect(s.safeParse(Role.Admin)).toEqual({ success: true, data: Role.Admin });
    expect(s.safeParse('NOPE').success).toBe(false);
  });
});
