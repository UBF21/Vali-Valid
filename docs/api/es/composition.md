# Referencia de API — Composition

Cubre `vv.union()`/`.or()`, `vv.discriminatedUnion()`, `vv.intersection()`/`.and()`,
`vv.lazy()`, `vv.preprocess()`, `vv.coerce`, `.when()`, y `.switchOn()`.

## Union

```ts
vv.union<Members extends readonly AnySchema[]>(members: Members): UnionSchema<Members>
schema.or<S extends AnySchema>(other: S): UnionSchema<[this, S]>
```

Válido si el input matchea CUALQUIER miembro. `.or()` es azúcar sintáctica para una unión de 2
miembros construida a partir del esquema sobre el que la llamás:

```ts
const StringOrNumber = vv.union([vv.string(), vv.number()]);
const same = vv.string().or(vv.number());
```

Una unión que falla reporta un issue `invalid_union` cuyo `unionErrors: Issue[][]` lleva una
lista de issues por cada miembro que se intentó, en orden — útil para mostrar "acá está por qué
ninguna de las opciones matcheó."

## Discriminated union

```ts
vv.discriminatedUnion<D extends string, V extends Record<string, ObjectSchema<any>>>(
  discriminatorKey: D,
  variants: V,
): DiscriminatedUnionSchema<D, V>

// también acepta la forma array:
vv.discriminatedUnion<D extends string>(
  discriminatorKey: D,
  variants: ObjectSchema<any>[],
): DiscriminatedUnionSchema<D, Record<string, ObjectSchema<any>>>
```

Más rápido y preciso que un `union()` plano cuando cada miembro es un objeto distinguido por un
campo literal — solo corre el esquema de la variante que matchea, en vez de probar cada miembro
en orden:

```ts
const Click = vv.object({ type: vv.literal('click'), x: vv.number(), y: vv.number() });
const Keypress = vv.object({ type: vv.literal('keypress'), key: vv.string() });

const Event = vv.discriminatedUnion('type', { click: Click, keypress: Keypress });
// o: vv.discriminatedUnion('type', [Click, Keypress]) — el valor literal del discriminante se
// lee directo del campo `type` de cada esquema de objeto
```

## Intersection

```ts
vv.intersection<A extends AnySchema, B extends AnySchema>(a: A, b: B): IntersectionSchema<A, B>
schema.and<S extends AnySchema>(other: S): IntersectionSchema<this, S>
```

Válido solo si el input satisface AMBOS esquemas. Para dos esquemas de objeto, el output es la
unión de ambas shapes parseadas:

```ts
const HasId = vv.object({ id: vv.number() });
const HasName = vv.object({ name: vv.string() });
const Both = vv.intersection(HasId, HasName); // { id: number; name: string }
```

## Lazy (esquemas recursivos)

```ts
vv.lazy<S extends AnySchema>(getter: () => S): LazySchema<S>
```

Difiere resolver el esquema interno hasta el momento del parse, lo que hace posible un esquema
genuinamente auto-referencial sin una referencia circular en tiempo de evaluación del módulo:

```ts
interface TreeNode { value: number; children: TreeNode[]; }

const Tree: Schema<TreeNode> = vv.lazy(() =>
  vv.object({ value: vv.number(), children: vv.array(Tree) }),
);
```

La profundidad de recursión está limitada (`MAX_PARSE_DEPTH = 1000`) — un input recursivo
genuinamente sin límite falla limpiamente con un issue `max_depth_exceeded` en vez de un crash
crudo de stack overflow. Notá que `.lazy()` no tiene soporte `$ref`/`$defs` en
[`toJSONSchema()`/`toOpenAPI()`](#json-schema--openapi) — exportar un esquema `lazy()`
auto-referencial lanza un error claro en vez de loopear para siempre.

## Preprocess

```ts
vv.preprocess<O>(fn: (input: unknown) => unknown, inner: Schema<O, any>): PreprocessSchema<O>
```

Corre `fn` sobre el input crudo ANTES de que llegue al propio chequeo de tipo de `inner` —
`inner` solo ve el output de `fn`, incluso para un input que de otra forma fallaría el chequeo
de `inner` directamente:

```ts
const TrimmedNumber = vv.preprocess((input) => (typeof input === 'string' ? input.trim() : input), vv.string());
```

A diferencia de `.transform()` (que corre DESPUÉS de que los checks del esquema ya pasaron),
`.preprocess()` siempre corre, antes de cualquier check. `fn` puede ser `async`, detectado
automáticamente.

## Coerce

```ts
vv.coerce.number(): NumberSchema  // Number(input); '' y NaN fallan con 'coerceNumber'
vv.coerce.string(): StringSchema  // String(input); nunca falla en el paso de coerción mismo
vv.coerce.date(): DateSchema      // new Date(input); tiempo NaN falla con 'coerceDate'
vv.coerce.boolean(): BooleanSchema // 'true'/'1'/'yes'/'on' -> true; 'false'/'0'/'no'/'off'/'' -> false;
                                    // cualquier otra cosa falla con 'coerceBoolean'
```

Cada esquema `vv.coerce.*()` extiende su contraparte real de leaf-schema, así que la API de
cadena completa (`.int()`, `.minLength()`, `.minDate()`, ...) está disponible directamente —
sin necesitar `.pipe()`:

```ts
vv.coerce.number().int().positive().safeParse('42'); // { success: true, data: 42 }
```

## `.when()` — esquema condicional basado en un campo sibling

```ts
schema.when(fieldOrFields: string | string[], config: {
  is: unknown | ((...values: unknown[]) => boolean) | ((...values: unknown[]) => Promise<boolean>);
  then: typeof schema;
  otherwise?: typeof schema; // por defecto, `schema` mismo
}): WhenSchema<typeof schema>
```

Reemplaza condicionalmente `schema` por `config.then` según uno o más campos sibling,
evaluados contra el objeto que se está validando. `config.is` es o bien un valor comparado con
`===` (cuando se observa un solo campo) o un predicado llamado con el/los valor(es) del campo
observado como argumentos posicionales — el predicado puede ser `async`, detectado
automáticamente.

```ts
vv.object({
  role: vv.enum(['admin', 'user'] as const),
  phone: vv.string().optional().when('role', { is: 'admin', then: vv.string().required() }),
});
```

Esto es un switch de comportamiento **solo en runtime** — el tipo de output de TypeScript
inferido estáticamente siempre es el tipo propio de `schema`, sin importar qué rama corrió
realmente en el parse. Solo tiene sentido en un campo dentro de una shape de `object()` (lee el
sibling vía el padre del contexto de parse).

## `.switchOn()` — switch fluido de N vías sobre un campo discriminante

```ts
schema.switchOn(field: string): SwitchOnSchema<typeof schema>
// .case(value: unknown, then: typeof schema): SwitchOnSchema<typeof schema>  — encadenable
// .default(fallback: typeof schema): SwitchOnSchema<typeof schema>           — encadenable
```

```ts
vv.string()
  .switchOn('plan')
  .case('free', vv.string().maxLength(10))
  .case('pro', vv.string().maxLength(1000))
  .default(vv.string());
```

Cada `.case(value, then)` se prueba en orden — el primer match con `===` gana, sin fallthrough.
`.default()` corre cuando ninguno matchea (cae al esquema base mismo si `.default()` nunca se
llamó). Misma salvedad de comportamiento-solo-en-runtime que `.when()`.

## Exportación a JSON Schema / OpenAPI

```ts
vv.toJSONSchema(schema: AnySchema): object // documento JSON Schema Draft-07
vv.toOpenAPI(schema: AnySchema): object    // Schema Object estilo OpenAPI 3.0
```

```ts
const UserSchema = vv.object({ id: vv.number().int().positive(), email: vv.string().email() });

vv.toJSONSchema(UserSchema);
// { $schema: '...', type: 'object', properties: { id: {...}, email: { type: 'string', format: 'email' } }, required: [...] }

vv.toOpenAPI(UserSchema);
// misma forma, nullability expresada como `nullable: true` en vez de un array de `type`
```

Los códigos de check con una keyword directa de JSON Schema (`minLength`, `email`, `pattern`,
`numberRange`, `arrayUnique`, ...) mapean 1:1. Cualquiera sin una cae en una extensión
`x-vali-valid.checks` en vez de un mapeo silenciosamente incorrecto. Los tipos sin
representación JSON (`bigint`, `date`, `map`, `symbol`, `function`, `promise`, `instanceOf`,
`file`, `image`) obtienen un fragmento best-effort marcado con
`x-vali-valid.representable: false`.

## Hacia dónde seguir

- [Collections](./collections.md) — object/array/tuple/record/set/map.
- [Modifiers](./modifiers.md) — `.optional()`, `.refine()`, `.transform()`, `.pipe()`, y el resto
  de la cadena base `Schema` que hereda cada esquema de arriba.
