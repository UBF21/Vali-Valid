# Dates and timezones

`vv.date()` validates `Date` instances — both a non-`Date` input and an invalid `Date` (e.g.
`new Date('bad')`, which has `NaN` as its time) are rejected at the type-check stage, before any
chained check runs.

## Every date validator

Checks that compare absolute instants — no timezone involved:

| Method | Fails unless... |
|---|---|
| `.minDate(min, msg?)` | `value >= min` (inclusive) |
| `.maxDate(max, msg?)` | `value <= max` (inclusive) |
| `.futureDate(msg?)` | `value` is strictly after `new Date()` at check time |
| `.pastDate(msg?)` | `value` is strictly before `new Date()` at check time |
| `.dateAfter(ref, msg?)` | `value > ref` (strictly after — exclusive) |
| `.dateBefore(ref, msg?)` | `value < ref` (strictly before — exclusive) |
| `.dateBetween(from, to, msg?)` | `from <= value <= to` (inclusive both ends) |
| `.withinNext(ms, msg?)` | `value` is strictly in the future, no more than `ms` ms from now |
| `.withinLast(ms, msg?)` | `value` is strictly in the past, no more than `ms` ms ago |

Checks that are **calendar-aware** — they ask "what calendar date/weekday is this, in a given
timezone?" rather than just comparing raw instants, and accept a 3rd `options: { timezone?:
string }` argument:

| Method | Fails unless... |
|---|---|
| `.minAge(years, msg?, options?)` | `value` (a birthdate) is at least `years` years ago |
| `.maxAge(years, msg?, options?)` | `value` (a birthdate) is at most `years` years ago |
| `.isWeekday(msg?, options?)` | `value` falls on Monday–Friday |
| `.isWeekend(msg?, options?)` | `value` falls on Saturday or Sunday |
| `.isToday(msg?, options?)` | `value` falls on today's calendar date |

```ts
const BirthdateSchema = vv.date().minAge(18).maxAge(120);
const EventSchema = vv.date().isWeekday().futureDate();
```

## `options.timezone` — an IANA string, per call

Every calendar-aware check accepts `{ timezone: 'America/Lima' }` (any IANA zone name) to control
which timezone "today"/"this weekday"/"this many years ago" is evaluated in:

```ts
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' });
vv.date().minAge(21, 'Must be 21+', { timezone: 'America/New_York' });
```

An invalid timezone string (e.g. `'Not/A/Zone'`) fails with a dedicated
`invalid_check_configuration` issue naming the real underlying error, instead of silently
misbehaving or crashing the parse call.

## Resolution order

If `options.timezone` is omitted for a given call, resolution falls back in this order:

1. The per-call `options.timezone` argument, if given.
2. The process-wide default set via `vv.setDefaultTimezone(tz)`.
3. The JS runtime's own local timezone (whatever `Intl`/`Date` resolve to with no explicit zone).

```ts
import { vv } from 'vali-valid';

vv.setDefaultTimezone('America/Lima'); // 2. applies to every calendar-aware check from here on,
                                        //    unless overridden per call

vv.date().isWeekday();                                    // uses 'America/Lima' (step 2)
vv.date().isWeekday(undefined, { timezone: 'Europe/Madrid' }); // overrides to Madrid (step 1)

vv.setDefaultTimezone(undefined);      // clears back to step 3 (runtime local time)
vv.getDefaultTimezone();               // reads the current global default
```

`setDefaultTimezone()`/`getDefaultTimezone()` mutate a module-level singleton — same SSR caveat
as `setLocale()` (see [i18n](./i18n.md)): don't call `setDefaultTimezone()` from inside a
concurrent-request server process; set it once at startup, or always pass `options.timezone`
explicitly per call in a multi-tenant/multi-region backend.

## Where to go next

- [API reference: primitives](../../api/en/primitives.md#date) — `DateSchema`'s full method
  list with exact signatures.
- [i18n](./i18n.md) — the other module-level singleton with the same SSR caveat.
