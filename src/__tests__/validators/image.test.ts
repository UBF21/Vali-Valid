import { describe, it, expect } from 'vitest';
import { parsePng, parseGif, parseBmp, parseJpeg, parseWebp, parseSvg, getImageDimensions } from '../../validators/image';

// ---- fixture builders -----------------------------------------------------

function buildPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  buf.set(sig, 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false); // chunk length (IHDR is always 13 bytes)
  buf.set([0x49, 0x48, 0x44, 0x52], 12); // "IHDR"
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}

function buildGif(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(13);
  buf.set([...'GIF89a'].map((c) => c.charCodeAt(0)), 0);
  const view = new DataView(buf.buffer);
  view.setUint16(6, width, true);
  view.setUint16(8, height, true);
  return buf;
}

function buildBmp(width: number, height: number, negativeHeight = false): Uint8Array {
  const buf = new Uint8Array(26);
  buf[0] = 0x42; // 'B'
  buf[1] = 0x4d; // 'M'
  const view = new DataView(buf.buffer);
  view.setUint32(14, 40, true); // BITMAPINFOHEADER size
  view.setInt32(18, width, true);
  view.setInt32(22, negativeHeight ? -height : height, true);
  return buf;
}

function buildBmpCore(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(22);
  buf[0] = 0x42;
  buf[1] = 0x4d;
  const view = new DataView(buf.buffer);
  view.setUint32(14, 12, true); // BITMAPCOREHEADER size
  view.setUint16(18, width, true);
  view.setUint16(20, height, true);
  return buf;
}

function buildJpeg(width: number, height: number): Uint8Array {
  // SOI, then a dummy APP0 marker with a payload, then SOF0 with height/width, then EOI.
  const app0Payload = new Uint8Array(5).fill(0); // arbitrary bytes
  const app0Length = app0Payload.length + 2; // length field includes itself
  const sof0Payload = new Uint8Array([
    0x08, // precision
    (height >> 8) & 0xff,
    height & 0xff,
    (width >> 8) & 0xff,
    width & 0xff,
    0x01, // num components (not read by parser, padding to be realistic)
  ]);
  const sof0Length = sof0Payload.length + 2;

  const bytes: number[] = [0xff, 0xd8]; // SOI
  bytes.push(0xff, 0xe0, (app0Length >> 8) & 0xff, app0Length & 0xff, ...app0Payload);
  bytes.push(0xff, 0xc0, (sof0Length >> 8) & 0xff, sof0Length & 0xff, ...sof0Payload);
  bytes.push(0xff, 0xd9); // EOI
  return new Uint8Array(bytes);
}

function buildWebpVp8(width: number, height: number): Uint8Array {
  // RIFF header (12) + "VP8 " fourcc(4) + chunk size(4) + frame tag(3) + sync code(3) + w(2) + h(2)
  const chunkData = new Uint8Array(10);
  chunkData.set([0x00, 0x00, 0x00], 0); // frame tag (not read by parser)
  chunkData.set([0x9d, 0x01, 0x2a], 3); // VP8 sync code
  const dv = new DataView(chunkData.buffer);
  dv.setUint16(6, width & 0x3fff, true);
  dv.setUint16(8, height & 0x3fff, true);

  const riffSize = 4 + (4 + 4 + chunkData.length); // "WEBP" + chunk header + chunk data
  const buf = new Uint8Array(20 + chunkData.length);
  buf.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  new DataView(buf.buffer).setUint32(4, riffSize, true);
  buf.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
  buf.set([...'VP8 '].map((c) => c.charCodeAt(0)), 12);
  new DataView(buf.buffer).setUint32(16, chunkData.length, true);
  buf.set(chunkData, 20);
  return buf;
}

function buildWebpVp8l(width: number, height: number): Uint8Array {
  const packed = ((width - 1) & 0x3fff) | (((height - 1) & 0x3fff) << 14);
  const chunkData = new Uint8Array(5);
  chunkData[0] = 0x2f;
  new DataView(chunkData.buffer).setUint32(1, packed, true);

  const buf = new Uint8Array(20 + chunkData.length);
  buf.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  new DataView(buf.buffer).setUint32(4, 12 + chunkData.length, true);
  buf.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
  buf.set([...'VP8L'].map((c) => c.charCodeAt(0)), 12);
  new DataView(buf.buffer).setUint32(16, chunkData.length, true);
  buf.set(chunkData, 20);
  return buf;
}

function buildWebpVp8x(width: number, height: number): Uint8Array {
  const chunkData = new Uint8Array(10);
  // byte 0: flags, bytes 1-3: reserved, bytes 4-6: width-1 (24-bit LE), bytes 7-9: height-1 (24-bit LE)
  const w = width - 1;
  const h = height - 1;
  chunkData[4] = w & 0xff;
  chunkData[5] = (w >> 8) & 0xff;
  chunkData[6] = (w >> 16) & 0xff;
  chunkData[7] = h & 0xff;
  chunkData[8] = (h >> 8) & 0xff;
  chunkData[9] = (h >> 16) & 0xff;

  const buf = new Uint8Array(20 + chunkData.length);
  buf.set([...'RIFF'].map((c) => c.charCodeAt(0)), 0);
  new DataView(buf.buffer).setUint32(4, 12 + chunkData.length, true);
  buf.set([...'WEBP'].map((c) => c.charCodeAt(0)), 8);
  buf.set([...'VP8X'].map((c) => c.charCodeAt(0)), 12);
  new DataView(buf.buffer).setUint32(16, chunkData.length, true);
  buf.set(chunkData, 20);
  return buf;
}

function buildSvg(markup: string): Uint8Array {
  return new TextEncoder().encode(markup);
}

// ---- tests ------------------------------------------------------------------

describe('parsePng', () => {
  it('extracts width/height from a minimal valid PNG', () => {
    expect(parsePng(buildPng(32, 64))).toEqual({ width: 32, height: 64 });
  });
  it('returns null for non-PNG bytes', () => {
    expect(parsePng(buildGif(10, 10))).toBeNull();
  });
  it('returns null when the 8-byte signature is long enough but one byte mismatches', () => {
    const buf = buildPng(1, 2);
    buf[3] = 0x00; // signature byte 3 should be 0x47 ('G')
    expect(parsePng(buf)).toBeNull();
  });
});

describe('parseGif', () => {
  it('extracts width/height from a minimal valid GIF', () => {
    expect(parseGif(buildGif(10, 20))).toEqual({ width: 10, height: 20 });
  });
  it('accepts the GIF87a variant too', () => {
    const buf = buildGif(5, 6);
    buf.set([...'GIF87a'].map((c) => c.charCodeAt(0)), 0);
    expect(parseGif(buf)).toEqual({ width: 5, height: 6 });
  });
  it('returns null for non-GIF bytes', () => {
    expect(parseGif(buildPng(10, 10))).toBeNull();
  });
});

describe('parseBmp', () => {
  it('extracts width/height from a minimal BITMAPINFOHEADER BMP', () => {
    expect(parseBmp(buildBmp(100, 50))).toEqual({ width: 100, height: 50 });
  });
  it('takes the absolute value of a negative (top-down) height', () => {
    expect(parseBmp(buildBmp(100, 50, true))).toEqual({ width: 100, height: 50 });
  });
  it('extracts width/height from an old BITMAPCOREHEADER BMP', () => {
    expect(parseBmp(buildBmpCore(40, 30))).toEqual({ width: 40, height: 30 });
  });
  it('returns null for non-BMP bytes', () => {
    expect(parseBmp(buildPng(10, 10))).toBeNull();
  });
  it('returns null for a BITMAPCOREHEADER BMP truncated before the width/height fields', () => {
    const buf = new Uint8Array(20); // headerSize === 12 branch needs >= 22 bytes total
    buf[0] = 0x42;
    buf[1] = 0x4d;
    new DataView(buf.buffer).setUint32(14, 12, true);
    expect(parseBmp(buf)).toBeNull();
  });
  it('returns null for a non-core-header BMP truncated before the width/height fields', () => {
    const buf = new Uint8Array(20); // headerSize !== 12 branch needs >= 26 bytes total
    buf[0] = 0x42;
    buf[1] = 0x4d;
    new DataView(buf.buffer).setUint32(14, 40, true);
    expect(parseBmp(buf)).toBeNull();
  });
});

describe('parseJpeg', () => {
  it('extracts width/height from a minimal JPEG with SOF0', () => {
    expect(parseJpeg(buildJpeg(800, 600))).toEqual({ width: 800, height: 600 });
  });
  it('returns null for non-JPEG bytes', () => {
    expect(parseJpeg(buildPng(10, 10))).toBeNull();
  });
  it('returns null when the marker stream never contains a SOF marker', () => {
    // SOI + a single APP0 marker with no payload, then nothing else — the scan runs off the end.
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02]);
    expect(parseJpeg(bytes)).toBeNull();
  });
  it('returns null when a marker byte is malformed mid-stream (missing 0xFF prefix)', () => {
    // SOI, then an APP0 marker (length=2, no payload) that advances straight into a non-0xFF byte.
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x02, 0x00, 0x00]);
    expect(parseJpeg(bytes)).toBeNull();
  });
  it('returns null when a marker is found but its length field would run past the scan limit', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
    expect(parseJpeg(bytes)).toBeNull();
  });
  it('returns null when a SOF marker is found but there are not enough bytes left for width/height', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x08, 0x08]);
    expect(parseJpeg(bytes)).toBeNull();
  });
  it('skips over no-payload markers (e.g. RST) before reaching the SOF marker', () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xd0, 0xff, 0xc0, 0x00, 0x08, 0x08, 0x02, 0x58, 0x01, 0xf4]);
    // height = 0x0258 (600), width = 0x01f4 (500)
    expect(parseJpeg(bytes)).toEqual({ width: 500, height: 600 });
  });
});

describe('parseWebp', () => {
  it('extracts width/height from a VP8 (lossy) WEBP', () => {
    expect(parseWebp(buildWebpVp8(320, 240))).toEqual({ width: 320, height: 240 });
  });
  it('extracts width/height from a VP8L (lossless) WEBP', () => {
    expect(parseWebp(buildWebpVp8l(1, 1))).toEqual({ width: 1, height: 1 });
    expect(parseWebp(buildWebpVp8l(400, 300))).toEqual({ width: 400, height: 300 });
  });
  it('extracts width/height from a VP8X (extended) WEBP', () => {
    expect(parseWebp(buildWebpVp8x(1000, 2000))).toEqual({ width: 1000, height: 2000 });
  });
  it('returns null for non-WEBP bytes', () => {
    expect(parseWebp(buildPng(10, 10))).toBeNull();
  });
  it('returns null for a RIFF/WEBP container with an unrecognized sub-chunk FourCC', () => {
    const buf = buildWebpVp8(100, 100);
    buf.set([...'ANIM'].map((c) => c.charCodeAt(0)), 12);
    expect(parseWebp(buf)).toBeNull();
  });
  it('returns null for a VP8 chunk truncated before the sync code/dimensions', () => {
    const buf = buildWebpVp8(100, 100).slice(0, 25);
    expect(parseWebp(buf)).toBeNull();
  });
  it('returns null for a VP8 chunk with a corrupted sync code', () => {
    const buf = buildWebpVp8(100, 100);
    buf[23] = 0x00; // sync code should be 0x9d 0x01 0x2a at offset 23-25
    expect(parseWebp(buf)).toBeNull();
  });
  it('returns null for a VP8L chunk truncated before the bitstream', () => {
    const buf = buildWebpVp8l(10, 10).slice(0, 22);
    expect(parseWebp(buf)).toBeNull();
  });
  it('returns null for a VP8L chunk with a corrupted signature byte', () => {
    const buf = buildWebpVp8l(10, 10);
    buf[20] = 0x00; // signature should be 0x2f at offset 20
    expect(parseWebp(buf)).toBeNull();
  });
  it('returns null for a VP8X chunk truncated before the dimensions', () => {
    const buf = buildWebpVp8x(10, 10).slice(0, 25);
    expect(parseWebp(buf)).toBeNull();
  });
});

describe('parseSvg', () => {
  it('extracts width/height from explicit attributes', () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="120px" height="80"><rect/></svg>';
    expect(parseSvg(buildSvg(svg))).toEqual({ width: 120, height: 80 });
  });
  it('falls back to viewBox when width/height attributes are absent', () => {
    const svg = '<svg viewBox="0 0 300 150"><rect/></svg>';
    expect(parseSvg(buildSvg(svg))).toEqual({ width: 300, height: 150 });
  });
  it('returns null when neither width/height nor viewBox is present', () => {
    const svg = '<svg><rect/></svg>';
    expect(parseSvg(buildSvg(svg))).toBeNull();
  });
  it('returns null for non-SVG bytes', () => {
    expect(parseSvg(buildPng(10, 10))).toBeNull();
  });
  it('falls back to scanning the whole text when the opening <svg> tag never closes', () => {
    // No closing `>` on the <svg ...> tag, so the tag-matching regex fails to match and the
    // width/height lookup falls back to scanning the raw decoded text instead.
    const svg = '<svg width="10" height="20"';
    expect(parseSvg(buildSvg(svg))).toEqual({ width: 10, height: 20 });
  });
});

describe('getImageDimensions', () => {
  function fileFrom(bytes: Uint8Array) {
    return { size: bytes.length, type: 'application/octet-stream', arrayBuffer: async () => bytes.buffer.slice(0) };
  }

  it('dispatches to the right parser for each format', async () => {
    expect(await getImageDimensions(fileFrom(buildPng(1, 2)))).toEqual({ width: 1, height: 2 });
    expect(await getImageDimensions(fileFrom(buildGif(3, 4)))).toEqual({ width: 3, height: 4 });
    expect(await getImageDimensions(fileFrom(buildJpeg(5, 6)))).toEqual({ width: 5, height: 6 });
  });

  it('returns null when the format cannot be determined', async () => {
    expect(await getImageDimensions(fileFrom(new Uint8Array([1, 2, 3, 4])))).toBeNull();
  });

  it('returns null (does not reject) when file.arrayBuffer() rejects', async () => {
    const file = {
      size: 10,
      type: 'image/png',
      arrayBuffer: () => Promise.reject(new Error('NotReadableError')),
    };
    await expect(getImageDimensions(file)).resolves.toBeNull();
  });
});
