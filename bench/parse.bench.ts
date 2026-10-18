import { Bench } from 'tinybench';
import { vv } from '../src/index';
import { z } from 'zod';
import * as val from 'valibot';

const valiSchema = vv.object({
  name: vv.string().minLength(2),
  email: vv.string().email(),
  age: vv.number().int().positive(),
});
const zodSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  age: z.number().int().positive(),
});
const valibotSchema = val.object({
  name: val.pipe(val.string(), val.minLength(2)),
  email: val.pipe(val.string(), val.email()),
  age: val.pipe(val.number(), val.integer(), val.minValue(1)),
});

const sample = { name: 'Ana', email: 'ana@example.com', age: 30 };

const bench = new Bench({ time: 1000 });
bench
  .add('vali-valid', () => { valiSchema.safeParse(sample); })
  .add('zod', () => { zodSchema.safeParse(sample); })
  .add('valibot', () => { val.safeParse(valibotSchema, sample); });

async function main() {
  await bench.run();
  console.table(bench.table());
}

main();
