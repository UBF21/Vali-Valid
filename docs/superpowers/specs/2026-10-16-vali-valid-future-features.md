# vali-valid — Spec de Features Futuro (post-v4.0)

> Estado: **CERRADO del lado del core** — todo lo listado abajo ya está implementado, testeado
> (incl. stress-testing) y liberado (v4.1.0–v4.3.0, rama `main`, no pusheado a `origin` aún).
> Fecha original: 2026-10-16 — actualizado 2026-10-21.
> Relacionado: [[2026-10-16-vali-valid-v4-rewrite-design]]

El core v4.0 (árbol `Schema` recursivo) nació diseñado para soportar todo esto. Cada feature entró
con su propia ronda de brainstorming + implementación TDD + stress-testing antes de mergear.

## Historial (ya implementado)

| Feature | Roadmap | Estado |
|---|---|---|
| `toJSONSchema()` / `toOpenAPI()` | F9 | ✅ v4.2.0 — mapeo 1:1 de cada `code` a JSON Schema draft-07; checks sin mapeo directo van a `x-vali-valid`. |
| `vv.codec()` serialización bidireccional | F10 | ✅ v4.2.0 — `decode`/`encode` vía `.parse()`/`.encode()`. |
| `vv.queryParams()` | F11 | ✅ v4.1.0 — coerce implícito string→tipo, `repeatedKeyStrategy`, `invalidQueryParam`. |
| Schemas de file/image | — | ✅ v4.0.0 — FileType/FileSize/dimensiones async. |
| `vv.function()` / `vv.promise()` / `instanceOf()` | — | ✅ v4.2.0 — paridad Zod, scope cuts documentados (sin `.args()`/`.returns()`, sin validar el valor resuelto de la promise). |
| Primitivos raros (`symbol`/`void`/`never`) | — | ✅ v4.2.0 |
| Hook `useQueryParams` (vali-valid-react) | F11 | ✅ — vive en el repo `vali-valid-react`, no en este (fuera de alcance de este spec). Implementado en `release/2.0.0` de ese repo (venía de 1.0.2 — el major bump es por el rewrite breaking de `useValiValid`, no por este hook): sync bidireccional URL↔schema vía History API nativa (o adapters `getSearch`/`navigate` para React Router/otros, sin dependencia nueva), coerción implícita vía `queryParams()` del core. 22 tests, 100% stmts/funcs/lines, 96% branches. |

## Reglas de incorporación (histórico, ya aplicadas)

## Reglas de incorporación

- Nada acá puede requerir rediseñar `_parse`, `ParseContext`, el shape de `Issue`, ni el sistema de
  inferencia. Si alguno lo requiere, es un bug del diseño del core → volver al spec principal.
- Cada feature entra con su propia ronda de brainstorming + tests antes de mergear.
