import { describe, it, expect } from 'vitest';
import { valid, INVALID, ABORT, type ParseResult } from '../../core/types';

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
