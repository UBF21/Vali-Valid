import { ValiValidError } from './error';
import { createRootContext } from './context';
import type { ParseContext } from './context';
import type { ParseResult, SafeParseResult, ParseOptions } from './types';
import { valid } from './types';

export type MessageArg = string | undefined;

export interface Check {
  code: string;
  validate: (value: any, ctx: ParseContext) => boolean | Promise<boolean>;
  msg?: string;
  params?: Record<string, unknown>;
  async?: boolean;
}

export abstract class Schema<Output = unknown, Input = Output> {
  declare readonly _output: Output;
  declare readonly _input: Input;

  protected _checks: Check[] = [];
  protected _metaInfo: { description?: string; data?: Record<string, unknown> } = {};
  protected _hasAsyncFlag = false;

  abstract _parse(input: unknown, ctx: ParseContext): ParseResult<Output>;

  /** Identity by default — overridden by codec nodes (future). Reserved hook, see spec §7.2. */
  _encode(value: Output): unknown {
    return value;
  }

  get _hasAsync(): boolean {
    return this._hasAsyncFlag;
  }

  protected _check(code: string, fn: (value: Output, ctx: ParseContext) => boolean, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params });
    return this;
  }

  protected _checkAsync(code: string, fn: (value: Output, ctx: ParseContext) => Promise<boolean>, msg?: MessageArg, params?: Record<string, unknown>): this {
    this._checks.push({ code, validate: fn, msg, params, async: true });
    this._hasAsyncFlag = true;
    return this;
  }

  parse(input: unknown): Output {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use parseAsync() instead.');
    }
    const ctx = createRootContext(input);
    const result = this._parse(input, ctx);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  safeParse(input: unknown, options?: ParseOptions): SafeParseResult<Output> {
    if (this._hasAsync) {
      throw new Error('[vali-valid] This schema has async rules; use safeParseAsync() instead.');
    }
    const ctx = createRootContext(input, options);
    const result = this._parse(input, ctx);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return { success: true, data: (result as { status: 'valid'; value: Output }).value };
  }

  async parseAsync(input: unknown): Promise<Output> {
    const ctx = createRootContext(input, undefined, true);
    const result = await (this._parse(input, ctx) as ParseResult<Output> | Promise<ParseResult<Output>>);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      throw new ValiValidError(ctx.issues, input);
    }
    return (result as { status: 'valid'; value: Output }).value;
  }

  async safeParseAsync(input: unknown, options?: ParseOptions): Promise<SafeParseResult<Output>> {
    const ctx = createRootContext(input, options, true);
    const result = await (this._parse(input, ctx) as ParseResult<Output> | Promise<ParseResult<Output>>);
    if (result.status === 'invalid' || ctx.issues.length > 0) {
      return { success: false, error: new ValiValidError(ctx.issues, input) };
    }
    return { success: true, data: (result as { status: 'valid'; value: Output }).value };
  }

  describe(text: string): this {
    this._metaInfo.description = text;
    return this;
  }

  meta(data: Record<string, unknown>): this {
    this._metaInfo.data = { ...this._metaInfo.data, ...data };
    return this;
  }

  optional(): OptionalSchema<this> {
    return new OptionalSchema(this);
  }

  nullable(): NullableSchema<this> {
    return new NullableSchema(this);
  }

  nullish(): NullishSchema<this> {
    return new NullishSchema(this);
  }
}

export class OptionalSchema<S extends Schema<any, any>> extends Schema<S['_output'] | undefined, S['_input'] | undefined> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | undefined> {
    if (input === undefined) return valid(undefined);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | undefined>;
  }
}

export class NullableSchema<S extends Schema<any, any>> extends Schema<S['_output'] | null, S['_input'] | null> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | null> {
    if (input === null) return valid(null);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | null>;
  }
}

export class NullishSchema<S extends Schema<any, any>> extends Schema<S['_output'] | null | undefined, S['_input'] | null | undefined> {
  constructor(private inner: S) {
    super();
    this._hasAsyncFlag = inner._hasAsync;
  }
  _parse(input: unknown, ctx: ParseContext): ParseResult<S['_output'] | null | undefined> {
    if (input === null || input === undefined) return valid(input as null | undefined);
    return this.inner._parse(input, ctx) as ParseResult<S['_output'] | null | undefined>;
  }
}
