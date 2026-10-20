import { describe, it, expect } from 'vitest';
import express from 'express';
import request from 'supertest';
import Fastify from 'fastify';
import Koa from 'koa';
import KoaRouter from '@koa/router';
import Hapi from '@hapi/hapi';
import * as http from 'node:http';
import type { ArgumentMetadata } from '@nestjs/common';
import { validate as expressValidate } from '../../server/express';
import { validate as fastifyValidate } from '../../server/fastify';
import { validate as koaValidate } from '../../server/koa';
import { validate as hapiValidate } from '../../server/hapi';
import { ValiValidPipe } from '../../server/nest';
import { withValidation } from '../../server/node';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { coerce } from '../../coerce/index';
import { queryParams, queryParamsFromSearchParams } from '../../queryparams/index';
import { createStaleGuard } from '../../form/stale-guard';

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Final dedicated stress round for "params" across BOTH halves of the library: frontend
// (queryParams()/queryParamsFromSearchParams()/createStaleGuard() as a browser would drive them)
// and backend (route params specifically, across all 6 server adapters). Not a re-test of the
// body-focused concurrency/pollution round already done — this targets params/query specifically,
// including the one real asymmetry already known: route params never auto-coerce (unlike query).

describe('frontend params stress — queryParams()/queryParamsFromSearchParams() as a browser would use them', () => {
  it('special/encoded characters (spaces, +, unicode, emoji) round-trip correctly through a real URLSearchParams', () => {
    const usp = new URLSearchParams();
    usp.set('q', 'hello world + café 🎉');
    const schema = queryParams({ q: string() });
    const result = schema.safeParse(queryParamsFromSearchParams(usp));
    expect(result).toEqual({ success: true, data: { q: 'hello world + café 🎉' } });
  });

  it('500 repeated keys (a very large multi-select filter) resolve to a correctly-ordered array without crashing', () => {
    const usp = new URLSearchParams();
    for (let i = 0; i < 500; i++) usp.append('tags', `tag-${i}`);
    const schema = queryParams({ tags: string().array() });
    const result = schema.safeParse(queryParamsFromSearchParams(usp));
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.tags).toHaveLength(500);
      expect(result.data.tags[0]).toBe('tag-0');
      expect(result.data.tags[499]).toBe('tag-499');
    }
  });

  it('a key present with no value (?flag=) and a value-less bare key (?bare) never crash queryParamsFromSearchParams', () => {
    const usp = new URLSearchParams('flag=&bare');
    const raw = queryParamsFromSearchParams(usp);
    expect(raw.flag).toBe('');
    expect(raw.bare).toBe('');
    const schema = queryParams({ flag: string().optional() });
    expect(() => schema.safeParse(raw)).not.toThrow();
  });

  it('__proto__ as a query key (crafted directly into a URLSearchParams) is dropped, never pollutes the global Object prototype', () => {
    const usp = new URLSearchParams();
    usp.set('__proto__', 'polluted');
    usp.set('q', 'ok');
    const schema = queryParams({ q: string() });
    const result = schema.safeParse(queryParamsFromSearchParams(usp));
    expect(result).toEqual({ success: true, data: { q: 'ok' } });
    expect(({} as any).polluted).toBeUndefined();
  });

  it('a very long single query value (100,000 chars) is validated correctly without hanging or crashing', () => {
    const usp = new URLSearchParams();
    usp.set('q', 'x'.repeat(100_000));
    const schema = queryParams({ q: string().maxLength(100) });
    const result = schema.safeParse(queryParamsFromSearchParams(usp));
    expect(result.success).toBe(false); // correctly rejected by maxLength, not hung or crashed
  });

  it('the same queryParams() schema instance reused across 50 "page navigations" with DIFFERENT query strings never cross-talks', async () => {
    const schema = queryParams({
      page: number().int().refine(async (v) => {
        await delay(Math.random() * 5);
        return v >= 0;
      }),
    });
    const calls = Array.from({ length: 50 }, async (_, i) => {
      const usp = new URLSearchParams();
      usp.set('page', String(i));
      return schema.safeParseAsync(queryParamsFromSearchParams(usp));
    });
    const results = await Promise.all(calls);
    results.forEach((r, i) => {
      expect(r.success).toBe(true);
      if (r.success) expect(r.data.page).toBe(i);
    });
  });

  it('createStaleGuard() + queryParams() models real debounced search-as-you-type: a slower stale query result is suppressed, the fresher one wins', async () => {
    const schema = queryParams({
      q: string().refine(async (v) => {
        // Simulates a slower remote lookup for the FIRST (soon-to-be-stale) keystroke.
        await delay(v === 'rea' ? 30 : 5);
        return true;
      }),
    });
    const guard = createStaleGuard<unknown>();
    const typeQuery = (q: string) => {
      const usp = new URLSearchParams();
      usp.set('q', q);
      return guard(schema.safeParseAsync(queryParamsFromSearchParams(usp)));
    };
    const stale = typeQuery('rea'); // user typed "rea"...
    const fresh = typeQuery('react'); // ...then quickly finished typing "react"
    const [staleResult, freshResult] = await Promise.all([stale, fresh]);
    expect(staleResult).toBeUndefined(); // superseded — a real UI must ignore this
    expect(freshResult).toEqual({ success: true, data: { q: 'react' } });
  });
});

describe('backend params stress — route params specifically, across all 6 adapters', () => {
  it('confirms the documented asymmetry: plain number() on params never coerces, but coerce.number() does (same rule as query, opposite default)', async () => {
    const app = express();
    app.get('/strict/:id', expressValidate({ params: object({ id: number() }) }), (req, res) => {
      res.json((req as any).validated.params);
    });
    app.get('/coerced/:id', expressValidate({ params: object({ id: coerce.number() }) }), (req, res) => {
      res.json((req as any).validated.params);
    });
    const strict = await request(app).get('/strict/42');
    expect(strict.status).toBe(400); // route params are always strings; plain number() rejects "42"
    const coerced = await request(app).get('/coerced/42');
    expect(coerced.status).toBe(200);
    expect(coerced.body).toEqual({ id: 42 });
  });

  it('a path-traversal-looking param value is treated as plain untrusted string data, validated normally, never given special filesystem meaning', async () => {
    const app = express();
    app.get('/files/:name', expressValidate({ params: object({ name: string().minLength(1) }) }), (req, res) => {
      res.json((req as any).validated.params);
    });
    const res = await request(app).get('/files/' + encodeURIComponent('../../etc/passwd'));
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ name: '../../etc/passwd' });
  });

  it('a very long param value (10,000 chars) is validated without crashing, rejected cleanly by maxLength', async () => {
    const app = express();
    app.get('/x/:id', expressValidate({ params: object({ id: string().maxLength(50) }) }), (req, res) => {
      res.json((req as any).validated.params);
    });
    const longId = 'a'.repeat(10_000);
    const res = await request(app).get('/x/' + longId);
    expect(res.status).toBe(400);
  });

  it('Express: one validate({params}) middleware instance, 30 concurrent requests with DIFFERENT param values never cross-talk', async () => {
    const app = express();
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const mw = expressValidate({ params: schema }); // ONE instance
    app.get('/items/:id', mw, (req, res) => {
      res.json((req as any).validated.params);
    });
    const calls = Array.from({ length: 30 }, (_, i) => request(app).get(`/items/item-${i}`));
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: `item-${i}` });
    });
  });

  it('Fastify: one validate({params}) preHandler instance, 30 concurrent requests with DIFFERENT param values never cross-talk', async () => {
    const app = Fastify();
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    app.get('/items/:id', { preHandler: fastifyValidate({ params: schema }) }, (req, reply) => {
      reply.send((req as any).validated.params);
    });
    const calls = Array.from({ length: 30 }, (_, i) => app.inject({ method: 'GET', url: `/items/item-${i}` }));
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ id: `item-${i}` });
    });
  });

  it('Koa: one validate({params}) middleware instance, 30 concurrent requests with DIFFERENT param values never cross-talk', async () => {
    const app = new Koa();
    const router = new KoaRouter();
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    router.get('/items/:id', koaValidate({ params: schema }), (ctx) => {
      ctx.body = (ctx.state as any).validated.params;
    });
    app.use(router.routes());
    const calls = Array.from({ length: 30 }, (_, i) => request(app.callback()).get(`/items/item-${i}`));
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: `item-${i}` });
    });
  });

  it('Hapi: one validate({params}) pre-handler instance, 30 concurrent requests with DIFFERENT param values never cross-talk', async () => {
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const fn = hapiValidate({ params: schema }); // ONE instance
    const server = Hapi.server();
    server.route({
      method: 'GET',
      path: '/items/{id}',
      options: { pre: [{ method: fn, assign: 'validated' }] },
      handler: (request) => (request.pre as any).validated.params,
    });
    try {
      const calls = Array.from({ length: 30 }, (_, i) => server.inject({ method: 'GET', url: `/items/item-${i}` }));
      const results = await Promise.all(calls);
      results.forEach((res, i) => {
        expect(res.statusCode).toBe(200);
        expect(res.result).toEqual({ id: `item-${i}` });
      });
    } finally {
      await server.stop();
    }
  });

  it('NestJS: one ValiValidPipe instance for @Param(), 30 concurrent transform() calls with different values never cross-talk', async () => {
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const pipe = new ValiValidPipe(schema);
    const metadata: ArgumentMetadata = { type: 'param', metatype: Object, data: 'id' };
    const calls = Array.from({ length: 30 }, (_, i) => pipe.transform({ id: `item-${i}` }, metadata));
    const results = await Promise.all(calls);
    results.forEach((r, i) => expect(r).toEqual({ id: `item-${i}` }));
  });

  it('Node (raw http): params passed per-call (from a real minimal router simulation), 30 concurrent requests with DIFFERENT param values never cross-talk', async () => {
    const schema = object({
      id: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const wrapped = withValidation({ params: schema }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.params));
    });
    // A minimal router: extracts :id from the URL itself, same shape a real caller would build.
    const server = http.createServer((req, res) => {
      const id = (req.url ?? '').split('/').pop();
      void wrapped(req, res, { id });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const calls = Array.from({ length: 30 }, (_, i) => {
        return new Promise<{ status: number; json: any }>((resolve, reject) => {
          const req = http.request({ port, method: 'GET', path: `/items/item-${i}` }, (res) => {
            let raw = '';
            res.on('data', (c) => (raw += c));
            res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) }));
          });
          req.on('error', reject);
          req.end();
        });
      });
      const results = await Promise.all(calls);
      results.forEach((res, i) => {
        expect(res.status).toBe(200);
        expect(res.json).toEqual({ id: `item-${i}` });
      });
    } finally {
      server.close();
    }
  });

  it('a __proto__ key crafted into a raw params object (Node adapter, caller-supplied) is dropped, never pollutes the global Object prototype', async () => {
    const schema = object({ id: string() });
    const wrapped = withValidation({ params: schema }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.params));
    });
    const server = http.createServer((req, res) => {
      const malicious = JSON.parse('{"id":"real-id","__proto__":{"polluted":"yes"}}');
      void wrapped(req, res, malicious);
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const result = await new Promise<{ status: number; json: any }>((resolve, reject) => {
        const req = http.request({ port, method: 'GET', path: '/' }, (res) => {
          let raw = '';
          res.on('data', (c) => (raw += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) }));
        });
        req.on('error', reject);
        req.end();
      });
      expect(result.status).toBe(200);
      expect(result.json).toEqual({ id: 'real-id' });
      expect(({} as any).polluted).toBeUndefined();
    } finally {
      server.close();
    }
  });

  it('body + query + params configured together and ALL THREE fail simultaneously — the error response reports all three independently in one response', async () => {
    const app = express();
    app.use(express.json());
    app.post(
      '/x/:id',
      expressValidate({
        body: object({ email: string().email() }),
        query: queryParams({ page: number().int() }),
        params: object({ id: string().minLength(10) }),
      }),
      (req, res) => {
        res.json((req as any).validated);
      }
    );
    const res = await request(app).post('/x/short?page=abc').send({ email: 'not-an-email' });
    expect(res.status).toBe(400);
    const keys = Object.keys(res.body.errors).sort();
    expect(keys).toEqual(['body', 'params', 'query']);
    expect(res.body.errors.body.email).toBeDefined();
    expect(res.body.errors.params.id).toBeDefined();
    expect(res.body.errors.query.page).toBeDefined();
  });
});
