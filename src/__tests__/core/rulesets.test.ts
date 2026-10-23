import { describe, it, expect } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('RuleSets (ParseOptions.ruleSets)', () => {
  it('omitting ruleSets runs every check, tagged or not — unchanged default behavior', () => {
    const schema = string()
      .refine((v) => v.length >= 8, 'step1: too short', { ruleSet: 'step1' })
      .refine((v) => /\d/.test(v), 'step2: needs a digit', { ruleSet: 'step2' });
    expect(schema.safeParse('short').success).toBe(false);
    expect(schema.safeParse('longenough').success).toBe(false); // fails step2 (no digit)
    expect(schema.safeParse('longenough1').success).toBe(true);
  });

  it('ruleSets restricts to only the matching-tagged checks; a value invalid for an EXCLUDED ruleSet still passes', () => {
    const schema = string()
      .refine((v) => v.length >= 8, 'step1: too short', { ruleSet: 'step1' })
      .refine((v) => /\d/.test(v), 'step2: needs a digit', { ruleSet: 'step2' });
    // "short" fails step1's own rule, but step1 is excluded here -> only step2 runs, and "short" has no digit either
    expect(schema.safeParse('short', { ruleSets: ['step1'] }).success).toBe(false); // step1 runs, fails its own rule
    expect(schema.safeParse('short1', { ruleSets: ['step1'] }).success).toBe(false); // step1 still fails (too short), step2 excluded so its lack of relevance doesn't matter
    expect(schema.safeParse('x1', { ruleSets: ['step2'] }).success).toBe(true); // step1 excluded (would've failed on length), step2 passes (has a digit)
  });

  it('an untagged check ALWAYS runs regardless of ruleSets — only explicitly tagged checks can be excluded', () => {
    const schema = string()
      .refine((v) => v.length > 0, 'required')
      .refine((v) => /\d/.test(v), 'step2: needs a digit', { ruleSet: 'step2' });
    const result = schema.safeParse('', { ruleSets: ['step2'] });
    expect(result.success).toBe(false); // untagged "required" still ran and failed
  });

  it('a check tagged with multiple ruleSets (array) runs if ANY of them is requested', () => {
    const schema = string().refine((v) => v.length >= 8, 'too short', { ruleSet: ['step1', 'step3'] });
    expect(schema.safeParse('short', { ruleSets: ['step3'] }).success).toBe(false);
    expect(schema.safeParse('short', { ruleSets: ['step2'] }).success).toBe(true); // neither of its tags requested -> excluded
  });

  it('superRefine(fn, { ruleSet }) is also excludable, and its fn never even runs when excluded', () => {
    let calls = 0;
    const schema = string().superRefine(
      (v, ctx) => {
        calls++;
        if (v.length < 8) ctx.addIssue({ code: 'tooShort', message: 'too short' });
      },
      { ruleSet: 'step1' },
    );
    expect(schema.safeParse('short', { ruleSets: ['step2'] }).success).toBe(true);
    expect(calls).toBe(0); // excluded check's fn is never invoked, not just its failure ignored
    expect(schema.safeParse('short', { ruleSets: ['step1'] }).success).toBe(false);
    expect(calls).toBe(1);
  });

  it('works on a nested object field — only the requested ruleSet of the field runs', () => {
    const schema = object({
      password: string()
        .refine((v) => v.length >= 8, 'step1: too short', { ruleSet: 'step1' })
        .refine((v) => /[A-Z]/.test(v), 'step2: needs uppercase', { ruleSet: 'step2' }),
    });
    expect(schema.safeParse({ password: 'short' }, { ruleSets: ['step2'] }).success).toBe(false); // needs uppercase, has none
    expect(schema.safeParse({ password: 'shortnoupper' }, { ruleSets: ['step2'] }).success).toBe(false);
    expect(schema.safeParse({ password: 'SHORTBUTHASUPPER' }, { ruleSets: ['step2'] }).success).toBe(true); // step1 (length) excluded
  });

  it('async refine() with ruleSet is excluded cleanly through safeParseAsync() too, fn never awaited', async () => {
    let calls = 0;
    const schema = string().refine(
      async (v) => {
        calls++;
        return v !== 'taken';
      },
      'Username taken',
      { ruleSet: 'async-step' },
    );
    const result = await schema.safeParseAsync('taken', { ruleSets: ['other-step'] });
    expect(result.success).toBe(true);
    expect(calls).toBe(0);
  });
});
