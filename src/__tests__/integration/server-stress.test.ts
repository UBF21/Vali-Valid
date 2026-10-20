import { describe, it, expect, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import Fastify from 'fastify';
import Koa from 'koa';
import koaBodyParser from 'koa-bodyparser';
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

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Adversarial/stress round for vali-valid/server — concurrency and malicious-input scenarios a
// real backend under real traffic hits, not single-request unit tests. Mirrors the bug classes
// found in earlier core-library stress rounds: shared mutable state across calls, prototype
// pollution, and malformed/oversized input crashing instead of failing cleanly.

describe('server stress: concurrency — a single middleware/pipe instance serves many concurrent requests correctly', () => {
  it('Express: one validate() middleware instance, 50 concurrent requests with DIFFERENT bodies and random async delays never cross-talk', async () => {
    const app = express();
    app.use(express.json());
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const mw = expressValidate({ body: schema }); // ONE instance, reused for every request below
    app.post('/echo', mw, (req, res) => {
      res.json((req as any).validated.body);
    });

    const calls = Array.from({ length: 50 }, (_, i) =>
      request(app).post('/echo').send({ id: i, name: `name-${i}` })
    );
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: i, name: `name-${i}` });
    });
  });

  it('Fastify: one validate() preHandler instance, 50 concurrent requests never cross-talk', async () => {
    const app = Fastify();
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const mw = fastifyValidate({ body: schema });
    app.post('/echo', { preHandler: mw }, (req, reply) => {
      reply.send((req as any).validated.body);
    });

    const calls = Array.from({ length: 50 }, (_, i) =>
      app.inject({ method: 'POST', url: '/echo', payload: { id: i, name: `name-${i}` } })
    );
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ id: i, name: `name-${i}` });
    });
  });

  it('NestJS: one ValiValidPipe instance, 50 concurrent transform() calls with different values and random delays never cross-talk', async () => {
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const pipe = new ValiValidPipe(schema); // ONE instance
    const metadata: ArgumentMetadata = { type: 'body', metatype: Object, data: undefined };

    const calls = Array.from({ length: 50 }, (_, i) => pipe.transform({ id: i, name: `name-${i}` }, metadata));
    const results = await Promise.all(calls);
    results.forEach((r, i) => {
      expect(r).toEqual({ id: i, name: `name-${i}` });
    });
  });

  it('Node (raw http): one withValidation() wrapper, 50 concurrent requests over real sockets never cross-talk', async () => {
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const wrapped = withValidation({ body: schema }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.body));
    });
    const server = http.createServer(wrapped);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;

    try {
      const calls = Array.from({ length: 50 }, (_, i) => {
        const payload = JSON.stringify({ id: i, name: `name-${i}` });
        return new Promise<{ status: number; json: any }>((resolve, reject) => {
          const req = http.request(
            { port, method: 'POST', path: '/echo', headers: { 'Content-Type': 'application/json' } },
            (res) => {
              let raw = '';
              res.on('data', (c) => (raw += c));
              res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) }));
            }
          );
          req.on('error', reject);
          req.write(payload);
          req.end();
        });
      });
      const results = await Promise.all(calls);
      results.forEach((res, i) => {
        expect(res.status).toBe(200);
        expect(res.json).toEqual({ id: i, name: `name-${i}` });
      });
    } finally {
      server.close();
    }
  });

  it('Koa: one validate() middleware instance, 50 concurrent requests with DIFFERENT bodies and random async delays never cross-talk', async () => {
    const app = new Koa();
    const router = new KoaRouter();
    app.use(koaBodyParser());
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const mw = koaValidate({ body: schema }); // ONE instance, reused for every request below
    router.post('/echo', mw, (ctx) => {
      ctx.body = (ctx.state as any).validated.body;
    });
    app.use(router.routes());

    const calls = Array.from({ length: 50 }, (_, i) =>
      request(app.callback()).post('/echo').send({ id: i, name: `name-${i}` })
    );
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ id: i, name: `name-${i}` });
    });
  });

  it('Hapi: one validate() pre-handler instance, 50 concurrent requests never cross-talk', async () => {
    const schema = object({
      id: number(),
      name: string().refine(async (v) => {
        await delay(Math.random() * 10);
        return v.length > 0;
      }),
    });
    const fn = hapiValidate({ body: schema }); // ONE instance, reused for every request below
    const server = Hapi.server();
    server.route({
      method: 'POST',
      path: '/echo',
      options: { pre: [{ method: fn, assign: 'validated' }] },
      handler: (request) => (request.pre as any).validated.body,
    });
    try {
      const calls = Array.from({ length: 50 }, (_, i) =>
        server.inject({ method: 'POST', url: '/echo', payload: { id: i, name: `name-${i}` } })
      );
      const results = await Promise.all(calls);
      results.forEach((res, i) => {
        expect(res.statusCode).toBe(200);
        expect(res.result).toEqual({ id: i, name: `name-${i}` });
      });
    } finally {
      await server.stop();
    }
  });
});

describe('server stress: mixed success/failure concurrency — a wrong response must never land on the wrong request', () => {
  it('Express: concurrent valid and invalid bodies on the same middleware resolve to the right outcome each', async () => {
    const app = express();
    app.use(express.json());
    const schema = object({ email: string().email() });
    app.post('/users', expressValidate({ body: schema }), (req, res) => {
      res.json((req as any).validated.body);
    });

    const inputs = Array.from({ length: 30 }, (_, i) => (i % 2 === 0 ? `ok${i}@example.com` : `bad-email-${i}`));
    const calls = inputs.map((email) => request(app).post('/users').send({ email }));
    const results = await Promise.all(calls);
    results.forEach((res, i) => {
      if (i % 2 === 0) {
        expect(res.status).toBe(200);
        expect(res.body).toEqual({ email: inputs[i] });
      } else {
        expect(res.status).toBe(400);
        expect(res.body.errors.body.email).toBeDefined();
      }
    });
  });
});

describe('server stress: prototype pollution across all 4 adapters', () => {
  it('Express: __proto__ in body is dropped, never pollutes the global Object prototype', async () => {
    const app = express();
    app.use(express.json());
    const schema = object({ name: string() });
    app.post('/x', expressValidate({ body: schema }), (req, res) => {
      res.json((req as any).validated.body);
    });
    const res = await request(app)
      .post('/x')
      .set('Content-Type', 'application/json')
      .send('{"name":"Alice","__proto__":{"polluted":"yes"}}');
    expect(res.status).toBe(200);
    expect(({} as any).polluted).toBeUndefined();
  });

  it('NestJS: __proto__ in the piped value is dropped, never pollutes the global Object prototype', async () => {
    const schema = object({ name: string() });
    const pipe = new ValiValidPipe(schema);
    const malicious = JSON.parse('{"name":"Alice","__proto__":{"polluted":"yes"}}');
    const result = await pipe.transform(malicious, { type: 'body', metatype: Object, data: undefined });
    expect(result).toEqual({ name: 'Alice' });
    expect(({} as any).polluted).toBeUndefined();
  });

  it('Node (raw http): __proto__ in a real JSON-over-the-wire body is dropped, never pollutes the global Object prototype', async () => {
    const schema = object({ name: string() });
    const wrapped = withValidation({ body: schema }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.body));
    });
    const server = http.createServer(wrapped);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const result = await new Promise<{ status: number; json: any }>((resolve, reject) => {
        const req = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (res) => {
          let raw = '';
          res.on('data', (c) => (raw += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) }));
        });
        req.on('error', reject);
        req.write('{"name":"Alice","__proto__":{"polluted":"yes"}}');
        req.end();
      });
      expect(result.status).toBe(200);
      expect(result.json).toEqual({ name: 'Alice' });
      expect(({} as any).polluted).toBeUndefined();
    } finally {
      server.close();
    }
  });

  it('Koa: __proto__ in a JSON body is rejected by koa-bodyparser\'s own parser (defense-in-depth BEFORE our middleware even runs) and never pollutes the global Object prototype', async () => {
    // koa-bodyparser parses JSON via @hapi/bourne, which rejects a literal "__proto__" key with
    // a SyntaxError at the parsing layer — our validate() middleware never even sees this input.
    // This is a stronger (earlier) guard than Express/Node's plain JSON.parse + our own
    // UNSAFE_KEYS stripping, confirmed here rather than assumed.
    const app = new Koa();
    app.silent = true; // suppress Koa's default console.error for the expected body-parser rejection below
    const router = new KoaRouter();
    app.use(koaBodyParser());
    const schema = object({ name: string() });
    router.post('/x', koaValidate({ body: schema }), (ctx) => {
      ctx.body = (ctx.state as any).validated.body;
    });
    app.use(router.routes());
    const res = await request(app.callback())
      .post('/x')
      .set('Content-Type', 'application/json')
      .send('{"name":"Alice","__proto__":{"polluted":"yes"}}');
    expect(res.status).toBe(400);
    expect(({} as any).polluted).toBeUndefined();
  });

  it('Hapi: __proto__ in a JSON payload is rejected by Hapi\'s own parser (also @hapi/bourne, defense-in-depth BEFORE our pre-handler even runs) and never pollutes the global Object prototype', async () => {
    const schema = object({ name: string() });
    const fn = hapiValidate({ body: schema });
    const server = Hapi.server();
    server.route({
      method: 'POST',
      path: '/x',
      options: { pre: [{ method: fn, assign: 'validated' }] },
      handler: (request) => (request.pre as any).validated.body,
    });
    try {
      const res = await server.inject({ method: 'POST', url: '/x', payload: '{"name":"Alice","__proto__":{"polluted":"yes"}}' });
      expect(res.statusCode).toBe(400);
      expect(({} as any).polluted).toBeUndefined();
    } finally {
      await server.stop();
    }
  });
});

describe('server stress: malicious/malformed input handled cleanly, never a crash or a hang', () => {
  afterEach(() => {
    expect(({} as any).polluted).toBeUndefined(); // guard against any test above leaking pollution
  });

  it('Node: a body sent in many small drip-fed chunks over the real socket is still parsed correctly (no truncation)', async () => {
    const schema = object({ big: string() });
    const wrapped = withValidation({ body: schema }, (req, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ length: (validated.body as any).big.length }));
    });
    const server = http.createServer(wrapped);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      const bigValue = 'x'.repeat(50_000);
      const payload = JSON.stringify({ big: bigValue });
      const result = await new Promise<{ status: number; json: any }>((resolve, reject) => {
        const req = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (res) => {
          let raw = '';
          res.on('data', (c) => (raw += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, json: JSON.parse(raw) }));
        });
        req.on('error', reject);
        // Write in small chunks with tiny delays to force the real TCP stream to deliver the
        // body across multiple 'data' events, not as one atomic write.
        let offset = 0;
        const chunkSize = 777;
        function writeNext() {
          if (offset >= payload.length) {
            req.end();
            return;
          }
          req.write(payload.slice(offset, offset + chunkSize));
          offset += chunkSize;
          setImmediate(writeNext);
        }
        writeNext();
      });
      expect(result.status).toBe(200);
      expect(result.json).toEqual({ length: 50_000 });
    } finally {
      server.close();
    }
  });

  it('Node: a deeply nested JSON body does not crash the server — rejects cleanly via the max-depth guard', async () => {
    const schema = object({ value: string() });
    const wrapped = withValidation({ body: schema }, (req, res, validated) => {
      res.writeHead(200);
      res.end('should not reach here');
    });
    const server = http.createServer(wrapped);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    const port = typeof address === 'object' && address ? address.port : 0;
    try {
      let nested: unknown = { value: 'x' };
      for (let i = 0; i < 2000; i++) nested = { nested };
      const payload = JSON.stringify(nested);
      const result = await new Promise<{ status: number }>((resolve, reject) => {
        const req = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (res) => {
          res.on('data', () => {});
          res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
        });
        req.on('error', reject);
        req.write(payload);
        req.end();
      });
      expect(result.status).toBe(400);
      // Server must still be alive and answer a normal request afterward (not crashed/hung).
      const followUp = await new Promise<{ status: number }>((resolve, reject) => {
        const req2 = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (res) => {
          res.on('data', () => {});
          res.on('end', () => resolve({ status: res.statusCode ?? 0 }));
        });
        req2.on('error', reject);
        req2.write(JSON.stringify({ value: 'ok' }));
        req2.end();
      });
      expect(followUp.status).toBe(200);
    } finally {
      server.close();
    }
  });

  it('error responses never leak a stack trace or internal file paths', async () => {
    const app = express();
    app.use(express.json());
    const schema = object({ email: string().email() });
    app.post('/x', expressValidate({ body: schema }), (req, res) => {
      res.json((req as any).validated.body);
    });
    const res = await request(app).post('/x').send({ email: 'not-an-email' });
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toMatch(/\.ts:\d+|\.js:\d+|at Object\.|node_modules/);
  });

  it('NestJS: a thrown error from an async refine propagates as a real rejection, not a silently-swallowed success', async () => {
    const schema = object({
      email: string().refine(async () => {
        throw new Error('db connection lost');
      }),
    });
    const pipe = new ValiValidPipe(schema);
    await expect(
      pipe.transform({ email: 'a@b.com' }, { type: 'body', metatype: Object, data: undefined })
    ).rejects.toThrow('db connection lost');
  });
});

describe('server stress: HTTP header case-insensitivity (headers source)', () => {
  it('Express: req.headers keys arrive lowercase regardless of how the client sent them, and still validate correctly', async () => {
    const app = express();
    const schema = object({ 'x-api-key': string().minLength(5) });
    app.get('/x', expressValidate({ headers: schema }), (req, res) => {
      res.json((req as any).validated.headers);
    });
    const res = await request(app).get('/x').set('X-API-KEY', 'secret123');
    expect(res.status).toBe(200);
    expect(res.body['x-api-key']).toBe('secret123');
  });
});
