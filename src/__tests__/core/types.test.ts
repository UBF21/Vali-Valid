import { describe, it, expect } from 'vitest';
import { valid, INVALID, ABORT, isAsyncFunction } from '../../core/types';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

describe('Core Types', () => {
  it('valid() creates a valid ParseResult', () => {
    const result = valid(42);
    expect(result).toEqual({ status: 'valid', value: 42 });
  });

  it('INVALID is a ParseResult<never> with invalid status', () => {
    expect(INVALID).toEqual({ status: 'invalid' });
  });

  it('ABORT is a symbol', () => {
    expect(typeof ABORT).toBe('symbol');
    expect(ABORT.toString()).toBe('Symbol(vali-valid.ABORT)');
  });
});

describe('isAsyncFunction', () => {
  it('detects a native async function via the AsyncFunction tag', () => {
    expect(isAsyncFunction(async () => true)).toBe(true);
  });

  it('returns false for a plain sync function', () => {
    expect(isAsyncFunction(() => true)).toBe(false);
  });

  it('returns false for non-function input without throwing', () => {
    expect(isAsyncFunction(undefined)).toBe(false);
    expect(isAsyncFunction('not a function')).toBe(false);
    expect(isAsyncFunction(42)).toBe(false);
    expect(isAsyncFunction(null)).toBe(false);
  });

  // Regression for a real bug found validating `vali-valid-angular` against a live Angular app:
  // Angular's esbuild-based builder downlevels `async`/`await` for its compile target, rewriting
  // a native async function into a plain function wrapping a generator-driven scheduler helper —
  // the `AsyncFunction` constructor tag is gone by the time this code ever sees the function, even
  // though it still returns a real Promise at runtime. Each case below is the exact helper-call
  // signature esbuild/TypeScript/Babel leave behind for that lowering — captured from ACTUAL
  // esbuild output (`esbuild --target=es2015`) for the esbuild case, not invented by hand.
  it('detects esbuild\'s downleveled __async helper signature', () => {
    // eslint-disable-next-line no-eval
    const fn = (0, eval)('(v) => __async(null, null, function* () { yield v; return true; })');
    expect(isAsyncFunction(fn)).toBe(true);
  });

  it('detects TypeScript\'s downleveled __awaiter helper signature', () => {
    // eslint-disable-next-line no-eval
    const fn = (0, eval)(
      '(v) => __awaiter(this, void 0, void 0, function* () { return yield v; })',
    );
    expect(isAsyncFunction(fn)).toBe(true);
  });

  it('detects Babel\'s downleveled _asyncToGenerator helper signature', () => {
    // eslint-disable-next-line no-eval
    const fn = (0, eval)('(function (v) { return _asyncToGenerator(function* () { return v; })(); })');
    expect(isAsyncFunction(fn)).toBe(true);
  });

  it('a .refine() callback disguised as sync by downleveling still flags the schema as async', () => {
    // Simulates exactly what esbuild's output looks like at runtime for an originally-async
    // `.refine()` callback: constructor.name is plain "Function", not "AsyncFunction".
    // eslint-disable-next-line no-eval
    const disguisedAsyncCheck = (0, eval)(
      "(v) => __async(null, null, function* () { yield new Promise((r) => setTimeout(r, 0)); return v !== 'admin'; })",
    );
    const schema = object({ username: string().min(1).refine(disguisedAsyncCheck, 'taken') });
    expect(schema.shape.username._hasAsync).toBe(true);
    expect(schema._hasAsync).toBe(true);
  });
});
