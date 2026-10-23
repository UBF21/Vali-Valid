import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { union } from '../../schemas/union';

describe('Severity levels', () => {
  it("refine(fn, msg, { severity: 'warning' }) reports the issue but does not fail safeParse()", () => {
    const schema = string().refine((v) => /[A-Z]/.test(v), 'Password is weak (no uppercase letter)', { severity: 'warning' });
    const result = schema.safeParse('lowercaseonly');
    expect(result.success).toBe(true);
    if (result.success) expect(result.warnings).toEqual([expect.objectContaining({ message: 'Password is weak (no uppercase letter)', severity: 'warning' })]);
  });

  it('a default-severity (omitted) refine() failure still blocks, unchanged from before this feature', () => {
    const schema = string().minLength(8);
    const result = schema.safeParse('short');
    expect(result.success).toBe(false);
  });

  it('warning + error on the same field: still fails overall, and the error ValiValidError exposes .warnings too', () => {
    const schema = string()
      .refine((v) => v.length >= 8, 'Too short', { severity: 'error' })
      .refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' });
    const result = schema.safeParse('short');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toHaveLength(2);
      expect(result.error.warnings).toEqual([expect.objectContaining({ message: 'Weak (no uppercase)' })]);
    }
  });

  it('superRefine() can push a non-blocking warning via ctx.addIssue({ severity: "warning" })', () => {
    const schema = object({
      age: number().superRefine((v, ctx) => {
        if (v < 18) ctx.addIssue({ code: 'minorAge', message: 'Under 18 — guardian consent may be required', severity: 'warning' });
      }),
    });
    const result = schema.safeParse({ age: 16 });
    expect(result.success).toBe(true);
    if (result.success) expect(result.warnings).toEqual([expect.objectContaining({ message: 'Under 18 — guardian consent may be required' })]);
  });

  it('superRefine() mixing a blocking error with a non-blocking warning in one call still fails overall', () => {
    const schema = number().superRefine((v, ctx) => {
      if (v < 0) ctx.addIssue({ code: 'negative', message: 'Must be non-negative' }); // default severity: error
      if (v > 1000) ctx.addIssue({ code: 'suspiciouslyLarge', message: 'Unusually large value', severity: 'warning' });
    });
    expect(schema.safeParse(-5).success).toBe(false);
    const warnResult = schema.safeParse(5000);
    expect(warnResult.success).toBe(true);
    if (warnResult.success) expect(warnResult.warnings).toHaveLength(1);
  });

  it('async refine() warning works through safeParseAsync()', async () => {
    const schema = string().refine(async (v) => v !== 'taken', 'Username looks similar to a taken one', { severity: 'warning' });
    const result = await schema.safeParseAsync('taken');
    expect(result.success).toBe(true);
    if (result.success) expect(result.warnings).toHaveLength(1);
  });

  it('a nested object field with only a warning-level failure still parses the whole object successfully', () => {
    const schema = object({
      email: string().email(),
      bio: string().refine((v) => v.length <= 160, 'Bio is long, may get truncated', { severity: 'info' }),
    });
    const result = schema.safeParse({ email: 'a@b.com', bio: 'x'.repeat(200) });
    expect(result.success).toBe(true);
    if (result.success) expect(result.warnings).toEqual([expect.objectContaining({ severity: 'info' })]);
  });

  it('criteriaMode "firstError" skips past a non-blocking warning and still reports the first real error', () => {
    const schema = string()
      .refine(() => false, 'Cosmetic warning', { severity: 'warning' })
      .refine(() => false, 'Real blocking error');
    const result = schema.safeParse('x', { criteriaMode: 'firstError' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((i) => i.message)).toEqual(['Cosmetic warning', 'Real blocking error']);
    }
  });

  it('parse() (throwing API) is unaffected by warnings — still returns the value, never throws for warning-only issues', () => {
    const schema = string().refine(() => false, 'Just a heads up', { severity: 'warning' });
    expect(schema.parse('anything')).toBe('anything');
  });

  it('a union member that only produces a warning still matches that member', () => {
    const schema = union([
      number(),
      string().refine((v) => v.length <= 5, 'String is on the longer side', { severity: 'warning' }),
    ]);
    const result = schema.safeParse('a longer string than five chars');
    expect(result.success).toBe(true);
  });

  it(".catch() doesn't substitute the fallback when the only failure is a warning", () => {
    const schema = string().refine(() => false, 'Just a warning', { severity: 'warning' }).catch('FALLBACK');
    const result = schema.safeParse('kept-as-is');
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe('kept-as-is');
  });

  it('ValiValidError.warnings is empty when every issue is blocking', () => {
    const result = string().minLength(8).safeParse('short');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.warnings).toEqual([]);
  });

  it('ValiValidError.flatten() excludes warnings, .flattenWarnings() returns them grouped by field (v4.7.2)', () => {
    const schema = object({
      password: string().refine((v) => v.length >= 8, 'Too short').refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }),
    });
    const result = schema.safeParse({ password: 'short' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.flatten()).toEqual({ password: ['Too short'] });
      expect(result.error.flattenWarnings()).toEqual({ password: ['Weak (no uppercase)'] });
    }
  });

  it('a success result with no warnings at all omits the warnings field entirely (not an empty array)', () => {
    const result = string().minLength(2).safeParse('ok');
    expect(result.success).toBe(true);
    if (result.success) expect(result.warnings).toBeUndefined();
  });
});
