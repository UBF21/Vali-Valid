# vali-valid — Spec de Features Futuro (post-v4.0)

> Estado: **BACKLOG DE DISEÑO** — bolt-ons sobre el core v4.0.
> Fecha: 2026-10-16
> Relacionado: [[2026-10-16-vali-valid-v4-rewrite-design]]

El core v4.0 (árbol `Schema` recursivo) nace diseñado para soportar todo esto, pero se implementa
en releases posteriores. Cada uno tendrá su propia ronda de diseño cuando se aborde.

## Diferidos

| Feature | Roadmap | Depende de | Nota |
|---|---|---|---|
| `toJSONSchema()` / `toOpenAPI()` | F9 | core + `code` por issue + `.meta()` | Mapeo 1:1 de cada `code` a JSON Schema draft-07; validadores propios como `x-vali-valid`. |
| `vv.codec()` serialización bidireccional | F10 | core + transform | `decode`/`encode`; campo alternativo al builder. |
| `vv.queryParams()` | F11 | core + coerce | Coerce implícito string→tipo; `getAll` para arrays; `default()` cuando falta el param. |
| Schemas de file/image | — | parseAsync | Único grupo con async real; FileType/FileSize/dimensiones. |
| `vv.function()` / `vv.promise()` / `instanceof` | — | core | Nicho; paridad Zod. |
| Primitivos raros | — | core | `symbol`, `void`, `never`. |
| Hook `useQueryParams` (vali-valid-react) | F11 | queryParams | Sincroniza con la URL. |

## Reglas de incorporación

- Nada acá puede requerir rediseñar `_parse`, `ParseContext`, el shape de `Issue`, ni el sistema de
  inferencia. Si alguno lo requiere, es un bug del diseño del core → volver al spec principal.
- Cada feature entra con su propia ronda de brainstorming + tests antes de mergear.
