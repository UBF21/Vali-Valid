export { Schema } from './core/schema';
export type { ParseResult, SafeParseResult, ParseOptions, Issue, Severity } from './core/types';
export { ValiValidError } from './core/error';
export { setDefaultTimezone, getDefaultTimezone } from './core/timezone';

export { string, StringSchema } from './schemas/string';
export { number, NumberSchema } from './schemas/number';
export { boolean, BooleanSchema } from './schemas/boolean';
export { date, DateSchema } from './schemas/date';
export { bigint, BigIntSchema } from './schemas/bigint';
export { literal, LiteralSchema } from './schemas/literal';
export { enumSchema, EnumSchema } from './schemas/enum';
export { nativeEnum, NativeEnumSchema } from './schemas/native-enum';
export { object, ObjectSchema } from './schemas/object';
export { array, ArraySchema } from './schemas/array';
export { tuple, TupleSchema } from './schemas/tuple';
export { record, RecordSchema } from './schemas/record';
export { setSchema, SetSchema } from './schemas/set';
export { mapSchema, MapSchema } from './schemas/map';
export { union, UnionSchema } from './schemas/union';
export { discriminatedUnion, DiscriminatedUnionSchema } from './schemas/discriminated-union';
export { intersection, IntersectionSchema } from './schemas/intersection';
export { lazy, LazySchema } from './schemas/lazy';
export { file, FileSchema } from './schemas/file';
export type { FileLike } from './schemas/file';
export { image, ImageSchema } from './schemas/image';
export { symbol, SymbolSchema } from './schemas/symbol';
export { voidSchema, VoidSchema } from './schemas/void';
export { never, NeverSchema } from './schemas/never';
export { functionSchema, FunctionSchema } from './schemas/function';
export { instanceOf, InstanceOfSchema } from './schemas/instance-of';
export { promise, PromiseSchema } from './schemas/promise';
export { codec, CodecSchema } from './schemas/codec';
export { preprocess, PreprocessSchema } from './modifiers/preprocess';
export { toJSONSchema, toOpenAPI } from './jsonschema/index';
export { coerce } from './coerce/index';
export { registerValidator, registerValidatorAsync } from './registry/index';
export { setLocale, getLocale, addLocale, extendLocale, detectLocale, setDisplayNameResolver, getDisplayNameResolver } from './i18n/index';
export type { Locale } from './i18n/index';

import * as stringMod from './schemas/string';
import * as numberMod from './schemas/number';
import * as booleanMod from './schemas/boolean';
import * as dateMod from './schemas/date';
import * as bigintMod from './schemas/bigint';
import * as literalMod from './schemas/literal';
import * as enumMod from './schemas/enum';
import * as nativeEnumMod from './schemas/native-enum';
import * as objectMod from './schemas/object';
import * as arrayMod from './schemas/array';
import * as tupleMod from './schemas/tuple';
import * as recordMod from './schemas/record';
import * as setMod from './schemas/set';
import * as mapMod from './schemas/map';
import * as unionMod from './schemas/union';
import * as discUnionMod from './schemas/discriminated-union';
import * as intersectionMod from './schemas/intersection';
import * as lazyMod from './schemas/lazy';
import * as fileMod from './schemas/file';
import * as imageMod from './schemas/image';
import * as symbolMod from './schemas/symbol';
import * as voidMod from './schemas/void';
import * as neverMod from './schemas/never';
import * as functionMod from './schemas/function';
import * as instanceOfMod from './schemas/instance-of';
import * as promiseMod from './schemas/promise';
import * as codecMod from './schemas/codec';
import * as preprocessMod from './modifiers/preprocess';
import * as jsonschemaMod from './jsonschema/index';
import { coerce as coerceObj } from './coerce/index';
import * as i18nMod from './i18n/index';
import * as timezoneMod from './core/timezone';
import type { Schema } from './core/schema';

/**
 * The primary entry point: a namespace object exposing every schema factory, plus the i18n/
 * timezone/coercion/JSON-Schema helpers — the idiomatic way to use this library.
 *
 * @example
 * ```ts
 * import { vv } from 'vali-valid';
 *
 * const User = vv.object({ name: vv.string(), age: vv.number().int().positive() });
 * const result = User.safeParse({ name: 'Alice', age: 30 });
 * ```
 *
 * Also available as individually-named exports from this same module (`import { string, object }
 * from 'vali-valid'`) for consumers who prefer tree-shaken named imports over the namespace —
 * both forms call the exact same underlying functions. Type-level helpers (`vv.infer<T>`,
 * `vv.output<T>`, `vv.input<T>`) live on the `vv` namespace declared further below, merged with
 * this value via TypeScript's namespace/value merging.
 */
export const vv = {
  string: stringMod.string,
  number: numberMod.number,
  boolean: booleanMod.boolean,
  date: dateMod.date,
  bigint: bigintMod.bigint,
  literal: literalMod.literal,
  enum: enumMod.enumSchema,
  nativeEnum: nativeEnumMod.nativeEnum,
  object: objectMod.object,
  array: arrayMod.array,
  tuple: tupleMod.tuple,
  record: recordMod.record,
  set: setMod.setSchema,
  map: mapMod.mapSchema,
  union: unionMod.union,
  discriminatedUnion: discUnionMod.discriminatedUnion,
  intersection: intersectionMod.intersection,
  lazy: lazyMod.lazy,
  file: fileMod.file,
  image: imageMod.image,
  symbol: symbolMod.symbol,
  void: voidMod.voidSchema,
  never: neverMod.never,
  function: functionMod.functionSchema,
  instanceof: instanceOfMod.instanceOf,
  promise: promiseMod.promise,
  codec: codecMod.codec,
  preprocess: preprocessMod.preprocess,
  toJSONSchema: jsonschemaMod.toJSONSchema,
  toOpenAPI: jsonschemaMod.toOpenAPI,
  coerce: coerceObj,
  setLocale: i18nMod.setLocale,
  getLocale: i18nMod.getLocale,
  addLocale: i18nMod.addLocale,
  extendLocale: i18nMod.extendLocale,
  detectLocale: i18nMod.detectLocale,
  setDisplayNameResolver: i18nMod.setDisplayNameResolver,
  getDisplayNameResolver: i18nMod.getDisplayNameResolver,
  setDefaultTimezone: timezoneMod.setDefaultTimezone,
  getDefaultTimezone: timezoneMod.getDefaultTimezone,
};

// eslint-disable-next-line @typescript-eslint/no-namespace
export namespace vv {
  export type infer<S extends Schema<any, any>> = S['_output'];
  export type output<S extends Schema<any, any>> = S['_output'];
  export type input<S extends Schema<any, any>> = S['_input'];
}
