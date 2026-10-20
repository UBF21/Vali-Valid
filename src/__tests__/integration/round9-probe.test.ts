import { describe, it, expect } from 'vitest';
import { FormController } from '../../form/controller';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import {
  parsePng,
  parseGif,
  parseBmp,
  parseJpeg,
  parseWebp,
  parseSvg,
  getImageDimensions,
} from '../../validators/image';
import { getMessageForLocale, addLocale, SUPPORTED_LOCALES } from '../../i18n';

describe('round9 probe', () => {
  it('item1: async is predicate + validateFieldAsync spread, field under test is the .when() field', async () => {
    const schema = object({
      password: string(),
      confirmPassword: string().when('password', {
        is: async (pw: unknown) => {
          await new Promise((r) => setTimeout(r, 5));
          return typeof pw === 'string' && pw.length > 0;
        },
        then: string().refine(async (v) => {
          await new Promise((r) => setTimeout(r, 5));
          return v === 'secret';
        }, 'must match password'),
        otherwise: string(),
      }),
    });
    const fc = new FormController(schema);
    // password set, confirmPassword wrong -> should fail with 'must match password'
    const r1 = await fc.validateFieldAsync('confirmPassword', 'wrong', { password: 'secret', confirmPassword: 'old' });
    console.log('r1', r1);
    const r2 = await fc.validateFieldAsync('confirmPassword', 'secret', { password: 'secret', confirmPassword: 'old' });
    console.log('r2', r2);
    // password empty -> otherwise branch, any string ok
    const r3 = await fc.validateFieldAsync('confirmPassword', 'anything', { password: '', confirmPassword: 'old' });
    console.log('r3', r3);
    expect(r1).toEqual(['must match password']);
    expect(r2).toBeNull();
    expect(r3).toBeNull();
  });

  it('item1b: field under test is the WATCHED field (password), confirmPassword in allData', async () => {
    const schema = object({
      password: string(),
      confirmPassword: string().when('password', {
        is: async (pw: unknown) => {
          await new Promise((r) => setTimeout(r, 5));
          return typeof pw === 'string' && pw.length > 0;
        },
        then: string().refine(async (v) => {
          await new Promise((r) => setTimeout(r, 5));
          return v === 'secret';
        }, 'must match password'),
        otherwise: string(),
      }),
    });
    const fc = new FormController(schema);
    // Validating the 'password' field itself while confirmPassword in allData mismatches
    const r = await fc.validateFieldAsync('password', 'secret', { password: 'old', confirmPassword: 'wrong' });
    console.log('r password field', r);
    // fieldIssues filters path[0] === 'password' -- the confirmPassword error (if any) should be invisible here
    expect(r).toBeNull();
  });

  it('item2: validateAllAsync + validateFieldAsync back-to-back, different resolve speeds', async () => {
    const schema = object({
      name: string().refine(async (v) => {
        await new Promise((r) => setTimeout(r, Math.random() * 10));
        return v.length > 2;
      }, 'too short'),
    });
    const fc = new FormController(schema);
    const p1 = fc.validateFieldAsync('name', 'ab', { name: 'ab' });
    const p2 = fc.validateAllAsync({ name: 'abcdef' });
    const [r1, r2] = await Promise.all([p1, p2]);
    console.log('item2', r1, r2);
    expect(r1).toEqual(['too short']);
    expect(r2.success).toBe(true);
  });

  it('item4: two validateFieldAsync calls same field different values, first slower', async () => {
    const schema = object({
      value: string().refine(async (v) => {
        const delay = v === 'first' ? 50 : 5;
        await new Promise((r) => setTimeout(r, delay));
        return v === 'ok';
      }, 'bad'),
    });
    const fc = new FormController(schema);
    const p1 = fc.validateFieldAsync('value', 'first', { value: 'first' }); // slow, should fail (not 'ok')
    const p2 = fc.validateFieldAsync('value', 'ok', { value: 'ok' }); // fast, should pass
    const [r1, r2] = await Promise.all([p1, p2]);
    console.log('item4', r1, r2);
    expect(r1).toEqual(['bad']);
    expect(r2).toBeNull();
  });

  it('item3: fieldIssues identical for safeParse vs safeParseAsync shape', async () => {
    const schema = object({
      name: string().min(3),
    });
    const fc = new FormController(schema);
    const syncResult = fc.validateField('name', 'ab', { name: 'ab' });
    const asyncSchema = object({
      name: string().min(3).refine(async () => true),
    });
    const fc2 = new FormController(asyncSchema);
    const asyncResult = await fc2.validateFieldAsync('name', 'ab', { name: 'ab' });
    console.log('item3', syncResult, asyncResult);
    expect(syncResult).toEqual(asyncResult);
  });
});

describe('round9 probe part2', () => {
  it('validateFieldAsync propagates a thrown error from an async refine (does not swallow)', async () => {
    const schema = object({
      name: string().refine(async () => {
        throw new Error('boom-field');
      }),
    });
    const fc = new FormController(schema);
    await expect(fc.validateFieldAsync('name', 'x', { name: 'x' })).rejects.toThrow('boom-field');
  });

  it('validateAllAsync propagates a thrown error from an async refine (does not swallow)', async () => {
    const schema = object({
      name: string().refine(async () => {
        throw new Error('boom-all');
      }),
    });
    const fc = new FormController(schema);
    await expect(fc.validateAllAsync({ name: 'x' })).rejects.toThrow('boom-all');
  });
});

describe('round9 part3 — binary image parser fuzz (truncated/malformed input never throws/hangs)', () => {
  const parsers = { parsePng, parseGif, parseBmp, parseJpeg, parseWebp, parseSvg };

  it('every parser returns null (never throws) on every truncated prefix of a valid signature', () => {
    const signatures: Record<string, number[]> = {
      png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      gif: [...'GIF89a'].map((c) => c.charCodeAt(0)),
      bmp: [0x42, 0x4d],
      jpeg: [0xff, 0xd8, 0xff, 0xc0],
      webp: [...'RIFF'].map((c) => c.charCodeAt(0)),
    };
    for (const sig of Object.values(signatures)) {
      for (let len = 0; len <= sig.length; len++) {
        const bytes = new Uint8Array(sig.slice(0, len));
        for (const parse of Object.values(parsers)) {
          expect(() => parse(bytes)).not.toThrow();
        }
      }
    }
  });

  it('every parser returns null (never throws) on 500 random byte arrays of random length 0-64', () => {
    for (let i = 0; i < 500; i++) {
      const len = Math.floor(Math.random() * 65);
      const bytes = new Uint8Array(len);
      for (let j = 0; j < len; j++) bytes[j] = Math.floor(Math.random() * 256);
      for (const parse of Object.values(parsers)) {
        expect(() => parse(bytes)).not.toThrow();
      }
    }
  });

  it('JPEG with a crafted length field that would read past the buffer end returns null, not a throw/hang', () => {
    // 0xFFD8 SOI, then a marker claiming a huge length that runs off the end of the buffer.
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff, 0x00]);
    expect(() => parseJpeg(bytes)).not.toThrow();
    expect(parseJpeg(bytes)).toBeNull();
  });

  it('BMP with a garbage headerSize still resolves without throwing (fixed-offset read, size unused for bounds)', () => {
    const bytes = new Uint8Array(26);
    bytes[0] = 0x42;
    bytes[1] = 0x4d;
    // headerSize at offset 14, LE uint32 — set to a nonsense huge value.
    bytes[14] = 0xff;
    bytes[15] = 0xff;
    bytes[16] = 0xff;
    bytes[17] = 0xff;
    expect(() => parseBmp(bytes)).not.toThrow();
  });

  it('SVG with invalid UTF-8 bytes does not throw (TextDecoder non-fatal by default)', () => {
    const bytes = new Uint8Array([0xff, 0xfe, 0x00, 0x80, 0x81]);
    expect(() => parseSvg(bytes)).not.toThrow();
    expect(parseSvg(bytes)).toBeNull();
  });

  it('getImageDimensions resolves to null (not a rejection) when arrayBuffer() itself rejects', async () => {
    const fakeFile = {
      size: 10,
      type: 'image/png',
      arrayBuffer: async () => {
        throw new Error('NotReadableError');
      },
    };
    await expect(getImageDimensions(fakeFile)).resolves.toBeNull();
  });
});

describe('round9 part3 — i18n confirming pass (fallback + concurrent-locale correctness)', () => {
  it('missing key in a non-English locale falls back to the English message, not the raw key', () => {
    addLocale('xx-test', {}); // empty overrides -> every key should fall back to 'en' already via addLocale's own spread
    const msg = getMessageForLocale('required', 'xx-test' as any);
    const enMsg = getMessageForLocale('required', 'en');
    expect(msg).toBe(enMsg);
    expect(msg).not.toBe('required');
  });

  it('getMessageForLocale is concurrency-safe: interleaved calls for different locales never cross-contaminate', async () => {
    const calls: Promise<{ locale: string; msg: string }>[] = [];
    for (const locale of SUPPORTED_LOCALES) {
      for (let i = 0; i < 20; i++) {
        calls.push(
          (async () => {
            await new Promise((r) => setTimeout(r, Math.random() * 5));
            return { locale, msg: getMessageForLocale('required', locale) };
          })()
        );
      }
    }
    const results = await Promise.all(calls);
    for (const locale of SUPPORTED_LOCALES) {
      const msgsForLocale = new Set(results.filter((r) => r.locale === locale).map((r) => r.msg));
      expect(msgsForLocale.size).toBe(1);
    }
  });
});
