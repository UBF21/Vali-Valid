import { Schema } from '../core/schema';
import { ValiValidError } from '../core/error';
import { createRootContext } from '../core/context';
import { INVALID, hasBlockingIssues, isAsyncFunction } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult, SafeParseResult, ParseOptions } from '../core/types';

/** Decode: raw `I` -> intermediate value (re-validated against `outputSchema`, becoming `O`).
 * Encode: the reverse, `O` -> intermediate value (re-validated against `inputSchema`, becoming `I`).
 * May return a `Promise` even if both schemas are sync — see `TransformFn` for the same allowance. */
export type CodecDecodeFn<I, O> = (value: I, ctx: ParseContext) => O | Promise<O>;
export type CodecEncodeFn<I, O> = (value: O, ctx: ParseContext) => I | Promise<I>;

/**
 * Bidirectional alternative to `.transform()`/`.pipe()`: `codec(inputSchema, outputSchema, { decode, encode })`
 * validates+converts `I -> O` via `.parse()`/`.safeParse()`/`.parseAsync()`/`.safeParseAsync()` (the
 * normal Schema interface, inherited), AND the reverse `O -> I` via the `.encode()`/`.safeEncode()`/
 * `.encodeAsync()`/`.safeEncodeAsync()` methods added here. Typical use: `codec(string(), date(), {
 * decode: (iso) => new Date(iso), encode: (d) => d.toISOString() })` for an ISO-string<->Date field
 * that needs to serialize back out the same way it came in.
 *
 * `.refine()`/`.check()` chained onto the codec apply to the DECODE direction's output (type `O`)
 * only — `encode()` validates against `outputSchema`/`inputSchema` directly, not those checks,
 * since they're typed for `O`, not the encode direction's result (`I`).
 */
export class CodecSchema<I, O> extends Schema<O, I> {
  constructor(
    public inputSchema: Schema<I, any>,
    public outputSchema: Schema<O, any>,
    private config: { decode: CodecDecodeFn<I, O>; encode: CodecEncodeFn<I, O> },
  ) {
    super();
    // Post-review fix — same gap as catch.ts/default.ts's factory: `decode`/`encode` are fixed
    // functions decided at construction, not conditionally-async per call (unlike transform.ts's
    // documented exception), but `isAsyncFunction` was never applied to them. Without this, an
    // async `decode`/`encode` makes `_hasAsync` lie (report sync-safe), and `.parse()`/`.encode()`
    // throw the generic "Async result from a sync parse/encode" error instead of the schema
    // refusing upfront.
    this._hasAsyncFlag =
      inputSchema._hasAsync || outputSchema._hasAsync || isAsyncFunction(config.decode) || isAsyncFunction(config.encode);
  }

  // Declared return type stays sync-only (`ParseResult<O>`) while the async branch casts its
  // Promise through `unknown` — same convention as every other schema with an async path (see
  // bigint.ts's `_parse()`).
  _parse(input: unknown, ctx: ParseContext): ParseResult<O> {
    const inputResult = this.inputSchema._parse(input, ctx);
    if (inputResult instanceof Promise) {
      return inputResult.then((r) => this._finishDecode(r, ctx)) as unknown as ParseResult<O>;
    }
    return this._finishDecode(inputResult, ctx) as unknown as ParseResult<O>;
  }

  private _finishDecode(inputResult: ParseResult<I>, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    if (inputResult.status === 'invalid') return INVALID;
    const decoded = this.config.decode(inputResult.value, ctx);
    if (decoded instanceof Promise) {
      return decoded.then((v) => this._finishDecodeValidated(v, ctx));
    }
    return this._finishDecodeValidated(decoded, ctx);
  }

  private _finishDecodeValidated(decoded: O, ctx: ParseContext): ParseResult<O> | Promise<ParseResult<O>> {
    const outputResult = this.outputSchema._parse(decoded, ctx);
    if (outputResult instanceof Promise) {
      return outputResult.then((r) => (r.status === 'invalid' ? INVALID : this.runOwnChecks(r.value, ctx)));
    }
    if (outputResult.status === 'invalid') return INVALID;
    return this.runOwnChecks(outputResult.value, ctx);
  }

  private _invokeEncode(value: unknown, ctx: ParseContext): ParseResult<I> | Promise<ParseResult<I>> {
    const outputResult = this.outputSchema._parse(value, ctx);
    if (outputResult instanceof Promise) {
      return outputResult.then((r) => this._finishEncode(r, ctx));
    }
    return this._finishEncode(outputResult, ctx);
  }

  private _finishEncode(outputResult: ParseResult<O>, ctx: ParseContext): ParseResult<I> | Promise<ParseResult<I>> {
    if (outputResult.status === 'invalid') return INVALID;
    const encoded = this.config.encode(outputResult.value, ctx);
    if (encoded instanceof Promise) {
      return encoded.then((v) => this.inputSchema._parse(v, ctx));
    }
    return this.inputSchema._parse(encoded, ctx);
  }

  /** Synchronous reverse direction: `O -> I`. Throws `ValiValidError` on failure, or a plain
   * `Error` if `encode()`/either schema turns out to be async — use `encodeAsync()` instead. */
  encode(value: O): I {
    const ctx = createRootContext(value);
    const result = this._invokeEncode(value, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync encode — use encodeAsync().');
    }
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      throw new ValiValidError(ctx.issues, value);
    }
    return result.value;
  }

  /** Synchronous reverse direction, non-throwing: `{ success, data }` or `{ success, error }`. */
  safeEncode(value: O, options?: ParseOptions): SafeParseResult<I> {
    const ctx = createRootContext(value, options);
    const result = this._invokeEncode(value, ctx);
    if (result instanceof Promise) {
      throw new Error('[vali-valid] Async result from a sync encode — use safeEncodeAsync().');
    }
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      return { success: false, error: new ValiValidError(ctx.issues, value) };
    }
    return { success: true, data: result.value };
  }

  /** Async reverse direction: `O -> I`, awaiting `encode()`/either schema's async work. */
  async encodeAsync(value: O): Promise<I> {
    const ctx = createRootContext(value, undefined, true);
    const result = await this._invokeEncode(value, ctx);
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      throw new ValiValidError(ctx.issues, value);
    }
    return result.value;
  }

  /** Async reverse direction, non-throwing. */
  async safeEncodeAsync(value: O, options?: ParseOptions): Promise<SafeParseResult<I>> {
    const ctx = createRootContext(value, options, true);
    const result = await this._invokeEncode(value, ctx);
    if (result.status === 'invalid' || hasBlockingIssues(ctx.issues)) {
      return { success: false, error: new ValiValidError(ctx.issues, value) };
    }
    return { success: true, data: result.value };
  }
}

/** Creates a bidirectional `CodecSchema` — see `CodecSchema`'s class doc for the full decode/encode semantics. */
export function codec<I, O>(
  inputSchema: Schema<I, any>,
  outputSchema: Schema<O, any>,
  config: { decode: CodecDecodeFn<I, O>; encode: CodecEncodeFn<I, O> },
): CodecSchema<I, O> {
  return new CodecSchema(inputSchema, outputSchema, config);
}
