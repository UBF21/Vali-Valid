# Referencia de API — File & Image

## `FileLike`

```ts
interface FileLike {
  readonly size: number;
  readonly type: string;
  arrayBuffer(): Promise<ArrayBuffer>;
}
```

La forma estructural mínima que aceptan `vv.file()`/`vv.image()` — satisfecha por una instancia
real de `File`/`Blob` del browser, o cualquier objeto plano que matchee esta forma (útil en
Node/tests donde no hay un `File` global). Deliberadamente no el tipo `File` del DOM
directamente — esta librería se mantiene agnóstica del entorno.

## `vv.file()`

```ts
vv.file(): FileSchema
```

| Método | Firma | Descripción |
|---|---|---|
| `.maxSize(bytes, msg?)` | `(bytes: number, msg?: string): this` | Falla a menos que `value.size <= bytes`. |
| `.minSize(bytes, msg?)` | `(bytes: number, msg?: string): this` | Falla a menos que `value.size >= bytes`. |
| `.mimeType(allowed, msg?)` | `(allowed: string[], msg?: string): this` | Falla a menos que `value.type` matchee uno de `allowed` (entradas terminadas en `/*` matchean por prefijo, ej. `'image/*'`). |

Los tres son sincrónicos — solo leen `size`/`type`, así que funcionan bajo `.parse()`/
`.safeParse()` plano sin necesitar las variantes async.

```ts
const Resume = vv.file().maxSize(5 * 1024 * 1024).mimeType(['application/pdf']);
Resume.safeParse(someFile); // sync — no necesita .parseAsync() solo con file()
```

## `vv.image()`

```ts
vv.image(): ImageSchema // extiende FileSchema — también hereda .maxSize()/.minSize()/.mimeType()
```

| Método | Firma | Descripción |
|---|---|---|
| `.minDimensions(width, height, msg?)` | `(width: number, height: number, msg?: string): this` | Falla a menos que la imagen sea de al menos `width` x `height` píxeles. |
| `.maxDimensions(width, height, msg?)` | misma forma | Falla a menos que la imagen sea de a lo sumo `width` x `height` píxeles. |
| `.dimensions(width, height, msg?)` | misma forma | Falla a menos que la imagen sea exactamente `width` x `height` píxeles. |
| `.aspectRatio(width, height, tolerance?, msg?)` | `(width: number, height: number, tolerance?: number, msg?: string): this` | Falla a menos que la ratio `width / height` matchee `width:height` dentro de `tolerance` (default `0.01`). |

### Cómo se leen las dimensiones — sin decodificar, sin dependencia

Los checks de dimensión leen solo los bytes de cabecera suficientes para determinar el tamaño en
píxeles, sin decodificar la imagen completa, sin canvas ni API `ImageBitmap` — y sin ninguna
dependencia en runtime:

| Formato | Cómo |
|---|---|
| PNG | Chunk IHDR |
| JPEG | Marker SOF |
| GIF | Logical screen descriptor |
| WEBP | Chunk VP8/VP8L/VP8X |
| BMP | Header DIB |
| SVG | Atributos `width`/`height` o `viewBox` |

Si el formato/dimensiones no se pueden determinar en absoluto, el check falla con un issue
`unknownImageFormat` en vez de pasar silenciosamente o lanzar.

### Solo async — y por qué

Leer los bytes de un archivo es inherentemente async en la plataforma web, así que
`.minDimensions()`/`.maxDimensions()`/`.dimensions()`/`.aspectRatio()` solo corren bajo
`.parseAsync()`/`.safeParseAsync()`. `.maxSize()`/`.minSize()`/`.mimeType()` (heredados de
`FileSchema`) siguen siendo sync y funcionan bajo `.parse()`/`.safeParse()` también — podés
mezclar checks sync y async en el mismo esquema `vv.image()` libremente cuando se valida de
forma standalone:

```ts
const Avatar = vv.image()
  .mimeType(['image/*'])      // sync
  .minDimensions(200, 200)    // async
  .aspectRatio(1, 1);         // async

await Avatar.safeParseAsync(avatarFile);
```

Un `vv.image()` con checks de dimensión también funciona anidado dentro de
`vv.object()`/`vv.array()`/etc. — cada esquema contenedor espera correctamente a los campos
async anidados bajo `.parseAsync()`/`.safeParseAsync()`. Solo los puntos de entrada realmente
sync (`.parse()`/`.safeParse()`) lanzan error, guiándote a la variante async:

```ts
const ProfileSchema = vv.object({
  displayName: vv.string(),
  avatar: vv.image().minDimensions(200, 200),
});

ProfileSchema.safeParse(data);       // lanza — avatar tiene un check async
await ProfileSchema.safeParseAsync(data); // funciona
```

## Hacia dónde seguir

- [Primitives](./primitives.md) — cada otro tipo de esquema leaf.
- [Modifiers](./modifiers.md) — `.refine()`/`.superRefine()` para reglas custom de archivo/
  imagen más allá de las incorporadas de arriba.
