# RuleSets — validación selectiva por paso

## El problema

Un wizard de registro multi-paso, o un endpoint de "crear" que también hace de "actualización
parcial", a menudo necesita un *subconjunto distinto de las reglas de un mismo campo* activo
según el contexto — no una lista de campos distinta (para eso están `.pick()`/`.omit()`/
`.partial()`), sino un subconjunto distinto de las reglas sobre el MISMO campo.

Sin RuleSets, el workaround habitual es mantener dos (o más) esquemas casi duplicados, uno por
paso, y sincronizarlos a mano. `ParseOptions.ruleSets` evita eso: tageás cada check con el/los
paso(s) al que pertenece, escribís el esquema una vez, y pasás qué tags están activos por
llamada.

## Tagueando un check

El tagueo de RuleSet es una opción de `.refine()` y `.superRefine()` — los dos métodos de check
de propósito general que todo esquema hereda de la clase base `Schema`:

```ts
vv.string().refine((pw) => pw.length >= 8, 'Muy corta', { ruleSet: 'step1' });
vv.string().superRefine((pw, ctx) => {
  if (!/\d/.test(pw)) ctx.addIssue({ code: 'needsDigit', message: 'Necesita un dígito' });
}, { ruleSet: 'step2' });
```

> **Los validadores incorporados con nombre NO son tagueables.** Métodos como `.minLength()`,
> `.email()`, `.minAge()`, etc. no toman una opción `ruleSet` — siempre corren en cada llamada.
> Solo los checks `.refine()`/`.superRefine()` pueden scopearse a un RuleSet. Si necesitás que
> una regla incorporada (ej. "al menos 8 caracteres") esté scopeada a un paso, reexpresala como
> un `.refine()`: `.refine((v) => v.length >= 8, 'Muy corta', { ruleSet: 'step1' })`.

`ruleSet` acepta un tag único o un array de tags (`{ ruleSet: ['step1', 'draft'] }`) — el check
corre si CUALQUIERA de sus tags está activo en una llamada dada.

**Un check sin tag `ruleSet` siempre corre**, sin importar `ParseOptions.ruleSets` — el tageo es
opt-in. Esto significa que agregar RuleSets a un campo de un esquema existente nunca cambia el
comportamiento de otro campo o check sin tag.

## Activando un subconjunto al parsear

```ts
schema.safeParse(data, { ruleSets: ['step1'] });   // solo corren los checks refine/superRefine
                                                     // tageados step1 (+ cada check sin tag)
schema.safeParse(data);                             // omitido — corre cada check, tageado o no
```

## Ejemplo completo: wizard de registro de 3 pasos

```ts
import { vv } from 'vali-valid';

const SignupSchema = vv.object({
  // check incorporado sin tag — siempre validado, en cada paso
  email: vv.string().email(),

  password: vv.string()
    .refine((pw) => pw.length >= 8, 'Al menos 8 caracteres', { ruleSet: 'step1' })
    .refine((pw) => /[A-Z]/.test(pw), 'Necesita una mayúscula', { ruleSet: 'step1' }),

  displayName: vv.string()
    .refine((v) => v.length >= 2, 'Muy corto', { ruleSet: 'step2' })
    .refine((v) => v.length <= 30, 'Muy largo', { ruleSet: 'step2' }),

  acceptedTerms: vv.boolean()
    .refine((v) => v === true, 'Debés aceptar los términos', { ruleSet: 'step3' }),
});

// Paso 1: el check sin tag de email + los checks tageados step1 de password se aplican —
// los checks de displayName/acceptedTerms se SALTEAN (no "se tratan como válidos" — sus
// funciones de check simplemente nunca corren, así que un valor inválido o faltante para ellos
// no falla esta llamada en particular).
SignupSchema.safeParse(draftState, { ruleSets: ['step1'] });

// Paso 2: se aplican los checks de email + displayName.
SignupSchema.safeParse(draftState, { ruleSets: ['step2'] });

// Submit final: sin opción ruleSets — corre cada check, tageado y sin tag.
SignupSchema.safeParse(finalState);
```

Un campo puede pertenecer a más de un paso dándole múltiples tags, o encadenando varios
`.refine()` con tags distintos en el mismo campo — cada check se evalúa independientemente
contra el set activo.

## RuleSets vs. `.pick()`/`.omit()`/`.partial()`

RuleSets acota qué **checks** corren en campos que siguen presentes en el resultado. No
reemplaza acotar qué **campos** existen en el esquema:

- ¿Necesitás validar solo un subconjunto de los *campos* de un objeto (ej. un endpoint PATCH que
  solo recibió 2 de 5 propiedades)? Usá `.pick()`/`.omit()`/`.partial()`.
- ¿Necesitás validar un subconjunto distinto de *reglas sobre el mismo campo* según el contexto
  (ej. un paso del wizard, o una distinción draft-vs-final)? Usá RuleSets.

Los dos componen libremente — los campos restantes de un esquema `.partial()` pueden seguir
teniendo sus propios checks `.refine()` tageados con RuleSet.

## Hacia dónde seguir

- [Severity](./severity.md) — otro eje de "qué tan estricto debe ser este check ahora mismo",
  para warnings en vez de scoping por paso. También exclusivo de `.refine()`/`.superRefine()`.
- [Referencia de API: modifiers](../../api/es/modifiers.md) — firmas completas de
  `.refine()`/`.superRefine()`.
