import type { ExecutionContext, PipeTransform, ArgumentMetadata } from '@nestjs/common';
import { BadRequestException, createParamDecorator } from '@nestjs/common';
import type { AnySchema } from '../../core/schema';
import { toProblemDetails, type ProblemDetailsOptions } from '../core';

type ErrorKey = 'body' | 'query' | 'params' | 'headers';

export interface ValiValidPipeOptions {
  /** Wraps the thrown `BadRequestException`'s body in an RFC 7807 Problem Details envelope
   * (`{ type, title, status, detail, errors }`) instead of the plain `{ errors }` shape. `true`
   * uses the defaults; pass an object to override `type`/`title`/`detail`.
   *
   * LIMITATION UNIQUE TO NEST: unlike the other 5 server adapters, this can't also set
   * `Content-Type: application/problem+json` — Nest's default exception handling always
   * serializes a thrown `HttpException`'s body as `application/json`, and changing that requires
   * a custom `ExceptionFilter` registered globally (`app.useGlobalFilters(...)`) or on the route,
   * which is outside what a `PipeTransform` alone can reach into. The response BODY still gets
   * the full envelope either way — only the header is unaffected. */
  problemDetails?: boolean | ProblemDetailsOptions;
}

/** Nest's own `ArgumentMetadata.type` reports `'body'`/`'query'`/`'param'` reliably for the
 * matching built-in decorators, and `'custom'` for a decorator built via `createParamDecorator()`
 * (like `ValidatedHeaders` below) — but NOT for the built-in `@Headers()` decorator itself: that
 * one is built on Nest's non-pipe-aware `createRouteParamDecorator` internally, so a `PipeTransform`
 * passed to `@Headers(new ValiValidPipe(...))` is silently never invoked as a pipe at all — Nest
 * passes it straight through as `@Headers()`'s own `property?: string` argument instead, which
 * crashes at request time (`data.toLowerCase is not a function`) the first time Nest tries to use
 * it as a header name. Use `ValidatedHeaders` (this file) instead of `@Headers()` to validate
 * headers with a pipe. `'param'` (singular, Nest's own spelling) maps to `'params'` (this
 * package's spelling, matching `ValidationSources`/`validateSources()`). */
const METADATA_TYPE_TO_ERROR_KEY: Partial<Record<ArgumentMetadata['type'], ErrorKey>> = {
  body: 'body',
  query: 'query',
  param: 'params',
};

/**
 * A `PipeTransform` wrapping a vali-valid schema — use one per parameter, the idiomatic Nest way:
 * ```ts
 * @Post('users')
 * create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) { ... }
 * ```
 * On success, returns the parsed/coerced value (Nest injects it into the parameter, same as any
 * `PipeTransform`). On failure, throws `BadRequestException` with
 * `{ errors: { <key>: <flatten() shape> } }` as the response body — Nest serializes the exception
 * itself, nothing HTTP-specific is reimplemented here.
 *
 * `errorKey` overrides which key the error is reported under — needed when `metadata.type` isn't
 * one of `'body'`/`'query'`/`'param'` (e.g. `ValidatedHeaders`, below, reports `'custom'`):
 * `new ValiValidPipe(HeadersSchema, 'headers')`.
 */
export class ValiValidPipe implements PipeTransform<unknown, Promise<unknown>> {
  constructor(private schema: AnySchema, private errorKey?: ErrorKey, private options?: ValiValidPipeOptions) {}

  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const result = await this.schema.safeParseAsync(value);
    // Severity (v4.6.0) note: a SUCCESS result's non-blocking `result.warnings` (if any) have no
    // sibling slot to ride along in here — Nest injects this method's return value VERBATIM as
    // the decorated parameter's value, so there's no room to also attach warnings without
    // changing that parameter's type for every consumer. Unlike Express/Fastify/Koa/Node, there's
    // no separate request property this pipe can reach into either. If you need success-path
    // warnings in Nest, call the schema's own `safeParseAsync()` directly inside the handler.
    if (result.success) return result.data;
    const key = this.errorKey ?? METADATA_TYPE_TO_ERROR_KEY[metadata.type] ?? 'value';
    const errors = { [key]: result.error.flatten() };
    const warningsFlat = result.error.flattenWarnings();
    const warnings = Object.keys(warningsFlat).length > 0 ? { [key]: warningsFlat } : undefined;
    throw new BadRequestException(this.options?.problemDetails ? toProblemDetails(errors, this.options.problemDetails, warnings) : { errors, ...(warnings ? { warnings } : {}) });
  }
}

/**
 * Pipe-capable replacement for `@Headers()` when you need to validate headers with
 * `ValiValidPipe` — Nest's own `@Headers()` does not run pipes (see the note above). Built via
 * `createParamDecorator()`, which IS pipe-aware, unlike `@Headers()`.
 * ```ts
 * @Post('users')
 * create(@ValidatedHeaders(new ValiValidPipe(HeadersSchema, 'headers')) headers: vv.infer<typeof HeadersSchema>) { ... }
 * ```
 */
export const ValidatedHeaders = createParamDecorator((_data: unknown, ctx: ExecutionContext): unknown => {
  return ctx.switchToHttp().getRequest().headers;
});
