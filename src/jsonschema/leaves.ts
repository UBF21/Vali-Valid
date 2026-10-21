import type { AnySchema } from '../core/schema';
import { StringSchema } from '../schemas/string';
import { NumberSchema } from '../schemas/number';
import { BooleanSchema } from '../schemas/boolean';
import { DateSchema } from '../schemas/date';
import { BigIntSchema } from '../schemas/bigint';
import { LiteralSchema } from '../schemas/literal';
import { EnumSchema } from '../schemas/enum';
import { NativeEnumSchema } from '../schemas/native-enum';
import { NeverSchema } from '../schemas/never';
import { STRING_CHECK_MAP, NUMBER_CHECK_MAP, applyChecks, applyMeta, notRepresentable } from './checks';
import type { Fragment } from './checks';

function stringFragment(schema: StringSchema): Fragment {
  const fragment: Fragment = { type: 'string' };
  applyChecks(schema, STRING_CHECK_MAP, fragment);
  applyMeta(schema, fragment);
  return fragment;
}

function numberFragment(schema: NumberSchema): Fragment {
  const isInt = (schema as unknown as { _checks: Array<{ code: string }> })._checks.some((c) => c.code === 'integer');
  const fragment: Fragment = { type: isInt ? 'integer' : 'number' };
  applyChecks(schema, NUMBER_CHECK_MAP, fragment, new Set(['integer']));
  applyMeta(schema, fragment);
  return fragment;
}

function booleanFragment(schema: BooleanSchema): Fragment {
  const fragment: Fragment = { type: 'boolean' };
  applyMeta(schema, fragment);
  return fragment;
}

function nativeEnumFragment(schema: NativeEnumSchema<any>): Fragment {
  const values = schema.values;
  const fragment: Fragment = { enum: values };
  if (values.every((v) => typeof v === 'string')) fragment.type = 'string';
  else if (values.every((v) => typeof v === 'number')) fragment.type = 'number';
  return fragment;
}

// One matcher per leaf kind — a flat lookup instead of an if/else chain, so this stays low in
// cyclomatic complexity regardless of how many primitive kinds get added.
const LEAF_MATCHERS: Array<(schema: AnySchema) => Fragment | undefined> = [
  (s) => (s instanceof NeverSchema ? { not: {} } : undefined),
  (s) => (s instanceof BigIntSchema ? notRepresentable('bigint', { type: 'string', pattern: '^-?[0-9]+$' }) : undefined),
  (s) => (s instanceof DateSchema ? notRepresentable('date', { type: 'string', format: 'date-time' }) : undefined),
  (s) => (s instanceof LiteralSchema ? { const: s.literalValue } : undefined),
  (s) => (s instanceof EnumSchema ? { type: 'string', enum: [...s.values] } : undefined),
  (s) => (s instanceof NativeEnumSchema ? nativeEnumFragment(s) : undefined),
  (s) => (s instanceof StringSchema ? stringFragment(s) : undefined),
  (s) => (s instanceof NumberSchema ? numberFragment(s) : undefined),
  (s) => (s instanceof BooleanSchema ? booleanFragment(s) : undefined),
];

export function tryConvertLeaf(schema: AnySchema): Fragment | undefined {
  for (const matcher of LEAF_MATCHERS) {
    const result = matcher(schema);
    if (result) return result;
  }
  return undefined;
}
