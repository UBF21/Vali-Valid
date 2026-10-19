import { describe, it, expect } from 'vitest';
import { addLocale, extendLocale, detectLocale, getMessageForLocale, setLocale, getMessage } from '../../i18n/index';

describe('addLocale/extendLocale/detectLocale', () => {
  it('addLocale() registers a new locale that falls back to "en" for missing keys', () => {
    addLocale('ca', { required: 'Camp obligatori.' });
    expect(getMessageForLocale('required', 'ca' as any)).toBe('Camp obligatori.');
    expect(getMessageForLocale('email', 'ca' as any)).toBe('Does not have email format.'); // falls back to en
  });

  it('extendLocale() partially overrides an existing locale', () => {
    extendLocale('es', { required: 'Campo vacío personalizado.' });
    expect(getMessageForLocale('required', 'es')).toBe('Campo vacío personalizado.');
    expect(getMessageForLocale('email', 'es')).not.toBe('Campo vacío personalizado.'); // unaffected
  });

  it('detectLocale() resolves region codes to the base language with en fallback', () => {
    expect(detectLocale('es-MX')).toBe('es');
    expect(detectLocale('xx-YY')).toBe('en');
    expect(detectLocale('fr')).toBe('fr');
  });

  it('parse-time locale override does not mutate the global default (SSR-safe)', () => {
    setLocale('en');
    expect(getMessage('required')).toBe('Required field.');
    expect(getMessageForLocale('required', 'es')).not.toBe('Required field.');
    expect(getMessage('required')).toBe('Required field.'); // still 'en' — unaffected by the call above
  });

  it('extendLocale() on a brand-new (not yet registered) code bases it on "en" rather than itself', () => {
    extendLocale('qq', { required: 'Custom required.' });
    expect(getMessageForLocale('required', 'qq' as any)).toBe('Custom required.');
    // Every key not explicitly overridden falls back to en's value, proving the base was en.
    expect(getMessageForLocale('email', 'qq' as any)).toBe('Does not have email format.');
  });

  it('getMessageForLocale() falls back to "en" messages for a locale code never registered', () => {
    expect(getMessageForLocale('required', 'zz-unregistered' as any)).toBe('Required field.');
  });

  it('getMessage()/getMessageForLocale() fall back to en when the active locale explicitly has no entry for a key', () => {
    // A function-valued key (minLength) and a string-valued key (required) explicitly unset on a
    // fresh locale — localeMessages[key] is `undefined` (not missing, not a string/function), so
    // getMessage()/getMessageForLocale() must fall through to en's value for each.
    addLocale('rr', { minLength: undefined as any, required: undefined as any });

    setLocale('rr' as any);
    expect(getMessage('minLength', { min: 3 })).toContain('3');
    expect(getMessage('required')).toBe('Required field.');
    setLocale('en');

    expect(getMessageForLocale('minLength', 'rr' as any, { min: 4 })).toContain('4');
    expect(getMessageForLocale('required', 'rr' as any)).toBe('Required field.');
  });
});
