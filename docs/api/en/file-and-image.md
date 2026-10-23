# API reference — File & Image

## `FileLike`

```ts
interface FileLike {
  readonly size: number;
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}
```

The minimal structural shape `vv.file()`/`vv.image()` accept — satisfied by a real browser
`File`/`Blob` instance, or any plain object matching this shape (handy in Node/tests where there
is no global `File`). Deliberately not the DOM `File` type directly — this library stays
environment-agnostic.

## `vv.file()`

```ts
vv.file(): FileSchema
```

| Method | Signature | Description |
|---|---|---|
| `.maxSize(bytes, msg?)` | `(bytes: number, msg?: string): this` | Fails unless `value.size <= bytes`. |
| `.minSize(bytes, msg?)` | `(bytes: number, msg?: string): this` | Fails unless `value.size >= bytes`. |
| `.mimeType(allowed, msg?)` | `(allowed: string[], msg?: string): this` | Fails unless `value.type` matches one of `allowed` (entries ending in `/*` match by prefix, e.g. `'image/*'`). |

All three are synchronous — they only read `size`/`type`, so they work under plain
`.parse()`/`.safeParse()` with no need for the async variants.

```ts
const Resume = vv.file().maxSize(5 * 1024 * 1024).mimeType(['application/pdf']);
Resume.safeParse(someFile); // sync — no .parseAsync() needed for file() alone
```

## `vv.image()`

```ts
vv.image(): ImageSchema // extends FileSchema — inherits .maxSize()/.minSize()/.mimeType() too
```

| Method | Signature | Description |
|---|---|---|
| `.minDimensions(width, height, msg?)` | `(width: number, height: number, msg?: string): this` | Fails unless the image is at least `width` x `height` pixels. |
| `.maxDimensions(width, height, msg?)` | same shape | Fails unless the image is at most `width` x `height` pixels. |
| `.dimensions(width, height, msg?)` | same shape | Fails unless the image is exactly `width` x `height` pixels. |
| `.aspectRatio(width, height, tolerance?, msg?)` | `(width: number, height: number, tolerance?: number, msg?: string): this` | Fails unless `width / height` ratio matches `width:height` within `tolerance` (default `0.01`). |

### How dimensions are read — no decoding, no dependency

Dimension checks read just enough of the file's header bytes to determine pixel size, without
decoding the whole image, a canvas, or an `ImageBitmap` API — and without any runtime dependency:

| Format | How |
|---|---|
| PNG | IHDR chunk |
| JPEG | SOF marker |
| GIF | Logical screen descriptor |
| WEBP | VP8/VP8L/VP8X chunk |
| BMP | DIB header |
| SVG | `width`/`height` or `viewBox` attributes |

If the format/dimensions can't be determined at all, the check fails with an
`unknownImageFormat` issue rather than silently passing or throwing.

### Async only — and why

Reading a file's bytes is inherently async on the web platform, so `.minDimensions()`/
`.maxDimensions()`/`.dimensions()`/`.aspectRatio()` only run under `.parseAsync()`/
`.safeParseAsync()`. `.maxSize()`/`.minSize()`/`.mimeType()` (inherited from `FileSchema`) stay
sync and work under `.parse()`/`.safeParse()` too — you can mix sync and async checks on the same
`vv.image()` schema freely when it's validated standalone:

```ts
const Avatar = vv.image()
  .mimeType(['image/*'])      // sync
  .minDimensions(200, 200)    // async
  .aspectRatio(1, 1);         // async

await Avatar.safeParseAsync(avatarFile);
```

A `vv.image()` with dimension checks also works nested inside `vv.object()`/`vv.array()`/etc. —
every container schema correctly awaits nested async fields under `.parseAsync()`/
`.safeParseAsync()`. Only the true sync entry points (`.parse()`/`.safeParse()`) throw on it,
guiding you to the async variant:

```ts
const ProfileSchema = vv.object({
  displayName: vv.string(),
  avatar: vv.image().minDimensions(200, 200),
});

ProfileSchema.safeParse(data);       // throws — avatar has an async check
await ProfileSchema.safeParseAsync(data); // works
```

## Where to go next

- [Primitives](./primitives.md) — every other leaf schema type.
- [Modifiers](./modifiers.md) — `.refine()`/`.superRefine()` for custom file/image rules beyond
  the built-ins above.
