# Formularios y adaptadores de frontend

## `FormController` — el motor de formularios agnóstico de framework

`FormController<S>`, de `vali-valid/form`, envuelve un `ObjectSchema<S>` con las piezas que una
UI de formulario de inputs controlados necesita, pero que no son naturalmente parte de una
llamada plana a `safeParse()`:

- **Validación por campo** que sigue viendo valores sibling (necesario para campos dependientes
  de `.when()`), sin volver a correr los checks (posiblemente lentos, async) de cada OTRO campo.
- **Tracking de dependencias cross-field** — "si el campo X cambia, ¿la validación de qué otros
  campos podría haber quedado obsoleta?" — derivado automáticamente de `.when()` y
  `.superRefine({ watches })`.
- **Validación de ítems de array en aislamiento** — validar un elemento nuevo de array (ej. un
  input de "agregar tag") antes de que se commitee, sin volver a correr los checks propios del
  array completo (`.arrayMinLength()`/`.arrayUnique()`/etc.).
- **Variantes conscientes de warnings** de todo lo anterior, para [Severity](./severity.md).
- **Lookup de metadata de campo** (`.meta({...})`) para construir labels/widgets de un
  formulario a partir del propio esquema, en vez de un config paralelo mantenido a mano.

```ts
import { FormController } from 'vali-valid/form';
import { vv } from 'vali-valid';

const SignupSchema = vv.object({
  password: vv.string().minLength(8),
  confirmPassword: vv.string()
    .superRefine((value, ctx) => {}, { watches: ['password'] })
    .refine((v) => true, 'placeholder'),
});

const controller = new FormController(SignupSchema);

controller.watchersOf('password'); // ['confirmPassword'] — re-validar esto cuando cambie password

const errors = controller.validateField('password', 'short', { password: 'short', confirmPassword: '' });
// ['The field must have at least 8 characters.']

const result = controller.validateAll({ password: 'short', confirmPassword: '' });
controller.flatten(result); // { password: ['The field must have at least 8 characters.'] }
```

Ver [Referencia de API: form-controller](../../api/es/form-controller.md) para la firma exacta
de cada método, y
[Severity](./severity.md#usándolo-en-un-formulario-formcontrollervalidatefieldwithwarnings)
para los métodos conscientes de warnings.

## Por qué un controller compartido en vez de 4 implementaciones separadas

`FormController` no tiene ninguna dependencia de React, Vue, Svelte o Angular — solo necesita un
`ObjectSchema`. Cada framework tiene idiomas muy distintos para "re-renderizar cuando cambia un
valor" (hooks vs. composables vs. stores vs. signals/zone), así que re-derivar el tracking de
dependencias, el aislamiento de ítems de array, y el split de warnings de forma independiente en
cada adaptador significaría 4 lugares para mantener sincronizados (y 4 lugares donde el mismo
bug se arregla una vez y se reintroduce tres veces más). En cambio, `FormController` posee esa
lógica una sola vez, y cada paquete de framework es una capa delgada de binding que traduce su
propia primitiva de reactividad en llamadas sobre una instancia compartida de `FormController`.

## Los 4 paquetes de adaptador de frontend

Cada uno de estos es un paquete npm separado, en su propio repositorio, que depende de
`vali-valid` y construye su API idiomática de framework sobre `FormController`:

| Paquete | Framework | npm |
|---|---|---|
| `vali-valid-react` | React (hooks) | https://www.npmjs.com/package/vali-valid-react |
| `vali-valid-vue` | Vue (composables) | https://www.npmjs.com/package/vali-valid-vue |
| `vali-valid-svelte` | Svelte (stores) | https://www.npmjs.com/package/vali-valid-svelte |
| `vali-valid-angular` | Angular (servicios/reactive forms) | https://www.npmjs.com/package/vali-valid-angular |

Instalá el que coincida con tu stack junto a `vali-valid`:

```bash
npm install vali-valid vali-valid-react
```

Cada paquete adaptador tiene su propio README con la API específica de hook/composable/store de
su framework — esta guía solo cubre el motor compartido `FormController` por debajo de todos
ellos. Si estás escribiendo una integración de frontend NUEVA (un framework que no está en esta
lista, o uno interno), construila contra el `FormController` de `vali-valid/form` directamente
en vez de contra los internos de algún adaptador existente.

## `createStaleGuard` — protegiendo contra resultados async fuera de orden

`vali-valid/form` también exporta `createStaleGuard()`, un pequeño helper para la típica carrera
de validación async: si un usuario escribe rápido mientras un check async (ej. una búsqueda de
unicidad) está en vuelo, una respuesta más vieja puede resolverse DESPUÉS de una más nueva y
sobrescribir incorrectamente la UI con resultados obsoletos. `createStaleGuard()` le da a cada
adaptador una forma simple basada en tokens para descartar un resultado async resuelto si ya
arrancó una request más nueva — ver sus propios comentarios de código en `vali-valid/form` para
la API exacta, ya que el patrón es deliberadamente agnóstico de framework en vez de atado al
idioma de async/cancelación de un framework en particular.

## Hacia dónde seguir

- [Severity](./severity.md) — los métodos de `FormController` conscientes de warnings.
- [RuleSets](./rulesets.md) — scopear qué checks corren, útil para formularios multi-paso
  construidos sobre `FormController`.
- [Referencia de API: form-controller](../../api/es/form-controller.md) — cada método, completo.
