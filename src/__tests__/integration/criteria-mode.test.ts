import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('criteriaMode — F8 differentiator', () => {
  const FormSchema = object({
    name: string().minLength(1),
    email: string().email(),
    country: string(),
    state: string().when('country', { is: 'US', then: string().minLength(1) }),
  });

  it('"all" (default) collects name + email + conditional state errors in ONE pass', () => {
    const result = FormSchema.safeParse({ name: '', email: 'no-email', country: 'US', state: '' });
    expect(result.success).toBe(false);
    if (!result.success) {
      const codes = result.error.issues.map((i) => `${i.path.join('.')}:${i.code}`);
      expect(codes).toContain('name:minLength');
      expect(codes).toContain('email:email');
      expect(codes).toContain('state:minLength');
      expect(result.error.issues.length).toBe(3); // all three, not just the first
    }
  });

  it('"firstError" stops at the first failing field', () => {
    const result = FormSchema.safeParse(
      { name: '', email: 'no-email', country: 'US', state: '' },
      { criteriaMode: 'firstError' }
    );
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.length).toBeLessThan(3);
  });
});
