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
});
