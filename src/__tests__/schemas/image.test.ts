import { describe, it, expect } from 'vitest';
import { image } from '../../schemas/image';

function buildPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

function makeImageFile(bytes: Uint8Array, type = 'image/png') {
  return { size: bytes.length, type, arrayBuffer: async () => bytes.buffer.slice(0) };
}

describe('ImageSchema', () => {
  it('accepts a file within minDimensions', async () => {
    const f = makeImageFile(buildPng(200, 100));
    const result = await image().minDimensions(100, 50).safeParseAsync(f);
    expect(result.success).toBe(true);
  });

  it('rejects a file below minDimensions', async () => {
    const f = makeImageFile(buildPng(10, 10));
    const result = await image().minDimensions(100, 50).safeParseAsync(f);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('imageMinDimensions');
  });

  it('accepts a file within maxDimensions', async () => {
    const f = makeImageFile(buildPng(50, 50));
    const result = await image().maxDimensions(100, 100).safeParseAsync(f);
    expect(result.success).toBe(true);
  });

  it('rejects a file exceeding maxDimensions', async () => {
    const f = makeImageFile(buildPng(500, 500));
    const result = await image().maxDimensions(100, 100).safeParseAsync(f);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('imageMaxDimensions');
  });

  it('accepts a file matching exact dimensions', async () => {
    const f = makeImageFile(buildPng(64, 64));
    const result = await image().dimensions(64, 64).safeParseAsync(f);
    expect(result.success).toBe(true);
  });

  it('rejects a file not matching exact dimensions', async () => {
    const f = makeImageFile(buildPng(64, 65));
    const result = await image().dimensions(64, 64).safeParseAsync(f);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('fileDimensions');
  });

  it('accepts a file within aspect ratio tolerance', async () => {
    const f = makeImageFile(buildPng(1920, 1080)); // 16:9
    const result = await image().aspectRatio(16, 9).safeParseAsync(f);
    expect(result.success).toBe(true);
  });

  it('rejects a file outside aspect ratio tolerance', async () => {
    const f = makeImageFile(buildPng(1000, 1000)); // 1:1, not 16:9
    const result = await image().aspectRatio(16, 9).safeParseAsync(f);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('imageAspectRatio');
  });

  it('reports unknownImageFormat when the format cannot be determined', async () => {
    const f = makeImageFile(new Uint8Array([1, 2, 3, 4]), 'application/octet-stream');
    const result = await image().minDimensions(1, 1).safeParseAsync(f);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].code).toBe('unknownImageFormat');
  });

  it('still enforces the inherited FileSchema checks (e.g. maxSize)', async () => {
    const f = makeImageFile(buildPng(10, 10));
    const result = await image().maxSize(1).minDimensions(1, 1).safeParseAsync(f);
    expect(result.success).toBe(false);
  });

  it('throws from safeParse() (sync) because minDimensions is an async check', () => {
    const f = makeImageFile(buildPng(10, 10));
    expect(() => image().minDimensions(1, 1).safeParse(f)).toThrow();
  });

  it('resolves to a validation failure (does not reject) when arrayBuffer() rejects', async () => {
    const f = {
      size: 100,
      type: 'image/png',
      arrayBuffer: () => Promise.reject(new Error('NotReadableError: file no longer accessible')),
    };
    await expect(image().minDimensions(100, 100).safeParseAsync(f)).resolves.toMatchObject({
      success: false,
    });
  });

  it('works through .optional() with a dimension check on the async path', async () => {
    const undefinedResult = await image().minDimensions(100, 100).optional().safeParseAsync(undefined);
    expect(undefinedResult.success).toBe(true);

    const f = makeImageFile(buildPng(200, 100));
    const definedResult = await image().minDimensions(100, 50).optional().safeParseAsync(f);
    expect(definedResult.success).toBe(true);
  });
});
