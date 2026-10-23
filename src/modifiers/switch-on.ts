import type { Schema as SchemaBase, AnySchema } from '../core/schema';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

/** One `.case(value, then)` entry — `is` is compared against the discriminator field's value
 * with `===` (first match wins, same semantics as a real `switch` statement — no fallthrough,
 * no predicate functions; `.when()` already covers the predicate-based use case). */
interface SwitchCase<Base extends AnySchema> {
  is: unknown;
  then: Base;
}

/** `SwitchOnSchema._parse()`'s body — extracted to a top-level function so the class method
 * itself stays a single flat delegation (same reasoning as `schema.ts`'s `runSuperRefine()`:
 * avoids nesting the Promise-vs-sync branch inside a method inside a class expression). Picks
 * the first `.case()` whose `is` matches `parent[field]` (`===`), falling back to `defaultSchema`
 * then `base`, delegates `_parse` to whichever schema that is, then runs this switch node's own
 * `.refine()`/`.superRefine()` checks via `runOwnChecks()` — same convention `.when()` uses. */
function parseSwitchOn<Base extends AnySchema>(
  self: InstanceType<ReturnType<typeof createSwitchOnSchema>> & { base: Base; field: string; cases: Array<SwitchCase<Base>>; defaultSchema?: Base },
  input: unknown,
  ctx: ParseContext,
): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
  const parent = (ctx.parent ?? {}) as Record<string, unknown>;
  const discriminant = parent[self.field];
  const matched = self.cases.find((c) => c.is === discriminant);
  const target = matched ? matched.then : (self.defaultSchema ?? self.base);
  const result = target._parse(input, ctx) as ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>>;
  const applyOwn = (r: ParseResult<Base['_output']>) => (r.status === 'invalid' ? r : self.runOwnChecks(r.value, ctx));
  return result instanceof Promise ? result.then(applyOwn) : applyOwn(result);
}

/** Factory producing the `SwitchOnSchema` class (same factory-function convention as
 * `createWhenSchema` — keeps this schema buildable without a circular import on `Schema`
 * itself). Reads the discriminator field off `ctx.parent`, exactly like `.when()`, so
 * `.switchOn()` only makes sense on a field inside an `object()` shape. Unlike `.when()` (a
 * single binary branch declared up front), this is a fluent, N-case builder: `.case()`/
 * `.default()` mutate the instance and return `this`, so the schema itself doubles as its own
 * builder — no separate "build" step, same ergonomics as chaining any other modifier. */
export function createSwitchOnSchema(SchemaClass: typeof SchemaBase) {
  return class SwitchOnSchema<Base extends AnySchema> extends (SchemaClass as any) {
    // Public (not private) — rollup-plugin-dts inlines this class as an anonymous class
    // expression when bundling multiple entries, and TS4094 forbids private/protected members
    // on class expressions; same root cause as `_checks`/`_metaInfo` in `core/schema.ts`.
    cases: Array<SwitchCase<Base>> = [];
    defaultSchema?: Base;

    constructor(public base: Base, public readonly field: string) {
      super();
      (this as any)._isWhenFlag = true; // same "needs ctx.parent, can't validate in isolation" contract .when() already declares
      (this as any)._hasAsyncFlag = base._hasAsync;
    }

    /** Adds one branch: when the discriminator field (read via `ctx.parent`) `=== value`, `then`
     * replaces this schema for that parse. First matching `.case()` wins. */
    case(value: unknown, then: Base): this {
      this.cases.push({ is: value, then });
      (this as any)._hasAsyncFlag = (this as any)._hasAsyncFlag || then._hasAsync;
      return this;
    }

    /** Schema used when no `.case()` matches. Defaults to `base` (the schema `.switchOn()` was
     * called on) if `.default()` is never called — same "fall back to the original schema"
     * convention `.when()`'s `otherwise` uses. */
    default(schema: Base): this {
      this.defaultSchema = schema;
      (this as any)._hasAsyncFlag = (this as any)._hasAsyncFlag || schema._hasAsync;
      return this;
    }

    // Overrides the base `Schema._dependsOn` getter — adds the watched discriminator `field` on
    // top of whatever `super._dependsOn` already contributes from a `.superRefine({ watches })`
    // chained directly onto this `.switchOn()`.
    get _dependsOn(): string[] {
      return [this.field, ...super._dependsOn];
    }

    _parse(input: unknown, ctx: ParseContext): ParseResult<Base['_output']> | Promise<ParseResult<Base['_output']>> {
      return parseSwitchOn(this, input, ctx);
    }
  };
}

/** External type of what `.switchOn()` instances look like — decoupled from the factory class's
 * own generics (same convention as `WhenSchema<Base>` in `./when`). Exposes `.case()`/
 * `.default()` as chainable, both returning the same external type. */
export type SwitchOnSchema<Base extends AnySchema> = SchemaBase<Base['_output'], Base['_input']> & {
  case(value: unknown, then: Base): SwitchOnSchema<Base>;
  default(schema: Base): SwitchOnSchema<Base>;
};
