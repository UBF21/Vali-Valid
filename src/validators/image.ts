import type { FileLike } from '../schemas/file';

export interface ImageDimensions {
  width: number;
  height: number;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  let out = '';
  for (let i = 0; i < length; i++) out += String.fromCharCode(bytes[offset + i]);
  return out;
}

function dataViewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/** PNG: 8-byte signature, then the IHDR chunk — width/height are big-endian uint32 at offsets 16/20. */
export function parsePng(bytes: Uint8Array): ImageDimensions | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24) return null;
  for (let i = 0; i < sig.length; i++) if (bytes[i] !== sig[i]) return null;
  const view = dataViewOf(bytes);
  return { width: view.getUint32(16, false), height: view.getUint32(20, false) };
}

/** GIF: "GIF87a"/"GIF89a" signature, then width/height as little-endian uint16 at offsets 6/8. */
export function parseGif(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 10) return null;
  const sig = asciiAt(bytes, 0, 6);
  if (sig !== 'GIF87a' && sig !== 'GIF89a') return null;
  const view = dataViewOf(bytes);
  return { width: view.getUint16(6, true), height: view.getUint16(8, true) };
}

/** BMP: "BM" signature, DIB header at offset 14. BITMAPCOREHEADER (size 12) stores 2-byte LE
 * width/height at offsets 18/20; the common BITMAPINFOHEADER+ variants (size 40+) store signed
 * 4-byte LE width/height at offsets 18/22 — height may be negative (top-down row order). */
export function parseBmp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 18 || bytes[0] !== 0x42 || bytes[1] !== 0x4d) return null;
  const view = dataViewOf(bytes);
  const headerSize = view.getUint32(14, true);
  if (headerSize === 12) {
    if (bytes.length < 22) return null;
    return { width: view.getUint16(18, true), height: view.getUint16(20, true) };
  }
  if (bytes.length < 26) return null;
  return { width: view.getInt32(18, true), height: Math.abs(view.getInt32(22, true)) };
}

const JPEG_MAX_SCAN_BYTES = 1024 * 1024;
const JPEG_MAX_ITERATIONS = 10000;
const JPEG_NO_PAYLOAD_MARKERS = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8, 0xd9]);
const JPEG_SOF_EXCLUDED = new Set([0xc4, 0xc8, 0xcc]);

function isJpegSofMarker(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && !JPEG_SOF_EXCLUDED.has(marker);
}

interface JpegStep {
  /** Bytes to advance before the next iteration; irrelevant once `sof` is set. */
  advance: number;
  sof?: ImageDimensions;
}

/** Reads a single marker at `offset` and reports how to advance, or the SOF dimensions once found.
 * Returns `null` on a malformed stream (missing 0xFF prefix, or a length field running off the end). */
function stepJpegMarker(bytes: Uint8Array, view: DataView, offset: number, scanLimit: number): JpegStep | null {
  if (bytes[offset] !== 0xff) return null;
  const marker = bytes[offset + 1];
  if (JPEG_NO_PAYLOAD_MARKERS.has(marker)) return { advance: 2 };
  if (offset + 4 > scanLimit) return null;
  const length = view.getUint16(offset + 2, false);
  if (!isJpegSofMarker(marker)) return { advance: 2 + length };
  if (offset + 9 > bytes.length) return null;
  return { advance: 0, sof: { height: view.getUint16(offset + 5, false), width: view.getUint16(offset + 7, false) } };
}

/** JPEG: 0xFFD8 signature, then a marker stream — see `stepJpegMarker` for per-marker layout.
 * Scans up to `JPEG_MAX_SCAN_BYTES`/`JPEG_MAX_ITERATIONS` to avoid pathological input. */
export function parseJpeg(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  const view = dataViewOf(bytes);
  const scanLimit = Math.min(bytes.length, JPEG_MAX_SCAN_BYTES);
  let offset = 2;
  let iterations = 0;
  while (offset + 1 < scanLimit && iterations++ < JPEG_MAX_ITERATIONS) {
    const step = stepJpegMarker(bytes, view, offset, scanLimit);
    if (!step) return null;
    if (step.sof) return step.sof;
    offset += step.advance;
  }
  return null;
}

const WEBP_CHUNK_DATA_OFFSET = 20;

/** VP8 (lossy) chunk data: 3-byte frame tag, 3-byte sync code (0x9D 0x01 0x2A), then 14-bit width/height. */
function parseWebpVp8(bytes: Uint8Array, view: DataView): ImageDimensions | null {
  if (bytes.length < WEBP_CHUNK_DATA_OFFSET + 10) return null;
  const syncOffset = WEBP_CHUNK_DATA_OFFSET + 3;
  if (bytes[syncOffset] !== 0x9d || bytes[syncOffset + 1] !== 0x01 || bytes[syncOffset + 2] !== 0x2a) return null;
  const width = view.getUint16(syncOffset + 3, true) & 0x3fff;
  const height = view.getUint16(syncOffset + 5, true) & 0x3fff;
  return { width, height };
}

/** VP8L (lossless) chunk data: 1-byte signature 0x2F, then a 4-byte LE bitstream packing
 * (width-1)/(height-1) as 14 bits each. */
function parseWebpVp8l(bytes: Uint8Array, view: DataView): ImageDimensions | null {
  if (bytes.length < WEBP_CHUNK_DATA_OFFSET + 5) return null;
  if (bytes[WEBP_CHUNK_DATA_OFFSET] !== 0x2f) return null;
  const packed = view.getUint32(WEBP_CHUNK_DATA_OFFSET + 1, true);
  return { width: (packed & 0x3fff) + 1, height: ((packed >>> 14) & 0x3fff) + 1 };
}

/** VP8X (extended) chunk data: 1-byte flags, 3-byte reserved, then 24-bit LE (width-1) and
 * 24-bit LE (height-1). */
function parseWebpVp8x(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < WEBP_CHUNK_DATA_OFFSET + 10) return null;
  const o = WEBP_CHUNK_DATA_OFFSET;
  const w = bytes[o + 4] | (bytes[o + 5] << 8) | (bytes[o + 6] << 16);
  const h = bytes[o + 7] | (bytes[o + 8] << 8) | (bytes[o + 9] << 16);
  return { width: w + 1, height: h + 1 };
}

/** WEBP: "RIFF" + size + "WEBP" (12 bytes), then a sub-chunk FourCC(4) + size(4 LE) at offset 12,
 * chunk data starting at offset 20. Handles the 3 common sub-formats; anything else (or a failed
 * sanity check, e.g. the VP8 sync code not matching) returns null rather than guessing. */
export function parseWebp(bytes: Uint8Array): ImageDimensions | null {
  if (bytes.length < 20) return null;
  if (asciiAt(bytes, 0, 4) !== 'RIFF' || asciiAt(bytes, 8, 4) !== 'WEBP') return null;
  const view = dataViewOf(bytes);
  const fourCC = asciiAt(bytes, 12, 4);
  switch (fourCC) {
    case 'VP8 ':
      return parseWebpVp8(bytes, view);
    case 'VP8L':
      return parseWebpVp8l(bytes, view);
    case 'VP8X':
      return parseWebpVp8x(bytes);
    default:
      return null;
  }
}

/** SVG: not binary — decode as UTF-8 text, confirm a `<svg` root tag exists, then read
 * `width`/`height` attributes off the opening tag (stripping a trailing `px`), falling back to
 * `viewBox="minX minY width height"` when those attributes are absent (e.g. percentage-only or
 * viewBox-only SVGs). Returns null if none of these give a usable number — a documented
 * limitation, not a bug. */
export function parseSvg(bytes: Uint8Array): ImageDimensions | null {
  let text: string;
  try {
    text = new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
  if (!text.includes('<svg')) return null;

  const tagMatch = text.match(/<svg\b[^>]*>/i);
  const tag = tagMatch ? tagMatch[0] : text;

  const widthMatch = tag.match(/\bwidth="([\d.]+)(?:px)?"/i);
  const heightMatch = tag.match(/\bheight="([\d.]+)(?:px)?"/i);
  if (widthMatch && heightMatch) {
    return { width: Math.round(parseFloat(widthMatch[1])), height: Math.round(parseFloat(heightMatch[1])) };
  }

  const viewBoxMatch = tag.match(/\bviewBox="\s*[\d.-]+\s+[\d.-]+\s+([\d.]+)\s+([\d.]+)\s*"/i);
  if (viewBoxMatch) {
    return { width: Math.round(parseFloat(viewBoxMatch[1])), height: Math.round(parseFloat(viewBoxMatch[2])) };
  }

  return null;
}

/** Tries each format parser in turn against the file's bytes, returning the first match or `null`
 * if none recognize the format (also returned, rather than thrown, if `file.arrayBuffer()` itself
 * rejects — e.g. a browser `NotReadableError` when the underlying file became inaccessible after
 * being picked; callers treat `null` as "unknown format", which is the correct validation outcome
 * here too). */
export async function getImageDimensions(file: FileLike): Promise<ImageDimensions | null> {
  let buf: ArrayBuffer;
  try {
    buf = await file.arrayBuffer();
  } catch {
    return null;
  }
  const bytes = new Uint8Array(buf);
  return (
    parsePng(bytes) ?? parseGif(bytes) ?? parseBmp(bytes) ?? parseJpeg(bytes) ?? parseWebp(bytes) ?? parseSvg(bytes)
  );
}
