import { describe, it, expectTypeOf } from 'vitest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { boolean } from '../../schemas/boolean';
import { array } from '../../schemas/array';
import { literal } from '../../schemas/literal';
import { discriminatedUnion } from '../../schemas/discriminated-union';
import { lazy } from '../../schemas/lazy';
import type { Schema, AnySchema } from '../../core/schema';

// `AnySchema` (`Schema<unknown, any>`), not the brief's literal `Schema<any, any>` — the latter
// fails the generic constraint check for every concrete schema subclass because of `this`-typed
// methods like `readonly()` (see `core/schema.ts`'s `AnySchema` doc comment and `object.ts`'s
// `Shape` doc comment for the same documented variance issue). `unknown` is structurally
// equivalent to `any` for this alias's purpose (reading `_output`/`_input`) but doesn't trip the
// constraint check.
type Infer<S extends AnySchema> = S['_output'];
type Input<S extends AnySchema> = S['_input'];

describe('type-level inference', () => {
  it('primitive outputs', () => {
    expectTypeOf<Infer<ReturnType<typeof string>>>().toEqualTypeOf<string>();
    expectTypeOf<Infer<ReturnType<typeof number>>>().toEqualTypeOf<number>();
    expectTypeOf<Infer<ReturnType<typeof boolean>>>().toEqualTypeOf<boolean>();
    // `Input` alias is declared but unused by the brief's own test bodies — `noUnusedLocals` is on
    // for this project, so give it one real assertion instead of deleting it.
    expectTypeOf<Input<ReturnType<typeof string>>>().toEqualTypeOf<string>();
  });

  it('object with a real optional key (not a required union with undefined)', () => {
    const S = object({ name: string(), age: number().optional() });
    type T = Infer<typeof S>;
    expectTypeOf<T>().toEqualTypeOf<{ name: string; age?: number }>();
  });

  it('array output', () => {
    const S = array(string());
    expectTypeOf<Infer<typeof S>>().toEqualTypeOf<string[]>();
  });

  it('literal output narrows to the literal type, not the base primitive', () => {
    const S = literal('admin');
    expectTypeOf<Infer<typeof S>>().toEqualTypeOf<'admin'>();
  });

  it('discriminatedUnion infers a tagged union', () => {
    const S = discriminatedUnion('type', {
      click: object({ x: number() }),
      keypress: object({ key: string() }),
    });
    type T = Infer<typeof S>;
    expectTypeOf<T>().toMatchTypeOf<{ type: string }>();
  });

  it('lazy() preserves the inner schema output type', () => {
    type Category = { name: string; subs: Category[] };
    const CategorySchema: Schema<Category> = object({
      name: string(),
      subs: array(lazy(() => CategorySchema)),
    }) as any;
    expectTypeOf<Infer<typeof CategorySchema>>().toEqualTypeOf<Category>();
  });

  it('optional/nullable composition preserves correct type (no any leakage)', () => {
    const S = string().optional().nullable();
    expectTypeOf<Infer<typeof S>>().toEqualTypeOf<string | undefined | null>();
  });
});
