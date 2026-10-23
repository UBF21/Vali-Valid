# Fechas y zonas horarias

`vv.date()` valida instancias `Date` — tanto un input que no es `Date` como un `Date` inválido
(ej. `new Date('bad')`, cuyo tiempo es `NaN`) se rechazan en la etapa de chequeo de tipo, antes
de que corra cualquier check encadenado.

## Cada validador de fecha

Checks que comparan instantes absolutos — sin timezone involucrado:

| Método | Falla a menos que... |
|---|---|
| `.minDate(min, msg?)` | `value >= min` (inclusivo) |
| `.maxDate(max, msg?)` | `value <= max` (inclusivo) |
| `.futureDate(msg?)` | `value` sea estrictamente posterior a `new Date()` al momento del check |
| `.pastDate(msg?)` | `value` sea estrictamente anterior a `new Date()` al momento del check |
| `.dateAfter(ref, msg?)` | `value > ref` (estrictamente posterior — exclusivo) |
| `.dateBefore(ref, msg?)` | `value < ref` (estrictamente anterior — exclusivo) |
| `.dateBetween(from, to, msg?)` | `from <= value <= to` (inclusivo en ambos extremos) |
| `.withinNext(ms, msg?)` | `value` esté estrictamente en el futuro, a no más de `ms` ms de ahora |
| `.withinLast(ms, msg?)` | `value` esté estrictamente en el pasado, a no más de `ms` ms atrás |

Checks que son **conscientes del calendario** — preguntan "¿qué fecha/día de la semana de
calendario es esto, en una zona horaria dada?" en vez de solo comparar instantes crudos, y
aceptan un 3er argumento `options: { timezone?: string }`:

| Método | Falla a menos que... |
|---|---|
| `.minAge(years, msg?, options?)` | `value` (una fecha de nacimiento) tenga al menos `years` años de antigüedad |
| `.maxAge(years, msg?, options?)` | `value` tenga como máximo `years` años de antigüedad |
| `.isWeekday(msg?, options?)` | `value` caiga de lunes a viernes |
| `.isWeekend(msg?, options?)` | `value` caiga en sábado o domingo |
| `.isToday(msg?, options?)` | `value` caiga en la fecha de calendario de hoy |

```ts
const BirthdateSchema = vv.date().minAge(18).maxAge(120);
const EventSchema = vv.date().isWeekday().futureDate();
```

## `options.timezone` — un string IANA, por llamada

Cada check consciente del calendario acepta `{ timezone: 'America/Lima' }` (cualquier nombre de
zona IANA) para controlar en qué timezone se evalúa "hoy"/"este día de la semana"/"hace tantos
años":

```ts
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' });
vv.date().minAge(21, 'Debe ser 21+', { timezone: 'America/New_York' });
```

Un string de timezone inválido (ej. `'Not/A/Zone'`) falla con un issue dedicado
`invalid_check_configuration` que nombra el error real subyacente, en vez de comportarse mal
silenciosamente o colgar el parse.

## Orden de resolución

Si se omite `options.timezone` en una llamada dada, la resolución cae en este orden:

1. El argumento `options.timezone` por llamada, si se dio.
2. El default a nivel proceso seteado vía `vv.setDefaultTimezone(tz)`.
3. La timezone local propia del runtime JS (lo que `Intl`/`Date` resuelvan sin zona explícita).

```ts
import { vv } from 'vali-valid';

vv.setDefaultTimezone('America/Lima'); // 2. aplica a cada check consciente del calendario desde
                                        //    aquí en adelante, salvo que se sobrescriba por llamada

vv.date().isWeekday();                                    // usa 'America/Lima' (paso 2)
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' }); // sobrescribe a Madrid (paso 1)

vv.setDefaultTimezone(undefined);      // vuelve al paso 3 (hora local del runtime)
vv.getDefaultTimezone();               // lee el default global actual
```

`setDefaultTimezone()`/`getDefaultTimezone()` mutan un singleton a nivel módulo — misma salvedad
de SSR que `setLocale()` (ver [i18n](./i18n.md)): no llames `setDefaultTimezone()` desde dentro
de un proceso de servidor concurrente; seteala una vez al arrancar, o pasá siempre
`options.timezone` explícitamente por llamada en un backend multi-tenant/multi-región.

## Hacia dónde seguir

- [Referencia de API: primitives](../../api/es/primitives.md#date) — la lista completa de
  métodos de `DateSchema` con firmas exactas.
- [i18n](./i18n.md) — el otro singleton a nivel módulo con la misma salvedad de SSR.
