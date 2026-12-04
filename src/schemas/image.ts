import { FileSchema, type FileLike } from './file';
import { getImageDimensions } from '../validators/image';
import type { ParseContext } from '../core/context';
import type { MessageArg } from '../core/schema';

type Dimensions = { width: number; height: number };

/** Builds an async check function: resolves `getImageDimensions()`, then reports `code` (with
 * `params`/`msg`) unless `predicate(dim)` holds — or `unknownImageFormat` if the format/dimensions
 * couldn't be determined at all. Uses the `'superRefine'` registration code (see
 * `Schema.superRefine()`) so `runChecksAsync()` skips its generic auto-report and each failure
 * gets its own specific message instead. */
function dimensionCheck(
  code: string,
  predicate: (dim: Dimensions) => boolean,
  params: Record<string, unknown>,
  msg?: MessageArg,
) {
  return async (f: FileLike, ctx: ParseContext): Promise<boolean> => {
    const before = ctx.issues.length;
    const dim = await getImageDimensions(f);
    if (!dim) {
      ctx.addIssue({ code: 'unknownImageFormat' });
    } else if (!predicate(dim)) {
      ctx.addIssue({ code, message: msg, params });
    }
    return ctx.issues.length === before;
  };
}

/** Schema for validating image files — extends `FileSchema` with async checks that read just
 * enough of the file's bytes to determine its pixel dimensions (PNG/GIF/BMP/JPEG/WEBP/SVG). */
export class ImageSchema extends FileSchema {
  /** Fails unless the image is at least `width` x `height` pixels. */
  minDimensions(width: number, height: number, msg?: MessageArg) {
    return this._checkAsync(
      'superRefine',
      dimensionCheck('imageMinDimensions', (dim) => dim.width >= width && dim.height >= height, { width, height }, msg),
    );
  }

  /** Fails unless the image is at most `width` x `height` pixels. */
  maxDimensions(width: number, height: number, msg?: MessageArg) {
    return this._checkAsync(
      'superRefine',
      dimensionCheck('imageMaxDimensions', (dim) => dim.width <= width && dim.height <= height, { width, height }, msg),
    );
  }

  /** Fails unless the image is exactly `width` x `height` pixels. */
  dimensions(width: number, height: number, msg?: MessageArg) {
    return this._checkAsync(
      'superRefine',
      dimensionCheck('fileDimensions', (dim) => dim.width === width && dim.height === height, { width, height }, msg),
    );
  }

  /** Fails unless the image's width/height ratio matches `width:height` within `tolerance`
   * (e.g. `.aspectRatio(16, 9)` means `width / height ≈ 16 / 9`). */
  aspectRatio(width: number, height: number, tolerance = 0.01, msg?: MessageArg) {
    const target = width / height;
    return this._checkAsync(
      'superRefine',
      dimensionCheck('imageAspectRatio', (dim) => Math.abs(dim.width / dim.height - target) <= tolerance, { width, height }, msg),
    );
  }
}

/** Creates a schema validating an image file (extends `file()` with dimension/aspect-ratio checks via zero-dep binary header parsing). */
export function image(): ImageSchema {
  return new ImageSchema();
}
