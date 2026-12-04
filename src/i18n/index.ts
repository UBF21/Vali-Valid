import { en } from './en';
import { es } from './es';
import { pt } from './pt';
import { fr } from './fr';
import { de } from './de';

/** One of the 5 built-in locales — see `setLocale()`/`getLocale()`. A custom locale registered via
 * `addLocale()` is identified by its own string key, not this type (widen as needed at the call site). */
export type Locale = 'en' | 'es' | 'pt' | 'fr' | 'de';

let _locale: Locale = 'en';

const messages: Record<Locale, Record<string, string | ((...args: any[]) => string)>> = { en, es, pt, fr, de };

type MessageTable = Record<string, string | ((params?: Record<string, unknown>) => string)>;

// `messages` becomes mutable to support runtime registration (still only written to via these
// two functions below — never mutated directly elsewhere, keeping it effectively append-only).
const mutableMessages: Record<string, MessageTable> = { ...messages };

/**
 * Sets the global default locale (module-level singleton) used by `getMessage()` and by any
 * schema that doesn't request a locale explicitly.
 *
 * NOT SSR-SAFE: this mutates shared module state, so in a multi-request server process (SSR,
 * serverless with a warm container) calling it from one request can leak into a concurrent
 * request's error messages. For per-request/parse-time locale selection, pass the locale to
 * `getMessageForLocale()` instead of calling `setLocale()`.
 * @param locale - One of the supported locales: 'en', 'es', 'pt', 'fr', 'de'
 */
export function setLocale(locale: Locale): void {
    _locale = locale;
}

/** Reads the current global default locale set via `setLocale()` (default: `'en'`). */
export function getLocale(): Locale {
    return _locale;
}

/** Identity by default — returns `field` unchanged. */
let _displayNameResolver: (field: string) => string = (field) => field;

/**
 * Sets a global transform applied to a raw field name before it's interpolated into a message
 * template — e.g. `'startDate'` -> `'Start Date'`. Only affects checks that interpolate a SIBLING
 * field's name into their own message (today: `ObjectSchema.dateAfterField()`/`.dateBeforeField()`
 * — the field names used as a path/error key are never transformed, only the name shown inside
 * the message text itself). Same SSR caveat as `setLocale()`: this mutates shared module state,
 * so don't call it from inside a concurrent-request server process; set it once at startup.
 */
export function setDisplayNameResolver(resolver: (field: string) => string): void {
    _displayNameResolver = resolver;
}

/** Reads the current global display-name resolver set via `setDisplayNameResolver()` (default:
 * identity — returns the field name unchanged). */
export function getDisplayNameResolver(): (field: string) => string {
    return _displayNameResolver;
}

/**
 * Retrieves the error message for the given validation key in the global default locale (the
 * one set via `setLocale()`). Same SSR caveat as `setLocale()` applies — prefer
 * `getMessageForLocale()` when the locale must vary per request/parse call.
 * @param key - Message key (e.g. 'required', 'email', 'minLength')
 * @param params - Optional named params passed to the message function (e.g. { min: 3 })
 * @returns Formatted error message string
 */
export function getMessage(key: string, params?: Record<string, unknown>): string {
    const localeMessages = mutableMessages[_locale];
    const msg = localeMessages[key];
    if (typeof msg === 'function') return (msg as (p?: Record<string, unknown>) => string)(params);
    if (typeof msg === 'string') return msg;
    // Fallback to English
    const enMsg = en[key];
    if (typeof enMsg === 'function') return (enMsg as (p?: Record<string, unknown>) => string)(params);
    if (typeof enMsg === 'string') return enMsg;
    return key;
}

/**
 * Retrieves the error message for the given key in a SPECIFIC locale,
 * without touching the global singleton. Safe for SSR/per-request usage.
 * @param key - Message key (e.g. 'required', 'email', 'minLength')
 * @param locale - The locale to use
 * @param params - Optional named params passed to the message function
 * @returns Formatted error message string
 */
export function getMessageForLocale(key: string, locale: Locale, params?: Record<string, unknown>): string {
    const localeMessages = mutableMessages[locale] ?? mutableMessages['en'];
    const msg = (localeMessages as Record<string, string | ((p?: Record<string, unknown>) => string)>)[key];
    if (typeof msg === 'function') return msg(params);
    if (typeof msg === 'string') return msg;
    // Fallback to English
    const enMsg = en[key];
    if (typeof enMsg === 'function') return (enMsg as (p?: Record<string, unknown>) => string)(params);
    if (typeof enMsg === 'string') return enMsg;
    return key;
}

/** Read-only array of all supported locale codes. */
export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'es', 'pt', 'fr', 'de'] as const;

// Keys that would set `mutableMessages`'s own prototype instead of adding an own property
// (`mutableMessages['__proto__'] = ...` resolves to `Object.prototype`, not a new entry). Thrown
// on here (unlike the silent-drop treatment for untrusted data keys elsewhere) because a locale
// `code` is developer-supplied at call time, not untrusted end-user input — see post-ship audit
// fix 6.
const UNSAFE_LOCALE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function assertSafeLocaleCode(code: string): void {
    if (UNSAFE_LOCALE_KEYS.has(code)) {
        throw new Error(`[vali-valid] "${code}" is not a valid locale code.`);
    }
}

/** Registers a brand-new locale, falling back to 'en' for any key not present in `overrides`. */
export function addLocale(code: string, overrides: Partial<MessageTable>): void {
    assertSafeLocaleCode(code);
    mutableMessages[code] = { ...en, ...overrides } as MessageTable;
}

/** Partially overrides an existing (or new) locale's messages, keeping the rest intact. */
export function extendLocale(code: Locale | string, overrides: Partial<MessageTable>): void {
    assertSafeLocaleCode(code);
    mutableMessages[code] = { ...(mutableMessages[code] ?? en), ...overrides } as MessageTable;
}

/** Resolves a region-qualified code (e.g. "es-MX") down to a known base language, or "en". */
export function detectLocale(code: string): string {
    const base = code.split(/[-_]/)[0].toLowerCase();
    return mutableMessages[base] ? base : 'en';
}
