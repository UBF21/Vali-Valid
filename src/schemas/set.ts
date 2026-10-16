import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class SetSchema<T extends AnySchema> extends Schema<Set<T['_output']>> {
  constructor(private item: T) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Set<T['_output']>> {
    if (!(input instanceof Set)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a Set' });
      return INVALID;
    }
    const output = new Set<T['_output']>();
    let anyInvalid = false;
    let i = 0;
    for (const value of input) {
      const r = withPathSegment(ctx, i++, () => this.item._parse(value, ctx));
      if ((r as any).status === 'invalid') anyInvalid = true; else output.add((r as any).value);
    }
    return anyInvalid ? INVALID : valid(output);
  }
}

export function setSchema<T extends AnySchema>(item: T): SetSchema<T> {
  return new SetSchema(item);
}
