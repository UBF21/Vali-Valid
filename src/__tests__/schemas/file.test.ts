import { describe, it, expect } from 'vitest';
import { file } from '../../schemas/file';

function makeFile(size: number, type: string) {
  return { size, type, arrayBuffer: async () => new ArrayBuffer(0) };
}

describe('FileSchema', () => {
  it('accepts a valid plain-object FileLike within constraints', () => {
    const f = makeFile(50000, 'image/png');
    const result = file().maxSize(100000).minSize(1000).mimeType(['image/png', 'image/jpeg']).safeParse(f);
    expect(result.success).toBe(true);
  });

  it('rejects a file exceeding maxSize', () => {
    const f = makeFile(50000, 'image/png');
    const result = file().maxSize(100).safeParse(f);
    expect(result.success).toBe(false);
  });

  it('rejects a file below minSize', () => {
    const f = makeFile(50000, 'image/png');
    const result = file().minSize(100000).safeParse(f);
    expect(result.success).toBe(false);
  });

  it('rejects a mime type not in the allowed list', () => {
    const f = makeFile(1000, 'image/gif');
    const result = file().mimeType(['image/png']).safeParse(f);
    expect(result.success).toBe(false);
  });

  it('accepts a mime type matching a wildcard pattern', () => {
    const f = makeFile(1000, 'image/png');
    const result = file().mimeType(['image/*']).safeParse(f);
    expect(result.success).toBe(true);
  });

  it('rejects non-file-like inputs with invalid_type', () => {
    for (const input of ['a string', 42, { size: 10, type: 'image/png' } /* missing arrayBuffer */]) {
      const result = file().safeParse(input);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].code).toBe('invalid_type');
      }
    }
  });

  // Node 20+ exposes a global `File`; this environment's Node version is checked below so the
  // suite doesn't fail if it ever runs under an older Node without a global File.
  if (typeof File !== 'undefined') {
    it('accepts a real browser-style File instance', () => {
      const realFile = new File(['hello'], 'test.png', { type: 'image/png' });
      const result = file().maxSize(1000).mimeType(['image/png']).safeParse(realFile);
      expect(result.success).toBe(true);
    });
  }
});
