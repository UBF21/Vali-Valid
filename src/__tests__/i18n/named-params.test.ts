import { describe, it, expect, afterEach } from 'vitest';
import { getMessage, getMessageForLocale, setLocale } from '../../i18n/index';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { object } from '../../schemas/object';
import { union } from '../../schemas/union';
import { literal } from '../../schemas/literal';
import { enumSchema } from '../../schemas/enum';

describe('i18n — named params', () => {
  it('getMessage() passes a params object, not positional args', () => {
    setLocale('en');
    expect(getMessage('minLength', { min: 3 })).toBe('The field must have at least 3 characters.');
  });

  it('getMessageForLocale() is SSR-safe (does not touch the global locale)', () => {
    setLocale('en');
    expect(getMessageForLocale('minLength', 'es', { min: 5 })).toContain('5');
    expect(getMessage('minLength', { min: 3 })).toContain('3'); // global 'en' untouched
  });

  it('string messages (no params) still work', () => {
    expect(getMessage('required')).toBe('Required field.');
  });
});

describe('i18n — end-to-end rendered messages via schema -> ctx.addIssue -> i18n (regression guard for [object Object])', () => {
  it('StringSchema.minLength() renders the real interpolated message, not [object Object]', () => {
    setLocale('en');
    const result = string().minLength(3).safeParse('ab');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The field must have at least 3 characters.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });

  it('StringSchema.maxLength() renders the real interpolated message', () => {
    setLocale('en');
    const result = string().maxLength(2).safeParse('abcdef');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The field cannot be more than 2 characters.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });

  it('NumberSchema.numberRange() renders the real interpolated message with both bounds', () => {
    setLocale('en');
    const result = number().numberRange(10, 20).safeParse(5);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toBe('The value must be between 10 and 20.');
      expect(result.error.issues[0].message).not.toContain('[object Object]');
    }
  });
});

describe('i18n — structural/type-mismatch issues are localized too (regression: these used to bypass i18n entirely with hardcoded English)', () => {
  afterEach(() => setLocale('en'));

  it('StringSchema invalid_type is localized in es/de, not stuck in English', () => {
    setLocale('es');
    const esResult = string().safeParse(42);
    expect(esResult.success).toBe(false);
    if (!esResult.success) expect(esResult.error.issues[0].message).toBe('Se esperaba string, se recibió number.');

    setLocale('de');
    const deResult = string().safeParse(42);
    expect(deResult.success).toBe(false);
    if (!deResult.success) expect(deResult.error.issues[0].message).toBe('Erwartet string, erhalten number.');
  });

  it('NumberSchema invalid_type is localized in es', () => {
    setLocale('es');
    const result = number().safeParse('nope');
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('Se esperaba number, se recibió string.');
  });

  it('ObjectSchema invalid_type is localized in es', () => {
    setLocale('es');
    const result = object({ a: string() }).safeParse(null);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('Se esperaba object, se recibió null.');
  });

  it('ObjectSchema unrecognizedKeys (.strict()) is localized in es', () => {
    setLocale('es');
    const result = object({ a: string() }).strict().safeParse({ a: 'x', extra: 1 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('Clave(s) no reconocida(s): extra.');
  });

  it('UnionSchema fallback message is localized (regression: was a hardcoded Spanish string regardless of locale)', () => {
    setLocale('en');
    const enResult = union([string().uuid(), number().int()]).safeParse('nope');
    expect(enResult.success).toBe(false);
    if (!enResult.success) expect(enResult.error.issues[0].message).toBe('No variant matched the provided value.');

    setLocale('es');
    const esResult = union([string().uuid(), number().int()]).safeParse('nope');
    expect(esResult.success).toBe(false);
    if (!esResult.success) expect(esResult.error.issues[0].message).toBe('Ningún valor coincide con las variantes permitidas.');
  });

  it('LiteralSchema/EnumSchema mismatch messages are localized in es', () => {
    setLocale('es');
    const litResult = literal('admin').safeParse('user');
    expect(litResult.success).toBe(false);
    if (!litResult.success) expect(litResult.error.issues[0].message).toBe('Se esperaba el valor literal "admin".');

    const enumResult = enumSchema(['a', 'b'] as const).safeParse('c');
    expect(enumResult.success).toBe(false);
    if (!enumResult.success) expect(enumResult.error.issues[0].message).toBe('Se esperaba uno de: a, b.');
  });
});

describe('i18n — named-params migration for file/image/cross-field-date keys (previously deferred, now migrated)', () => {
  it('dateAfterField uses named { field } param', () => {
    expect(getMessageForLocale('dateAfterField', 'en', { field: 'startDate' })).toBe('Date must be after "startDate".');
    expect(getMessageForLocale('dateAfterField', 'es', { field: 'startDate' })).toBe('La fecha debe ser posterior a "startDate".');
  });

  it('dateBeforeField uses named { field } param', () => {
    expect(getMessageForLocale('dateBeforeField', 'en', { field: 'endDate' })).toBe('Date must be before "endDate".');
    expect(getMessageForLocale('dateBeforeField', 'es', { field: 'endDate' })).toBe('La fecha debe ser anterior a "endDate".');
  });

  it('fileDimensions uses named { width, height } params', () => {
    expect(getMessageForLocale('fileDimensions', 'en', { width: 800, height: 600 })).toBe('The file dimensions must be 800x600.');
    expect(getMessageForLocale('fileDimensions', 'es', { width: 800, height: 600 })).toBe('Las dimensiones del archivo deben ser 800x600.');
  });

  it('imageAspectRatio uses named { width, height } params', () => {
    expect(getMessageForLocale('imageAspectRatio', 'en', { width: 16, height: 9 })).toBe('The image aspect ratio must be 16:9.');
    expect(getMessageForLocale('imageAspectRatio', 'es', { width: 16, height: 9 })).toBe('La relación de aspecto de la imagen debe ser 16:9.');
  });

  it('imageMinDimensions uses named { width, height } optional params', () => {
    expect(getMessageForLocale('imageMinDimensions', 'en', { width: 100, height: 200 })).toBe('The image dimensions must be at least width >= 100px and height >= 200px.');
    expect(getMessageForLocale('imageMinDimensions', 'es', { width: 100, height: 200 })).toBe('Las dimensiones de la imagen deben ser al menos ancho >= 100px y alto >= 200px.');
  });

  it('imageMaxDimensions uses named { width, height } optional params', () => {
    expect(getMessageForLocale('imageMaxDimensions', 'en', { width: 100, height: 200 })).toBe('The image dimensions must be at most width <= 100px and height <= 200px.');
    expect(getMessageForLocale('imageMaxDimensions', 'es', { width: 100, height: 200 })).toBe('Las dimensiones de la imagen no deben superar ancho <= 100px y alto <= 200px.');
  });
});
