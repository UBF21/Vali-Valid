import type { PipeTransform, ArgumentMetadata } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import type { AnySchema } from '../../core/schema';

type ErrorKey = 'body' | 'query' | 'params' | 'headers';

/** Nest's own `ArgumentMetadata.type` reports `'body'`/`'query'`/`'param'` reliably for the
 * matching built-in decorators, but `'custom'` for `@Headers()` (it has no dedicated type) — see
 * the design spec's note on this. `'param'` (singular, Nest's own spelling) maps to `'params'`
 * (this package's spelling, matching `ValidationSources`/`validateSources()`). */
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
 * `errorKey` overrides which key the error is reported under — needed for `@Headers()`, since
 * Nest reports `metadata.type: 'custom'` for it (no dedicated type to infer `'headers'` from):
 * `new ValiValidPipe(HeadersSchema, 'headers')`.
 */
export class ValiValidPipe implements PipeTransform<unknown, Promise<unknown>> {
  constructor(private schema: AnySchema, private errorKey?: ErrorKey) {}

  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const result = await this.schema.safeParseAsync(value);
    if (result.success) return result.data;
    const key = this.errorKey ?? METADATA_TYPE_TO_ERROR_KEY[metadata.type] ?? 'value';
    throw new BadRequestException({ errors: { [key]: result.error.flatten() } });
  }
}
