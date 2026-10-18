declare const __brand: unique symbol;
/** Type-only nominal tag used by `Schema.brand()`: intersects `T` with a unique, uninstantiable
 * marker property keyed on `B`, so two structurally-identical branded types (e.g.
 * `Brand<string, 'Email'>` vs `Brand<string, 'Username'>`) are NOT assignable to each other in
 * TypeScript, even though they're both just `string` at runtime. No runtime representation. */
export type Brand<T, B extends string> = T & { readonly [__brand]: B };
