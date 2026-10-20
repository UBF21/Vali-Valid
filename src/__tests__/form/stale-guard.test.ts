import { describe, it, expect } from 'vitest';
import { createStaleGuard } from '../../form/stale-guard';

function delayed<T>(value: T, ms: number): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), ms));
}

describe('createStaleGuard', () => {
  it('a slower earlier call resolves to undefined once a newer call has started', async () => {
    const guard = createStaleGuard<string>();
    const first = guard(delayed('first', 50)); // slow, started first
    const second = guard(delayed('second', 5)); // fast, started second
    const [r1, r2] = await Promise.all([first, second]);
    expect(r1).toBeUndefined(); // superseded — must be ignored by the caller
    expect(r2).toBe('second'); // latest call — its own result comes through
  });

  it('a single call with no race resolves normally', async () => {
    const guard = createStaleGuard<number>();
    const result = await guard(delayed(42, 1));
    expect(result).toBe(42);
  });

  it('three interleaved calls — only the last one started wins, regardless of resolve order', async () => {
    const guard = createStaleGuard<string>();
    const a = guard(delayed('a', 30));
    const b = guard(delayed('b', 20));
    const c = guard(delayed('c', 10));
    const [ra, rb, rc] = await Promise.all([a, b, c]);
    expect(ra).toBeUndefined();
    expect(rb).toBeUndefined();
    expect(rc).toBe('c');
  });

  it('a rejection still propagates — the guard only suppresses stale resolved values, never errors', async () => {
    const guard = createStaleGuard<string>();
    await expect(guard(Promise.reject(new Error('boom')))).rejects.toThrow('boom');
  });

  it('two independent guards never interfere with each other (per-field usage)', async () => {
    const guardA = createStaleGuard<string>();
    const guardB = createStaleGuard<string>();
    const a = guardA(delayed('a-slow', 20));
    const b = guardB(delayed('b-fast', 5));
    const [ra, rb] = await Promise.all([a, b]);
    expect(ra).toBe('a-slow'); // no second call on guardA, so it's not stale
    expect(rb).toBe('b-fast');
  });
});
