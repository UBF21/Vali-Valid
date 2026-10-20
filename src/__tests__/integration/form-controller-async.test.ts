import { describe, it, expect } from 'vitest';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('FormController async validation', () => {
  const AsyncSchema = object({
    name: string().refine(async (v) => v.length > 2, 'too short'),
    confirmName: string().when('name', {
      is: (n: unknown) => typeof n === 'string' && n.length > 0,
      then: string(),
    }),
  });

  it('validateFieldAsync() awaits the async rule instead of throwing', async () => {
    const fc = new FormController(AsyncSchema);
    await expect(fc.validateFieldAsync('name', 'ab', { name: 'ab' })).resolves.toEqual([
      'too short',
    ]);
    await expect(fc.validateFieldAsync('name', 'abc', { name: 'abc' })).resolves.toBeNull();
  });

  it('validateAllAsync() awaits the async rule instead of throwing', async () => {
    const fc = new FormController(AsyncSchema);
    const bad = await fc.validateAllAsync({ name: 'ab', confirmName: 'x' });
    expect(bad.success).toBe(false);
    const ok = await fc.validateAllAsync({ name: 'abc', confirmName: 'x' });
    expect(ok.success).toBe(true);
  });

  it('20 concurrent validateFieldAsync() calls on the same instance never cross-contaminate', async () => {
    const inputs = Array.from({ length: 20 }, (_, i) => `v${i}`);
    const schemaWithDelay = object({
      value: string().refine(async (v) => {
        await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 20)));
        return v.startsWith('v');
      }, 'must start with v'),
    });
    const delayedFc = new FormController(schemaWithDelay);
    const results = await Promise.all(
      inputs.map((v) => delayedFc.validateFieldAsync('value', v, { value: v }))
    );
    expect(results).toEqual(inputs.map(() => null));
  });
});
