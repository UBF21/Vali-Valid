import { en } from './en';
import { es } from './es';
import { pt } from './pt';
import { fr } from './fr';
import { de } from './de';

export type Locale = 'en' | 'es' | 'pt' | 'fr' | 'de';

let _locale: Locale = 'en';

const messages: Record<Locale, Record<string, string | ((...args: any[]) => string)>> = { en, es, pt, fr, de };

type MessageTable = Record<string, string | ((params?: Record<string, unknown>) => string)>;

// `messages` becomes mutable to support runtime registration (still only written to via these
// two functions below — never mutated directly elsewhere, keeping it effectively append-only).
const mutableMessages: Record<string, MessageTable> = { ...messages };

/**
 * Sets the global default locale for all ValiValid engine instances.
 * Individual engines can override this via `engine.setLocale()`.
 * @param locale - One of the supported locales: 'en', 'es', 'pt', 'fr', 'de'
 */
export function setLocale(locale: Locale): void {
    _locale = locale;
}

export function getLocale(): Locale {
    return _locale;
}

/**
 * Retrieves the error message for the given validation key in the active locale.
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

/** Registers a brand-new locale, falling back to 'en' for any key not present in `overrides`. */
export function addLocale(code: string, overrides: Partial<MessageTable>): void {
    mutableMessages[code] = { ...en, ...overrides } as MessageTable;
}

/** Partially overrides an existing (or new) locale's messages, keeping the rest intact. */
export function extendLocale(code: Locale | string, overrides: Partial<MessageTable>): void {
    mutableMessages[code] = { ...(mutableMessages[code] ?? en), ...overrides } as MessageTable;
}

const KNOWN_LOCALES = new Set(['en', 'es', 'pt', 'fr', 'de']);

/** Resolves a region-qualified code (e.g. "es-MX") down to a known base language, or "en". */
export function detectLocale(code: string): string {
    const base = code.split(/[-_]/)[0].toLowerCase();
    return mutableMessages[base] || KNOWN_LOCALES.has(base) ? base : 'en';
}
