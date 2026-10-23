/** Identity default — `undefined` means "use the JS runtime's own local timezone" (`Date`'s
 * native getters), exactly the pre-v4.7.1 behavior of every calendar-aware date check. */
let _defaultTimezone: string | undefined;

/**
 * Sets a global default IANA timezone (e.g. `'America/Lima'`, `'UTC'`) used by every
 * calendar-aware date check (`isToday()`, `isWeekday()`, `isWeekend()`, `minAge()`, `maxAge()`)
 * that isn't given its own `{ timezone }` override. `dateBetween()`/`withinNext()`/`withinLast()`
 * compare absolute instants, not calendar days, so a timezone never changes their result.
 *
 * NOT SSR-SAFE: same caveat as `setLocale()`/`setDisplayNameResolver()` — this mutates shared
 * module state, so a multi-request server process (SSR, serverless with a warm container)
 * calling it from one request can leak into a concurrent request. For per-call timezone
 * selection, pass `{ timezone }` directly to the check instead.
 */
export function setDefaultTimezone(timezone: string | undefined): void {
  _defaultTimezone = timezone;
}

/** Reads the current global default timezone set via `setDefaultTimezone()` (default:
 * `undefined` — the JS runtime's own local timezone). */
export function getDefaultTimezone(): string | undefined {
  return _defaultTimezone;
}
