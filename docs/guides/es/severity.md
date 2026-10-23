# Severity — warnings vs. errores

## El problema

La mayoría de los validadores son binarios: un check pasa o falla el parse. Los formularios
reales a menudo necesitan un tercer estado — "esto está lo suficientemente mal como para
mencionarlo, no lo suficiente como para bloquear el envío." Pensá en un hint de fortaleza de
contraseña, o "este email parece un typo de un proveedor común" — vale la pena mostrarlo, no
vale la pena negarse a guardar el formulario por eso.

`Severity` está modelado sobre el `.WithSeverity()` de FluentValidation: un check puede
tagearse como `'warning'` o `'info'` en vez del default `'error'`, y una falla solo-`'warning'`/
`'info'` nunca vuelca un resultado de `safeParse()`/`safeParseAsync()` a `success: false`.

```ts
export type Severity = 'error' | 'warning' | 'info';
```

## Tagueando un check

Igual que RuleSets (ver [RuleSets](./rulesets.md)), severity es una opción de `.refine()` y
`.superRefine()` — los validadores incorporados con nombre (`.minLength()`, `.email()`, ...)
siempre corren como errores bloqueantes; no tienen opción `{ severity }`.

```ts
const PasswordSchema = vv.string()
  .minLength(8)                                      // bloqueante — severity por defecto 'error'
  .refine((pw) => /[A-Z]/.test(pw), 'Considerá agregar una mayúscula', { severity: 'warning' });

PasswordSchema.safeParse('longenough');
// { success: true, data: 'longenough', warnings: [{ message: 'Considerá agregar una
//   mayúscula', severity: 'warning', code: 'refine', path: [] }] }

PasswordSchema.safeParse('short');
// { success: false, error: ValiValidError } — minLength sigue siendo bloqueante; nunca tuvo
// una opción de severity para empezar
```

`.superRefine()` reporta la severidad por issue vía `ctx.addIssue({ ..., severity: 'warning' })`,
lo que permite que un solo `fn` mezcle issues bloqueantes y no bloqueantes libremente:

```ts
vv.string().superRefine((value, ctx) => {
  if (value.length < 8) {
    ctx.addIssue({ code: 'tooShort', message: 'Debe tener al menos 8 caracteres' }); // bloqueante (default)
  }
  if (!/[A-Z]/.test(value)) {
    ctx.addIssue({ code: 'noUppercase', message: 'Considerá una mayúscula', severity: 'warning' });
  }
});
```

## Dónde aparecen los warnings

**En un parse exitoso**, los warnings viajan junto al resultado en vez de descartarse:

```ts
interface SafeParseResultSuccess<T> {
  success: true;
  data: T;
  warnings?: Issue[]; // presente solo si disparó al menos un issue no bloqueante; omitido si no
}
```

**En un parse fallido** (existe al menos OTRO issue bloqueante), el `ValiValidError` lleva cada
issue, bloqueante y no bloqueante mezclados — usá `.warnings` para leer solo el subconjunto no
bloqueante:

```ts
class ValiValidError {
  issues: Issue[];               // todo, bloqueante y no bloqueante
  get warnings(): Issue[];       // el subconjunto con severidad 'warning'/'info'
  flatten(): Record<string, string[]>;         // solo issues bloqueantes
  flattenWarnings(): Record<string, string[]>; // solo issues warning/info, mismo agrupamiento
}
```

## Chequeando "¿esto es realmente inválido?"

Internamente, la librería tiene un único punto de decisión — "¿este conjunto de issues contiene
al menos un issue bloqueante (severidad `'error'`, u omitida)?" — por el que pasa cada llamada
a `safeParse()`/`safeParseAsync()` para decidir `success: true` vs. `false`. No es parte de la
superficie pública de la API; si estás recolectando `Issue[]` vos mismo desde algún lugar que no
sea un resultado de `safeParse()`, el mismo chequeo es una línea:
`issues.some((i) => (i.severity ?? 'error') === 'error')`.

## Usándolo en un formulario: `FormController.validateFieldWithWarnings()`

[`FormController`](./forms-and-frontend-adapters.md) expone helpers conscientes de warnings para
que un adaptador de frontend no tenga que re-parsear para obtener ambas mitades:

```ts
import { FormController } from 'vali-valid/form';

const controller = new FormController(SignupSchema);

const { errors, warnings } = controller.validateFieldWithWarnings(
  'password',
  'longenough',
  { email: 'a@b.com', password: 'longenough' },
);
// errors: null — nada bloqueante
// warnings: ['Considerá agregar una mayúscula']
```

El `controller.validateField(...)` plano solo devuelve el subconjunto bloqueante (`string[] |
null`) — usá `validateFieldWithWarnings()` cuando también quieras renderizar los no bloqueantes.
`FormController.flattenWarnings(result)` refleja `.flatten()` para un resultado de formulario
completo, y funciona también sobre un resultado EXITOSO (a diferencia de `.flatten()`, que solo
tiene algo para mostrar en caso de falla).

## Severity en los adaptadores de servidor

Los 6 adaptadores de servidor (`vali-valid/server/<nombre>`) exponen warnings de una validación
exitosa — `req.validatedWarnings` para Express/Fastify/Koa/Node, el 4to argumento del handler
para el adaptador de Node crudo — con la misma estructura de claves que `errors`
(`{ <source>: { <campo>: string[] } }`). Hapi y NestJS son las dos excepciones: su valor de
retorno `pre`/`PipeTransform` se inyecta tal cual como el dato parseado, sin un slot sibling
para también llevar warnings — ver [adaptadores de servidor](./server-adapters.md) para el
detalle por adaptador.

## Hacia dónde seguir

- [RuleSets](./rulesets.md) — la otra opción exclusiva de `.refine()`/`.superRefine()`, para
  scopear checks a un paso del wizard en vez de bajar su nivel de bloqueo.
- [Formularios y adaptadores de frontend](./forms-and-frontend-adapters.md) — `FormController`
  completo.
- [Referencia de API: modifiers](../../api/es/modifiers.md) — firmas exactas de
  `.refine()`/`.superRefine()`.
