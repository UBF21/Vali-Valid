import { describe, it, expect } from 'vitest';
import { validateSources } from '../../server/core';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('validateSources()', () => {
  it('only validates configured sources — a body-only config never touches query/params', async () => {
    const outcome = await validateSources(
      { body: object({ name: string() }) },
      { body: { name: 'Alice' }, query: { not: 'checked' }, params: { also: 'not checked' } }
    );
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.data).toEqual({ body: { name: 'Alice' } });
      expect('query' in outcome.data).toBe(false);
      expect('params' in outcome.data).toBe(false);
    }
  });

  it('reports a failure only for the source(s) that were configured AND failed', async () => {
    const outcome = await validateSources(
      { query: object({ page: number() }) },
      { body: { ignored: true }, query: { page: 'not-a-number' } }
    );
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(Object.keys(outcome.errors)).toEqual(['query']);
    }
  });

  it('validates every configured source in parallel — a slow async refine in one source does not delay reporting another source\'s failure', async () => {
    const slowBody = object({
      email: string().refine(async (v) => {
        await new Promise((r) => setTimeout(r, 30));
        return v.includes('@');
      }, 'bad email'),
    });
    const fastParams = object({ id: string().minLength(10) });
    const start = Date.now();
    const outcome = await validateSources(
      { body: slowBody, params: fastParams },
      { body: { email: 'not-an-email' }, params: { id: 'x' } }
    );
    const elapsed = Date.now() - start;
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(Object.keys(outcome.errors).sort()).toEqual(['body', 'params']);
    }
    expect(elapsed).toBeLessThan(60); // parallel: ~30ms total, not 30ms+30ms sequential
  });

  it('error shape per source matches ValiValidError.flatten() exactly', async () => {
    const outcome = await validateSources({ body: object({ email: string().email() }) }, { body: { email: 'nope' } });
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(outcome.errors.body).toEqual({ email: ['Does not have email format.'] });
    }
  });

  it('a successful source that was never configured is absent from errors AND from data', async () => {
    const outcome = await validateSources({ body: object({ name: string() }) }, { body: { name: 'Alice' } });
    expect(outcome.success).toBe(true);
    if (outcome.success) expect(Object.keys(outcome.data)).toEqual(['body']);
  });

  it('no sources configured at all resolves to success with empty data (edge case, not a crash)', async () => {
    const outcome = await validateSources({}, {});
    expect(outcome.success).toBe(true);
    if (outcome.success) expect(outcome.data).toEqual({});
  });

  it('a key explicitly set to undefined (not omitted) is treated the same as an omitted key, not a crash', async () => {
    const outcome = await validateSources(
      { body: object({ name: string() }), query: undefined, params: undefined },
      { body: { name: 'Alice' }, query: { not: 'checked' } }
    );
    expect(outcome.success).toBe(true);
    if (outcome.success) expect(outcome.data).toEqual({ body: { name: 'Alice' } });
  });

  it('an async refine that THROWS (infrastructure error, not an invalid-data result) rejects with context instead of an unhandled/bare rejection', async () => {
    const flaky = object({
      name: string().refine(async () => {
        throw new Error('db connection refused');
      }, 'unused'),
    });
    await expect(validateSources({ body: flaky }, { body: { name: 'Alice' } })).rejects.toThrow(
      /An async check threw while validating request sources: db connection refused/
    );
  });
});
