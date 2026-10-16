import { describe, it, expect } from 'vitest';
import { createRootContext, withPathSegment, type ParseContext } from '../../core/context';

describe('ParseContext', () => {
  it('createRootContext initializes with default values', () => {
    const ctx = createRootContext({ foo: 'bar' });
    expect(ctx.path).toEqual([]);
    expect(ctx.root).toEqual({ foo: 'bar' });
    expect(ctx.parent).toBeUndefined();
    expect(ctx.issues).toEqual([]);
    expect(ctx.criteriaMode).toBe('all');
    expect(ctx.locale).toBeUndefined();
    expect(ctx.async).toBe(false);
  });

  it('createRootContext respects ParseOptions', () => {
    const ctx = createRootContext({ data: 'test' }, { criteriaMode: 'firstError', locale: 'es' });
    expect(ctx.criteriaMode).toBe('firstError');
    expect(ctx.locale).toBe('es');
  });

  it('createRootContext respects isAsync parameter', () => {
    const ctx = createRootContext({}, undefined, true);
    expect(ctx.async).toBe(true);
  });

  it('withPathSegment pushes and pops segments', () => {
    const ctx = createRootContext({});
    const result = withPathSegment(ctx, 'field', () => {
      expect(ctx.path).toEqual(['field']);
      return 'value';
    });
    expect(result).toBe('value');
    expect(ctx.path).toEqual([]);
  });

  it('withPathSegment pops even on throw', () => {
    const ctx = createRootContext({});
    expect(() => {
      withPathSegment(ctx, 'field', () => {
        expect(ctx.path).toEqual(['field']);
        throw new Error('test error');
      });
    }).toThrow('test error');
    expect(ctx.path).toEqual([]);
  });

  it('addIssue collects issues with code and message', () => {
    const ctx = createRootContext({});
    ctx.addIssue({ code: 'required', message: 'This is required' });
    expect(ctx.issues).toHaveLength(1);
    expect(ctx.issues[0]).toMatchObject({
      code: 'required',
      message: 'This is required',
      path: [],
    });
  });

  it('addIssue uses provided path or current context path', () => {
    const ctx = createRootContext({});
    withPathSegment(ctx, 'address', () => {
      withPathSegment(ctx, 'zip', () => {
        ctx.addIssue({ code: 'required' });
      });
    });
    expect(ctx.issues[0].path).toEqual(['address', 'zip']);
  });
});
