import { Schema } from '../core/schema';
import type { AnySchema } from '../core/schema';
import { valid, INVALID } from '../core/types';
import { withPathSegment } from '../core/context';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';

export class RecordSchema<K extends Schema<string, any>, V extends AnySchema> extends Schema<Record<string, V['_output']>> {
  constructor(private keySchema: K, private valueSchema: V) { super(); }

  _parse(input: unknown, ctx: ParseContext): ParseResult<Record<string, V['_output']>> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      ctx.addIssue({ code: 'invalid_type', message: 'Expected a record (object)' });
      return INVALID;
    }
    const record = input as Record<string, unknown>;
    const output: Record<string, unknown> = {};
    let anyInvalid = false;
    for (const key of Object.keys(record)) {
      const keyResult = this.keySchema._parse(key, ctx);
      const valResult = withPathSegment(ctx, key, () => this.valueSchema._parse(record[key], ctx));
      if ((keyResult as any).status === 'invalid' || (valResult as any).status === 'invalid') anyInvalid = true;
      else output[key] = (valResult as any).value;
    }
    return anyInvalid ? INVALID : valid(output as Record<string, V['_output']>);
  }
}

export function record<K extends Schema<string, any>, V extends AnySchema>(keySchema: K, valueSchema: V): RecordSchema<K, V> {
  return new RecordSchema(keySchema, valueSchema);
}
