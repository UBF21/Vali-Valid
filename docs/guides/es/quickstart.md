# Inicio rápido

## Instalación

```bash
npm install vali-valid
```

Requiere Node >=14. Funciona idéntico bajo ESM y CJS — `tsup` construye ambos desde el mismo
código fuente, sin configuración de tu parte.

## Tu primer esquema

Un esquema describe la forma de datos válidos y cómo validarlos. El namespace `vv` contiene
cada factory de esquema:

```ts
import { vv } from 'vali-valid';

const UserSchema = vv.object({
  id: vv.number().int().positive(),
  email: vv.string().email(),
  age: vv.number().int().greaterThanOrEqual(0).optional(),
});
```

También podés importar las factories por nombre en vez de pasar por `vv`:

```ts
import { object, number, string } from 'vali-valid';

const UserSchema = object({
  id: number().int().positive(),
  email: string().email(),
});
```

Ambos estilos producen exactamente el mismo esquema — `vv.object` es simplemente `object`
colgado de un objeto namespace, para quien prefiera un import en vez de muchos.

## `parse()` vs. `safeParse()`

Cada esquema expone cuatro puntos de entrada de parseo: `parse`, `safeParse`, `parseAsync`,
`safeParseAsync`.

**`parse(input)`** devuelve el valor tipado directamente, o lanza un `ValiValidError`:

```ts
try {
  const user = UserSchema.parse({ id: 1, email: 'not-an-email' });
} catch (err) {
  if (err instanceof Error && err.name === 'ValiValidError') {
    console.log((err as any).issues); // array de Issue
  }
}
```

**`safeParse(input)`** nunca lanza. Devuelve una unión discriminada que chequeás con `.success`:

```ts
const result = UserSchema.safeParse({ id: 1, email: 'not-an-email' });

if (result.success) {
  console.log(result.data); // tipado como { id: number; email: string; age?: number }
} else {
  console.log(result.error.flatten());
  // { email: ['Does not have email format.'] }
}
```

`safeParse` es casi siempre el default correcto para validación de cara al usuario — chequeás
`.success` una vez y ramificás, en vez de envolver cada llamada en `try`/`catch`. Usá `parse()`
en contextos donde un input inválido realmente es una condición excepcional e irrecuperable
(config de arranque, un invariante interno que esperás que siempre se cumpla).

Si un esquema tiene alguna regla async (un `.refine()` async, `.superRefine()`, o un `.check()`
async registrado), llamar `parse()`/`safeParse()` sobre él lanza inmediatamente con un mensaje
que te indica usar la variante `*Async` — vali-valid nunca saltea silenciosamente un check async
ni devuelve un `Promise` donde esperás un valor plano.

```ts
const schema = vv.string().refine(async (v) => !(await isTaken(v)), 'Ya está en uso');

schema.safeParse('x');       // lanza: "usá safeParseAsync() en su lugar"
await schema.safeParseAsync('x'); // funciona
```

## Inferencia de tipos con `vv.infer<>`

Casi nunca necesitás escribir un tipo a mano junto a un esquema — `vv.infer<typeof schema>` lo
deriva:

```ts
const UserSchema = vv.object({
  id: vv.number().int(),
  email: vv.string().email(),
  age: vv.number().optional(),
});

type User = vv.infer<typeof UserSchema>;
// type User = { id: number; email: string; age?: number }
```

`vv.infer<S>` es el tipo de *salida* — después de que corrió cualquier `.transform()`/
`.default()`/`.catch()`. Si el tipo de entrada y salida de un esquema difieren (ej. un
`.transform()` que parsea un string a un `Date`), `vv.input<S>` te da el tipo de entrada
pre-transform:

```ts
const IsoDate = vv.string().transform((s) => new Date(s));
type In = vv.input<typeof IsoDate>;   // string
type Out = vv.infer<typeof IsoDate>;  // Date (igual que vv.output<typeof IsoDate>)
```

## Hacia dónde seguir

- [Conceptos centrales](./core-concepts.md) — inmutabilidad, `Issue`/`ValiValidError`,
  `criteriaMode`.
- [Viniendo de Zod](./migration-from-zod.md) — si ya conocés la API de Zod.
- [Referencia de API](../../api/es/) — cada método de esquema, con firmas.
