import { describe, it, expect } from 'vitest';
import { vv } from '../src/index';
import { z } from 'zod';
import * as val from 'valibot';

// ponytail: this is a benchmark harness, not app logic — the one check that matters is that
// the three schemas being timed actually express the same validation (same pass/fail verdict
// on the same inputs), otherwise the throughput comparison is meaningless.
describe('bench/parse.bench schemas agree on valid/invalid input', () => {
  const valiSchema = vv.object({
    name: vv.string().minLength(2),
    email: vv.string().email(),
    age: vv.number().int().positive(),
  });
  const zodSchema = z.object({
    name: z.string().min(2),
    email: z.string().email(),
    age: z.number().int().positive(),
  });
  const valibotSchema = val.object({
    name: val.pipe(val.string(), val.minLength(2)),
    email: val.pipe(val.string(), val.email()),
    age: val.pipe(val.number(), val.integer(), val.minValue(1)),
  });

  it('all three accept a valid sample', () => {
    const sample = { name: 'Ana', email: 'ana@example.com', age: 30 };
    expect(valiSchema.safeParse(sample).success).toBe(true);
    expect(zodSchema.safeParse(sample).success).toBe(true);
    expect(val.safeParse(valibotSchema, sample).success).toBe(true);
  });

  it('all three reject an invalid sample', () => {
    const bad = { name: 'A', email: 'not-an-email', age: -1 };
    expect(valiSchema.safeParse(bad).success).toBe(false);
    expect(zodSchema.safeParse(bad).success).toBe(false);
    expect(val.safeParse(valibotSchema, bad).success).toBe(false);
  });
});
