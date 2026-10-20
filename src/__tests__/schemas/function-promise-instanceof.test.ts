import { describe, it, expect } from 'vitest';
import { functionSchema } from '../../schemas/function';
import { promise } from '../../schemas/promise';
import { instanceOf } from '../../schemas/instance-of';
import { string } from '../../schemas/string';

describe('FunctionSchema', () => {
  it('accepts only functions (no arg/return-type wrapping — out of scope, see class doc)', () => {
    const fn = () => 1;
    expect(functionSchema().safeParse(fn)).toEqual({ success: true, data: fn });
    expect(functionSchema().safeParse('not a function').success).toBe(false);
    expect(functionSchema().safeParse(undefined).success).toBe(false);
  });

  it('refine() can still fail a valid-typed function', () => {
    expect(functionSchema().refine((f) => f.length === 0, 'must take no args').safeParse((_x: number) => _x).success).toBe(false);
  });

  it('async refine() runs on the async code path', async () => {
    const result = await functionSchema()
      .refine(async (f) => f.length === 0, 'must take no args')
      .safeParseAsync((_x: number) => _x);
    expect(result.success).toBe(false);
  });
});

class Animal {}
class Dog extends Animal {}

describe('InstanceOfSchema', () => {
  it('accepts instances of the given class, including subclasses', () => {
    expect(instanceOf(Animal).safeParse(new Animal()).success).toBe(true);
    expect(instanceOf(Animal).safeParse(new Dog()).success).toBe(true);
    expect(instanceOf(Dog).safeParse(new Animal()).success).toBe(false);
    expect(instanceOf(Animal).safeParse({}).success).toBe(false);
  });

  it('refine() can still fail a valid-typed instance', () => {
    expect(instanceOf(Animal).refine(() => false, 'always fails').safeParse(new Animal()).success).toBe(false);
  });

  it('async refine() runs on the async code path', async () => {
    const result = await instanceOf(Animal)
      .refine(async () => false, 'always fails')
      .safeParseAsync(new Animal());
    expect(result.success).toBe(false);
  });
});

describe('PromiseSchema', () => {
  it('accepts only Promise instances (structural check — resolved value is not validated, see class doc)', () => {
    const p = Promise.resolve('x');
    expect(promise(string()).safeParse(p)).toEqual({ success: true, data: p });
    expect(promise(string()).safeParse('x').success).toBe(false);
    expect(promise(string()).safeParse(undefined).success).toBe(false);
  });

  it('refine() can still fail a valid-typed promise', () => {
    expect(promise(string()).refine(() => false, 'always fails').safeParse(Promise.resolve('x')).success).toBe(false);
  });

  it('async refine() runs on the async code path', async () => {
    const result = await promise(string())
      .refine(async () => false, 'always fails')
      .safeParseAsync(Promise.resolve('x'));
    expect(result.success).toBe(false);
  });
});
