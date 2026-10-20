# vali-valid/server Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build `vali-valid/server` — 4 thin framework adapters (Express, Fastify, NestJS, raw Node `http`) over one shared validation core, so a backend can validate request body/query/params/headers with vali-valid schemas idiomatically in each framework.

**Architecture:** `src/server/core.ts` holds all framework-agnostic logic (`validateSources()`): given a `{ body?, query?, params?, headers? }` map of schemas and the matching raw values, it runs `schema.safeParseAsync()` on every *configured* source in parallel and returns either `{ success: true, data }` (only the configured keys) or `{ success: false, errors }` (only the keys that failed, each shaped via `ValiValidError.flatten()`). Each of the 4 adapters is a thin wrapper around this core that adapts to its framework's request/response/pipe contract — none of them talk to a framework package as a real dependency except NestJS's `PipeTransform` interface (peer dependency, type-only at runtime).

**Tech Stack:** TypeScript 5.5, Vitest, tsup (dual ESM/CJS build), zero runtime deps (NestJS adapter only: `@nestjs/common` as an optional peerDependency for the `PipeTransform` interface).

**Spec:** `docs/superpowers/specs/2026-10-20-vali-valid-server-design.md` — read this first; this plan implements it exactly. Key decisions this plan assumes without re-litigating: core+thin-adapters architecture, source independence (unconfigured sources never touched/never appear in errors), parallel validation, error shape = `.flatten()` per source, explicit wiring (no auto-magic), no per-source helper sugar for Express/Fastify.

## Global Constraints

- Zero runtime dependencies in `src/server/core.ts`, `src/server/express/`, `src/server/fastify/`, `src/server/node/` — no `import` of `express`/`fastify` packages, only structurally-typed local interfaces. Real framework packages are devDependencies used ONLY in tests.
- `src/server/nest/index.ts` imports real types/classes from `@nestjs/common` (`PipeTransform`, `ArgumentMetadata`, `BadRequestException`) — `@nestjs/common` is a `devDependency` (for our own tests) AND a `peerDependency` with `peerDependenciesMeta.optional: true` in `package.json` (never auto-installed for non-Nest consumers).
- Error shape for a failed source is always `Record<string, string[]>` — exactly `ValiValidError.flatten()`'s output. Never invent a different shape.
- Every new subpath (`vali-valid/server/express`, `/fastify`, `/nest`, `/node`) follows the exact packaging pattern already used by `/form`, `/compat`, `/queryparams`: an entry in both `tsup.config.ts` configs (ESM+CJS) and a matching block in `package.json`'s `"exports"`.
- Coverage gate: lines/statements/functions ≥95%, branches ≥90% (same as the rest of the repo, checked via `npx vitest run --coverage`). `npm run typecheck` and `npm run build` must both pass with zero errors after every task.
- Conventional commits (`feat`/`test`/`chore`), test commits separated from feature commits where the task structure below splits them.

---

### Task 1: Shared core — `validateSources()`

**Files:**
- Create: `src/server/core.ts`
- Test: `src/__tests__/server/core.test.ts`

**Interfaces:**
- Produces (used by every adapter task below):
  ```ts
  export interface ValidationSources {
    body?: AnySchema;
    query?: AnySchema;
    params?: AnySchema;
    headers?: AnySchema;
  }
  export interface RawSources {
    body?: unknown;
    query?: unknown;
    params?: unknown;
    headers?: unknown;
  }
  export type ValidationOutcome =
    | { success: true; data: Record<string, unknown> }
    | { success: false; errors: Record<string, Record<string, string[]>> };
  export async function validateSources(sources: ValidationSources, raw: RawSources): Promise<ValidationOutcome>;
  ```

- [ ] **Step 1: Write the failing tests**

Create `src/__tests__/server/core.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { validateSources } from '../../server/core';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';

describe('validateSources()', () => {
  it('only validates configured sources — a body-only config never touches query/params', async () => {
    const outcome = await validateSources(
      { body: object({ name: string() }) },
      { body: { name: 'Alice' }, query: { not: 'checked' }, params: { also: 'not checked' } }
    );
    expect(outcome.success).toBe(true);
    if (outcome.success) {
      expect(outcome.data).toEqual({ body: { name: 'Alice' } });
      expect('query' in outcome.data).toBe(false);
      expect('params' in outcome.data).toBe(false);
    }
  });

  it('reports a failure only for the source(s) that were configured AND failed', async () => {
    const outcome = await validateSources(
      { query: object({ page: number() }) },
      { body: { ignored: true }, query: { page: 'not-a-number' } }
    );
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(Object.keys(outcome.errors)).toEqual(['query']);
    }
  });

  it('validates every configured source in parallel — a slow async refine in one source does not delay reporting another source\'s failure', async () => {
    const slowBody = object({
      email: string().refine(async (v) => {
        await new Promise((r) => setTimeout(r, 30));
        return v.includes('@');
      }, 'bad email'),
    });
    const fastParams = object({ id: string().minLength(10) });
    const start = Date.now();
    const outcome = await validateSources(
      { body: slowBody, params: fastParams },
      { body: { email: 'not-an-email' }, params: { id: 'x' } }
    );
    const elapsed = Date.now() - start;
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(Object.keys(outcome.errors).sort()).toEqual(['body', 'params']);
    }
    expect(elapsed).toBeLessThan(60); // parallel: ~30ms total, not 30ms+30ms sequential
  });

  it('error shape per source matches ValiValidError.flatten() exactly', async () => {
    const outcome = await validateSources({ body: object({ email: string().email() }) }, { body: { email: 'nope' } });
    expect(outcome.success).toBe(false);
    if (!outcome.success) {
      expect(outcome.errors.body).toEqual({ email: ['Does not have email format.'] });
    }
  });

  it('a successful source that was never configured is absent from errors AND from data', async () => {
    const outcome = await validateSources({ body: object({ name: string() }) }, { body: { name: 'Alice' } });
    expect(outcome.success).toBe(true);
    if (outcome.success) expect(Object.keys(outcome.data)).toEqual(['body']);
  });

  it('no sources configured at all resolves to success with empty data (edge case, not a crash)', async () => {
    const outcome = await validateSources({}, {});
    expect(outcome.success).toBe(true);
    if (outcome.success) expect(outcome.data).toEqual({});
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/server/core.test.ts`
Expected: FAIL — `Cannot find module '../../server/core'` (the module doesn't exist yet).

- [ ] **Step 3: Implement `src/server/core.ts`**

```ts
import type { AnySchema } from '../core/schema';

/** The 4 request sources a backend endpoint can validate. Every field is optional — a field left
 * unset means that source is never touched: not read, not validated, never appears in the
 * returned `errors`, regardless of what the matching `RawSources` value contains. */
export interface ValidationSources {
  body?: AnySchema;
  query?: AnySchema;
  params?: AnySchema;
  headers?: AnySchema;
}

/** The raw, not-yet-validated value for each of the 4 sources, as each framework adapter reads
 * them off its own request object. */
export interface RawSources {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
}

export type ValidationOutcome =
  | { success: true; data: Record<string, unknown> }
  | { success: false; errors: Record<string, Record<string, string[]>> };

/** Validates every source present in `sources` (and only those) against the matching value in
 * `raw`, in parallel. Each failing source's errors are shaped via `ValiValidError.flatten()` —
 * the same `Record<string, string[]>` shape `FormController.flatten()` already uses — keyed by
 * source name (`'body'`/`'query'`/`'params'`/`'headers'`). A source with no schema configured is
 * never read from `raw` and never appears in the result either way. */
export async function validateSources(sources: ValidationSources, raw: RawSources): Promise<ValidationOutcome> {
  const keys = Object.keys(sources) as Array<keyof ValidationSources>;
  const settled = await Promise.all(
    keys.map(async (key) => {
      const schema = sources[key] as AnySchema;
      const result = await schema.safeParseAsync(raw[key]);
      return { key, result };
    })
  );

  const data: Record<string, unknown> = {};
  const errors: Record<string, Record<string, string[]>> = {};
  for (const { key, result } of settled) {
    if (result.success) data[key] = result.data;
    else errors[key] = result.error.flatten();
  }

  if (Object.keys(errors).length > 0) return { success: false, errors };
  return { success: true, data };
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npx vitest run src/__tests__/server/core.test.ts`
Expected: PASS — 6 tests.

- [ ] **Step 5: Run the full gate**

Run: `npx vitest run --coverage && npm run typecheck && npm run build`
Expected: all existing tests still pass, `src/server/core.ts` shows 100% coverage (it's small and every branch is exercised by the 6 tests above), typecheck and build both succeed with zero errors (this file isn't wired into any published subpath yet, so `npm run build` just confirms it type-compiles standalone via `tsc --noEmit` already covered by typecheck — `build` itself won't touch it until Task 2+ add it to a tsup entry; running it here just confirms the rest of the repo didn't break).

- [ ] **Step 6: Commit**

```bash
git add src/server/core.ts src/__tests__/server/core.test.ts
git commit -m "feat(server): add validateSources() — shared core for the 4 server adapters"
```

---

### Task 2: Express adapter

**Files:**
- Modify: `package.json` (devDependencies + `exports`)
- Modify: `tsup.config.ts` (new entry)
- Create: `src/server/express/index.ts`
- Test: `src/__tests__/server/express.test.ts`

**Interfaces:**
- Consumes: `validateSources`, `ValidationSources` from `../core` (Task 1).
- Produces:
  ```ts
  export function validate(sources: ValidationSources): (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction) => Promise<void>;
  ```
  Mutates `req.validated = { body?, query?, params?, headers? }` (only the configured keys) on success; on failure, sends `res.status(400).json({ errors })` and never calls `next()`.

- [ ] **Step 1: Install test-only devDependencies**

Run: `npm install -D express @types/express supertest @types/supertest`

- [ ] **Step 2: Write the failing integration test**

Create `src/__tests__/server/express.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import { validate } from '../../server/express';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { queryParams } from '../../queryparams/index';

function buildApp() {
  const app = express();
  app.use(express.json());
  app.post(
    '/users',
    validate({ body: object({ email: string().email(), name: string() }) }),
    (req, res) => {
      res.json((req as any).validated.body);
    }
  );
  app.get(
    '/search',
    // Query strings are always strings — validateSources() itself does no coercion (it just
    // calls safeParseAsync on whatever schema you give it). Use queryParams() for the query
    // source specifically; it wraps each field with string->type coercion. A plain
    // object({ page: number() }) would correctly reject "3" as a non-number, since plain
    // number() never coerces strings.
    validate({ query: queryParams({ page: number().int() }) }),
    (req, res) => {
      res.json((req as any).validated.query);
    }
  );
  app.get(
    '/users/:id',
    validate({ params: object({ id: string().minLength(5) }) }),
    (req, res) => {
      res.json((req as any).validated.params);
    }
  );
  return app;
}

describe('vali-valid/server/express', () => {
  it('passes a valid body through, exposed on req.validated.body', async () => {
    const res = await request(buildApp()).post('/users').send({ email: 'a@b.com', name: 'Alice' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ email: 'a@b.com', name: 'Alice' });
  });

  it('rejects an invalid body with 400 and the flattened error shape, never reaching the handler', async () => {
    const res = await request(buildApp()).post('/users').send({ email: 'nope', name: 'Alice' });
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ errors: { body: { email: ['Does not have email format.'] } } });
  });

  it('configuring only query never touches body/params — a request with no body still passes query validation', async () => {
    const res = await request(buildApp()).get('/search?page=3');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ page: 3 });
  });

  it('configuring only params validates route params independently of body/query', async () => {
    const res = await request(buildApp()).get('/users/abc'); // 'abc'.length === 3 < 5
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ errors: { params: { id: ['The field must have at least 5 characters.'] } } });
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/__tests__/server/express.test.ts`
Expected: FAIL — `Cannot find module '../../server/express'`.

- [ ] **Step 4: Implement `src/server/express/index.ts`**

```ts
import { validateSources, type ValidationSources } from '../core';

/** Structural Express `Request` shape — deliberately NOT imported from the `express` package
 * (this file has zero runtime dependencies). Matches the real Express `Request` object's shape
 * for the 4 properties this adapter touches. */
export interface ExpressLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
}

/** Structural Express `Response` shape — same zero-dependency reasoning as `ExpressLikeRequest`. */
export interface ExpressLikeResponse {
  status(code: number): { json(body: unknown): void };
}

export type NextFunction = (err?: unknown) => void;

/**
 * Express middleware factory. `sources` — any of `body`/`query`/`params`/`headers` — are
 * validated independently; an unconfigured source is never read from `req` and never appears in
 * the 400 error response. On success, the parsed/coerced data for every CONFIGURED source is
 * attached to `req.validated` (never overwrites `req.body`/`req.query`/`req.params` themselves)
 * and `next()` is called. On failure, responds `res.status(400).json({ errors })` and `next()` is
 * never called.
 *
 * ```ts
 * app.post('/users', validate({ body: CreateUserDto }), (req, res) => {
 *   res.json(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (req: ExpressLikeRequest, res: ExpressLikeResponse, next: NextFunction): Promise<void> {
    const raw = { body: req.body, query: req.query, params: req.params, headers: req.headers };
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      res.status(400).json({ errors: outcome.errors });
      return;
    }
    req.validated = outcome.data;
    next();
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/__tests__/server/express.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 6: Wire the `vali-valid/server/express` subpath**

In `tsup.config.ts`, add `'server-express': 'src/server/express/index.ts'` to BOTH the ESM and CJS `entry` objects (alongside the existing `index`/`form`/`compat`/`queryparams` keys):

```ts
entry: { index: 'src/index.ts', form: 'src/form/index.ts', compat: 'src/compat/index.ts', queryparams: 'src/queryparams/index.ts', 'server-express': 'src/server/express/index.ts' },
```

In `package.json`'s `"exports"` object, add (after the `"./queryparams"` block):

```json
    "./server/express": {
      "types": "./dist/esm/server-express.d.mts",
      "import": "./dist/esm/server-express.mjs",
      "require": {
        "types": "./dist/cjs/server-express.d.ts",
        "default": "./dist/cjs/server-express.js"
      }
    },
```

- [ ] **Step 7: Run the full gate**

Run: `npx vitest run --coverage && npm run typecheck && npm run build`
Expected: all tests pass, coverage gate holds, typecheck is clean, and `npm run build` output includes `dist/esm/server-express.mjs` + `dist/cjs/server-express.js` + their `.d.ts`/`.d.mts`.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsup.config.ts src/server/express/index.ts src/__tests__/server/express.test.ts
git commit -m "feat(server): add vali-valid/server/express adapter"
```

---

### Task 3: Fastify adapter

**Files:**
- Modify: `package.json` (devDependencies + `exports`)
- Modify: `tsup.config.ts` (new entry)
- Create: `src/server/fastify/index.ts`
- Test: `src/__tests__/server/fastify.test.ts`

**Interfaces:**
- Consumes: `validateSources`, `ValidationSources` from `../core` (Task 1).
- Produces:
  ```ts
  export function validate(sources: ValidationSources): (request: FastifyLikeRequest, reply: FastifyLikeReply) => Promise<void>;
  ```
  Same success/failure contract as the Express adapter (Task 2), used as a Fastify `preHandler` hook.

- [ ] **Step 1: Install the test-only devDependency**

Run: `npm install -D fastify`

- [ ] **Step 2: Write the failing integration test**

Create `src/__tests__/server/fastify.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import Fastify from 'fastify';
import { validate } from '../../server/fastify';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { queryParams } from '../../queryparams/index';

function buildApp() {
  const app = Fastify();
  app.post(
    '/users',
    { preHandler: validate({ body: object({ email: string().email(), name: string() }) }) },
    (req, reply) => {
      reply.send((req as any).validated.body);
    }
  );
  app.get(
    '/search',
    // Query strings are always strings — validateSources() does no coercion on its own. Use
    // queryParams() for the query source so "3" coerces to 3; a plain object({ page: number() })
    // would correctly reject every query string, since plain number() never coerces.
    { preHandler: validate({ query: queryParams({ page: number().int() }) }) },
    (req, reply) => {
      reply.send((req as any).validated.query);
    }
  );
  return app;
}

describe('vali-valid/server/fastify', () => {
  it('passes a valid body through, exposed on request.validated.body', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'POST', url: '/users', payload: { email: 'a@b.com', name: 'Alice' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ email: 'a@b.com', name: 'Alice' });
  });

  it('rejects an invalid body with 400 and the flattened error shape, never reaching the handler', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'POST', url: '/users', payload: { email: 'nope', name: 'Alice' } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({ errors: { body: { email: ['Does not have email format.'] } } });
  });

  it('configuring only query never touches body — independent validation per route', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/search?page=3' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ page: 3 });
  });

  it('an invalid query value fails with 400 scoped to just the query source', async () => {
    const app = buildApp();
    const res = await app.inject({ method: 'GET', url: '/search?page=abc' });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toEqual({
      errors: { query: { page: ['Query parameter "page" must be a valid number.'] } },
    });
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/__tests__/server/fastify.test.ts`
Expected: FAIL — `Cannot find module '../../server/fastify'`.

- [ ] **Step 4: Implement `src/server/fastify/index.ts`**

```ts
import { validateSources, type ValidationSources } from '../core';

/** Structural Fastify `FastifyRequest` shape — zero runtime dependency, same reasoning as the
 * Express adapter's `ExpressLikeRequest`. */
export interface FastifyLikeRequest {
  body?: unknown;
  query?: unknown;
  params?: unknown;
  headers?: unknown;
  validated?: Record<string, unknown>;
}

/** Structural Fastify `FastifyReply` shape — `.status()` is Fastify's Express-compatibility
 * alias for `.code()`, kept here so this adapter's call style matches the Express adapter's. */
export interface FastifyLikeReply {
  status(code: number): FastifyLikeReply;
  send(body: unknown): void;
}

/**
 * Fastify `preHandler` hook factory — same source-independence and error-shape contract as
 * `vali-valid/server/express`'s `validate()`. On success, attaches `request.validated` and
 * resolves (letting Fastify continue to the route handler). On failure, sends
 * `reply.status(400).send({ errors })` and resolves WITHOUT calling the route handler (Fastify
 * stops the chain once a `preHandler` has sent a reply).
 *
 * ```ts
 * fastify.post('/users', { preHandler: validate({ body: CreateUserDto }) }, (req, reply) => {
 *   reply.send(req.validated.body);
 * });
 * ```
 */
export function validate(sources: ValidationSources) {
  return async function (request: FastifyLikeRequest, reply: FastifyLikeReply): Promise<void> {
    const raw = { body: request.body, query: request.query, params: request.params, headers: request.headers };
    const outcome = await validateSources(sources, raw);
    if (!outcome.success) {
      reply.status(400).send({ errors: outcome.errors });
      return;
    }
    request.validated = outcome.data;
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/__tests__/server/fastify.test.ts`
Expected: PASS — 4 tests.

- [ ] **Step 6: Wire the `vali-valid/server/fastify` subpath**

In `tsup.config.ts`, add `'server-fastify': 'src/server/fastify/index.ts'` to both `entry` objects (ESM and CJS), alongside `'server-express'` from Task 2.

In `package.json`'s `"exports"`, add (after `"./server/express"`):

```json
    "./server/fastify": {
      "types": "./dist/esm/server-fastify.d.mts",
      "import": "./dist/esm/server-fastify.mjs",
      "require": {
        "types": "./dist/cjs/server-fastify.d.ts",
        "default": "./dist/cjs/server-fastify.js"
      }
    },
```

- [ ] **Step 7: Run the full gate**

Run: `npx vitest run --coverage && npm run typecheck && npm run build`
Expected: all tests pass, coverage gate holds, typecheck clean, build output includes
`dist/{esm,cjs}/server-fastify.*`.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsup.config.ts src/server/fastify/index.ts src/__tests__/server/fastify.test.ts
git commit -m "feat(server): add vali-valid/server/fastify adapter"
```

---

### Task 4: NestJS adapter

**Files:**
- Modify: `package.json` (devDependency + peerDependency + `exports`)
- Modify: `tsup.config.ts` (new entry)
- Create: `src/server/nest/index.ts`
- Test: `src/__tests__/server/nest.test.ts`

**Interfaces:**
- Consumes: `AnySchema` from `../../core/schema`.
- Produces:
  ```ts
  export class ValiValidPipe implements PipeTransform<unknown, Promise<unknown>> {
    constructor(schema: AnySchema, errorKey?: 'body' | 'query' | 'params' | 'headers');
    transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown>;
  }
  ```

- [ ] **Step 1: Install the devDependency**

Run: `npm install -D @nestjs/common`

- [ ] **Step 2: Write the failing unit tests**

`ValiValidPipe.transform()` is tested directly (no Nest app/module bootstrap needed — it's a plain
method on a plain class, same as testing any other `PipeTransform`).

Create `src/__tests__/server/nest.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import type { ArgumentMetadata } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { ValiValidPipe } from '../../server/nest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

function metadata(type: ArgumentMetadata['type']): ArgumentMetadata {
  return { type, metatype: Object, data: undefined };
}

describe('vali-valid/server/nest — ValiValidPipe', () => {
  it('returns the parsed value unchanged on success, same as any PipeTransform', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }));
    const result = await pipe.transform({ email: 'a@b.com' }, metadata('body'));
    expect(result).toEqual({ email: 'a@b.com' });
  });

  it('throws BadRequestException with the flattened error under "body" when metadata.type is "body"', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }));
    await expect(pipe.transform({ email: 'nope' }, metadata('body'))).rejects.toThrow(BadRequestException);
    try {
      await pipe.transform({ email: 'nope' }, metadata('body'));
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toEqual({
        errors: { body: { email: ['Does not have email format.'] } },
      });
    }
  });

  it('uses "query"/"params" as the error key for metadata.type "query"/"param" respectively', async () => {
    const pipe = new ValiValidPipe(object({ page: string().minLength(1) }));
    try {
      await pipe.transform({}, metadata('query'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { query: expect.anything() } });
    }

    const paramPipe = new ValiValidPipe(object({ id: string().minLength(5) }));
    try {
      await paramPipe.transform({ id: 'x' }, metadata('param'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { params: expect.anything() } });
    }
  });

  it('metadata.type "custom" (what @Headers() reports) falls back to the explicit errorKey constructor arg', async () => {
    const pipe = new ValiValidPipe(object({ 'x-api-key': string().minLength(10) }), 'headers');
    try {
      await pipe.transform({ 'x-api-key': 'short' }, metadata('custom'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { headers: expect.anything() } });
    }
  });

  it('metadata.type "custom" with no errorKey override falls back to a generic "value" key, not a crash', async () => {
    const pipe = new ValiValidPipe(object({ a: string() }));
    try {
      await pipe.transform({}, metadata('custom'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { value: expect.anything() } });
    }
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npx vitest run src/__tests__/server/nest.test.ts`
Expected: FAIL — `Cannot find module '../../server/nest'`.

- [ ] **Step 4: Implement `src/server/nest/index.ts`**

```ts
import type { PipeTransform, ArgumentMetadata } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import type { AnySchema } from '../../core/schema';

type ErrorKey = 'body' | 'query' | 'params' | 'headers';

/** Nest's own `ArgumentMetadata.type` reports `'body'`/`'query'`/`'param'` reliably for the
 * matching built-in decorators, but `'custom'` for `@Headers()` (it has no dedicated type) — see
 * the design spec's note on this. `'param'` (singular, Nest's own spelling) maps to `'params'`
 * (this package's spelling, matching `ValidationSources`/`validateSources()`). */
const METADATA_TYPE_TO_ERROR_KEY: Partial<Record<ArgumentMetadata['type'], ErrorKey>> = {
  body: 'body',
  query: 'query',
  param: 'params',
};

/**
 * A `PipeTransform` wrapping a vali-valid schema — use one per parameter, the idiomatic Nest way:
 * ```ts
 * @Post('users')
 * create(@Body(new ValiValidPipe(CreateUserDto)) body: vv.infer<typeof CreateUserDto>) { ... }
 * ```
 * On success, returns the parsed/coerced value (Nest injects it into the parameter, same as any
 * `PipeTransform`). On failure, throws `BadRequestException` with
 * `{ errors: { <key>: <flatten() shape> } }` as the response body — Nest serializes the exception
 * itself, nothing HTTP-specific is reimplemented here.
 *
 * `errorKey` overrides which key the error is reported under — needed for `@Headers()`, since
 * Nest reports `metadata.type: 'custom'` for it (no dedicated type to infer `'headers'` from):
 * `new ValiValidPipe(HeadersSchema, 'headers')`.
 */
export class ValiValidPipe implements PipeTransform<unknown, Promise<unknown>> {
  constructor(private schema: AnySchema, private errorKey?: ErrorKey) {}

  async transform(value: unknown, metadata: ArgumentMetadata): Promise<unknown> {
    const result = await this.schema.safeParseAsync(value);
    if (result.success) return result.data;
    const key = this.errorKey ?? METADATA_TYPE_TO_ERROR_KEY[metadata.type] ?? 'value';
    throw new BadRequestException({ errors: { [key]: result.error.flatten() } });
  }
}
```

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npx vitest run src/__tests__/server/nest.test.ts`
Expected: PASS — 5 tests.

- [ ] **Step 6: Wire the `vali-valid/server/nest` subpath + peerDependency**

In `tsup.config.ts`, add `'server-nest': 'src/server/nest/index.ts'` to both `entry` objects.

In `package.json`'s `"exports"`, add (after `"./server/fastify"`):

```json
    "./server/nest": {
      "types": "./dist/esm/server-nest.d.mts",
      "import": "./dist/esm/server-nest.mjs",
      "require": {
        "types": "./dist/cjs/server-nest.d.ts",
        "default": "./dist/cjs/server-nest.js"
      }
    },
```

Also in `package.json`, add a top-level `peerDependencies`/`peerDependenciesMeta` block (after
`"devDependencies"`):

```json
  "peerDependencies": {
    "@nestjs/common": "^10.0.0 || ^11.0.0"
  },
  "peerDependenciesMeta": {
    "@nestjs/common": {
      "optional": true
    }
  },
```

(Check the actual `@nestjs/common` version `npm install -D` resolved in Step 1 — `cat node_modules/@nestjs/common/package.json | grep version` — and adjust the range above if it's a major version not covered by `^10.0.0 || ^11.0.0`.)

- [ ] **Step 7: Run the full gate**

Run: `npx vitest run --coverage && npm run typecheck && npm run build`
Expected: all tests pass, coverage gate holds, typecheck clean, build output includes
`dist/{esm,cjs}/server-nest.*`.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsup.config.ts src/server/nest/index.ts src/__tests__/server/nest.test.ts
git commit -m "feat(server): add vali-valid/server/nest adapter (ValiValidPipe)"
```

---

### Task 5: Node.js (raw `http`) adapter

**Files:**
- Modify: `package.json` (devDependency + `exports`)
- Modify: `tsup.config.ts` (new entry)
- Create: `src/server/node/index.ts`
- Test: `src/__tests__/server/node.test.ts`

**Interfaces:**
- Consumes: `validateSources`, `ValidationSources` from `../core` (Task 1).
- Produces:
  ```ts
  export function withValidation(
    sources: ValidationSources,
    handler: (req: IncomingMessage, res: ServerResponse, validated: Record<string, unknown>) => void | Promise<void>
  ): (req: IncomingMessage, res: ServerResponse, params?: unknown) => Promise<void>;
  ```
  The returned function's optional 3rd parameter (`params`) exists because raw Node has no router
  of its own — a caller with their own minimal router passes the already-extracted route params
  there; `http.createServer(withValidation(...))` (no router) simply never passes it.

- [ ] **Step 1: Install the devDependency**

Run: `npm install -D @types/node`

- [ ] **Step 2: Write the failing integration test**

Create `src/__tests__/server/node.test.ts`:

```ts
import { describe, it, expect, afterEach } from 'vitest';
import * as http from 'node:http';
import { withValidation } from '../../server/node';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { queryParams } from '../../queryparams/index';

let server: http.Server | undefined;

afterEach(() => {
  server?.close();
  server = undefined;
});

function listen(requestHandler: http.RequestListener): Promise<number> {
  return new Promise((resolve) => {
    server = http.createServer(requestHandler);
    server.listen(0, () => {
      const address = server!.address();
      resolve(typeof address === 'object' && address ? address.port : 0);
    });
  });
}

function request(port: number, options: { method: string; path: string; body?: unknown }): Promise<{ status: number; json: any }> {
  return new Promise((resolve, reject) => {
    const payload = options.body !== undefined ? JSON.stringify(options.body) : undefined;
    const req = http.request(
      { port, method: options.method, path: options.path, headers: payload ? { 'Content-Type': 'application/json' } : undefined },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, json: raw ? JSON.parse(raw) : undefined }));
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

describe('vali-valid/server/node', () => {
  it('passes a valid JSON body through to the handler via the validated argument', async () => {
    const port = await listen(
      withValidation({ body: object({ email: string().email() }) }, (req, res, validated) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(validated.body));
      })
    );
    const res = await request(port, { method: 'POST', path: '/', body: { email: 'a@b.com' } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ email: 'a@b.com' });
  });

  it('rejects an invalid body with 400 and the flattened error shape', async () => {
    const port = await listen(
      withValidation({ body: object({ email: string().email() }) }, (req, res, validated) => {
        res.writeHead(200);
        res.end('should not reach here');
      })
    );
    const res = await request(port, { method: 'POST', path: '/', body: { email: 'nope' } });
    expect(res.status).toBe(400);
    expect(res.json).toEqual({ errors: { body: { email: ['Does not have email format.'] } } });
  });

  it('a malformed JSON body fails with 400 and an invalidJsonBody-shaped error, without crashing the server', async () => {
    const port = await listen(
      withValidation({ body: object({ email: string() }) }, (req, res, validated) => {
        res.writeHead(200);
        res.end('should not reach here');
      })
    );
    const res = await new Promise<{ status: number; json: any }>((resolve, reject) => {
      const req = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (response) => {
        let raw = '';
        response.on('data', (c) => (raw += c));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, json: raw ? JSON.parse(raw) : undefined }));
      });
      req.on('error', reject);
      req.write('{not valid json');
      req.end();
    });
    expect(res.status).toBe(400);
    expect(res.json).toEqual({ errors: { body: { '': ['Invalid JSON body.'] } } });
  });

  it('validates query (parsed from the URL, no body needed) independently of body/params', async () => {
    const port = await listen(
      // Query strings are always strings — validateSources() does no coercion on its own. Use
      // queryParams() for the query source so "3" coerces to 3.
      withValidation({ query: queryParams({ page: number().int() }) }, (req, res, validated) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(validated.query));
      })
    );
    const res = await request(port, { method: 'GET', path: '/?page=3' });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ page: 3 });
  });

  it('params passed as the 3rd call-time argument (from a caller\'s own minimal router) are validated too', async () => {
    const wrapped = withValidation({ params: object({ id: string().minLength(5) }) }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.params));
    });
    const port = await listen((req, res) => {
      void wrapped(req, res, { id: 'abc' }); // deliberately too short
    });
    const res = await request(port, { method: 'GET', path: '/' });
    expect(res.status).toBe(400);
    expect(res.json).toEqual({ errors: { params: { id: ['The field must have at least 5 characters.'] } } });
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/__tests__/server/node.test.ts`
Expected: FAIL — `Cannot find module '../../server/node'`.

- [ ] **Step 4: Implement `src/server/node/index.ts`**

```ts
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parse as parseUrl } from 'node:url';
import { validateSources, type ValidationSources } from '../core';

/** Reads and JSON-parses `req`'s body stream. Resolves `undefined` for an empty body (no
 * Content-Length / zero bytes) — the configured schema's own required/optional semantics decide
 * whether that's valid. Rejects (never throws synchronously) on malformed JSON, letting the
 * caller turn that into a clean 400 instead of crashing the server. */
function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      if (raw === '') {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('invalidJsonBody'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(body));
}

/**
 * Wraps a raw Node `http` handler with vali-valid validation — the one adapter with no framework
 * underneath it, so it does the minimal amount of request parsing a framework would normally do:
 * reads+JSON-parses the body stream (only if `sources.body` is configured) and parses the query
 * string off `req.url` (only if `sources.query` is configured). Raw Node has no router, so route
 * params can't be extracted here — the returned function's optional 3rd argument accepts them
 * already-extracted from whatever minimal router the caller uses; `http.createServer(wrapped)`
 * alone (no router) simply never passes it.
 *
 * ```ts
 * const server = http.createServer(withValidation({ body: CreateUserDto }, (req, res, validated) => {
 *   res.end(JSON.stringify(validated.body));
 * }));
 * ```
 */
export function withValidation(
  sources: ValidationSources,
  handler: (req: IncomingMessage, res: ServerResponse, validated: Record<string, unknown>) => void | Promise<void>
) {
  return async function (req: IncomingMessage, res: ServerResponse, params?: unknown): Promise<void> {
    let body: unknown;
    if (sources.body) {
      try {
        body = await readJsonBody(req);
      } catch {
        sendJson(res, 400, { errors: { body: { '': ['Invalid JSON body.'] } } });
        return;
      }
    }
    const query = sources.query ? parseUrl(req.url ?? '', true).query : undefined;
    const outcome = await validateSources(sources, { body, query, params, headers: req.headers });
    if (!outcome.success) {
      sendJson(res, 400, { errors: outcome.errors });
      return;
    }
    await handler(req, res, outcome.data);
  };
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/__tests__/server/node.test.ts`
Expected: PASS — 5 tests.

- [ ] **Step 6: Wire the `vali-valid/server/node` subpath**

In `tsup.config.ts`, add `'server-node': 'src/server/node/index.ts'` to both `entry` objects.

In `package.json`'s `"exports"`, add (after `"./server/nest"`):

```json
    "./server/node": {
      "types": "./dist/esm/server-node.d.mts",
      "import": "./dist/esm/server-node.mjs",
      "require": {
        "types": "./dist/cjs/server-node.d.ts",
        "default": "./dist/cjs/server-node.js"
      }
    }
```

(This is the LAST entry in `"exports"` — no trailing comma after this block.)

- [ ] **Step 7: Run the full gate**

Run: `npx vitest run --coverage && npm run typecheck && npm run build`
Expected: all tests pass, coverage gate holds, typecheck clean, build output includes
`dist/{esm,cjs}/server-node.*`.

- [ ] **Step 8: Commit**

```bash
git add package.json package-lock.json tsup.config.ts src/server/node/index.ts src/__tests__/server/node.test.ts
git commit -m "feat(server): add vali-valid/server/node adapter (raw http)"
```

---

### Task 6: Final repo-wide gate

**Files:** none (verification only — fix-forward if something surfaces).

- [ ] **Step 1: Run the complete test suite with coverage**

Run: `npx vitest run --coverage`
Expected: every test file in the repo passes (the pre-existing suite plus all `src/__tests__/server/*.test.ts` files from Tasks 1–5), and the aggregate coverage still meets the gate: lines/statements/functions ≥95%, branches ≥90%.

- [ ] **Step 2: Run typecheck**

Run: `npm run typecheck`
Expected: zero errors across the whole `src/` tree, including the 4 new adapters and their tests.

- [ ] **Step 3: Run the build**

Run: `npm run build`
Expected: zero errors; `dist/esm/` and `dist/cjs/` both contain `server-express`, `server-fastify`,
`server-nest`, `server-node` (`.js`/`.mjs` + `.d.ts`/`.d.mts` + sourcemaps), alongside the
pre-existing `index`/`form`/`compat`/`queryparams` outputs.

- [ ] **Step 4: Spot-check the published subpaths actually resolve**

Run (from the repo root, after `npm run build`):

```bash
node -e "const { validate } = require('./dist/cjs/server-express.js'); console.log(typeof validate)"
node -e "const { validate } = require('./dist/cjs/server-fastify.js'); console.log(typeof validate)"
node -e "const { ValiValidPipe } = require('./dist/cjs/server-nest.js'); console.log(typeof ValiValidPipe)"
node -e "const { withValidation } = require('./dist/cjs/server-node.js'); console.log(typeof withValidation)"
```

Expected: each prints `function` (or `function`/`function` for the class, which Node reports as
`function` for a `class` declaration too).

- [ ] **Step 5: If everything passed, no commit is needed for this task**

This task is a verification checkpoint over work already committed in Tasks 1–5. If every step
above passed cleanly, there is nothing new to commit. If any step surfaced a problem, fix it in
the relevant file from the task that introduced it, re-run that task's own test command to
confirm the fix, then re-run this task's Steps 1–4 from the top before committing the fix with a
message like `fix(server): <what was actually wrong>`.
