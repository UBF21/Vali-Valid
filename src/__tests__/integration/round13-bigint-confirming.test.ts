import { describe, it, expect } from 'vitest';
import { bigint } from '../../schemas/bigint';
import { object } from '../../schemas/object';

describe('round 13 — bigint confirming pass (lowest branch coverage in the codebase, no suspected bug)', () => {
  it('async refine() on a bigint schema resolves correctly (the one untested branch: _hasAsync=true path)', async () => {
    const schema = bigint().refine(async (v) => {
      await new Promise((r) => setTimeout(r, 1));
      return v > BigInt(0);
    }, 'must be positive');
    expect(schema.safeParseAsync).toBeDefined();
    expect(() => schema.safeParse(BigInt(1))).toThrow(/use safeParseAsync/);
    await expect(schema.safeParseAsync(BigInt(-1))).resolves.toMatchObject({ success: false });
    await expect(schema.safeParseAsync(BigInt(1))).resolves.toEqual({ success: true, data: BigInt(1) });
  });

  it('async bigint field nested in object() propagates container-async correctly', async () => {
    const schema = object({
      id: bigint().refine(async (v) => {
        await new Promise((r) => setTimeout(r, 1));
        return v >= BigInt(0);
      }, 'must be non-negative'),
    });
    const bad = await schema.safeParseAsync({ id: BigInt(-5) });
    expect(bad.success).toBe(false);
    const good = await schema.safeParseAsync({ id: BigInt(5) });
    expect(good.success).toBe(true);
  });

  it('bigint rejects every non-bigint type, including a numeric string that LOOKS like a bigint', () => {
    for (const bad of [10, '10', '10n', null, undefined, {}, [], true, 10.5]) {
      expect(bigint().safeParse(bad).success).toBe(false);
    }
  });
});
