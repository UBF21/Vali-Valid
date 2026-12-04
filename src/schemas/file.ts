import { Schema } from '../core/schema';
import { INVALID, describeReceivedType } from '../core/types';
import type { ParseContext } from '../core/context';
import type { ParseResult } from '../core/types';
import { validateMimeType } from '../validators/string';

/**
 * Minimal structural shape needed to validate a file — satisfied by a real browser `File`/`Blob`
 * instance AND by a plain test-friendly object (`{ size, type, arrayBuffer }`) for Node/testing
 * environments where no global `File` exists. Deliberately does not reference the DOM `File` type
 * directly — this library stays framework/environment-agnostic.
 */
export interface FileLike {
  readonly size: number;
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}

function isFileLike(input: unknown): input is FileLike {
  if (typeof input !== 'object' || input === null) return false;
  const candidate = input as Record<string, unknown>;
  return (
    typeof candidate.size === 'number' &&
    typeof candidate.type === 'string' &&
    typeof candidate.arrayBuffer === 'function'
  );
}

/** Schema for validating file-like objects (`File`/`Blob` instances or structurally equivalent
 * plain objects) by size and MIME type. */
export class FileSchema extends Schema<FileLike> {
  _parse(input: unknown, ctx: ParseContext): ParseResult<FileLike> {
    if (!isFileLike(input)) {
      ctx.addIssue({ code: 'invalid_type', params: { expected: 'File', received: describeReceivedType(input) } });
      return INVALID;
    }
    // See post-ship audit fix 1 — `.refine()`/`.superRefine()` must run, not silently no-op.
    return this.runOwnChecks(input, ctx) as ParseResult<FileLike>;
  }

  /** Fails unless `value.size <= bytes`. */
  maxSize(bytes: number, msg?: string) {
    return this._check('fileMaxSize', (f: FileLike) => f.size <= bytes, msg, { bytes });
  }

  /** Fails unless `value.size >= bytes`. */
  minSize(bytes: number, msg?: string) {
    return this._check('fileMinSize', (f: FileLike) => f.size >= bytes, msg, { bytes });
  }

  /** Fails unless `value.type` matches one of `allowed` (entries ending in `/*` match by prefix). */
  mimeType(allowed: string[], msg?: string) {
    return this._check('mimeType', (f: FileLike) => validateMimeType(f.type, allowed), msg, { allowed });
  }
}

/** Creates a schema validating a `FileLike` (browser `File`/Blob-shaped object with `name`/`size`/`type`). */
export function file(): FileSchema {
  return new FileSchema();
}
