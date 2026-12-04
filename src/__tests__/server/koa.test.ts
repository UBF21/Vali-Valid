import { describe, it, expect, vi } from 'vitest';
import Koa from 'koa';
import bodyParser from 'koa-bodyparser';
import Router from '@koa/router';
import request from 'supertest';
import { validate } from '../../server/koa';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { queryParams } from '../../queryparams/index';

function buildApp() {
  const app = new Koa();
  const router = new Router();
  app.use(bodyParser());

  router.post('/users', validate({ body: object({ email: string().email(), name: string() }) }), (ctx) => {
    ctx.body = (ctx.state as any).validated.body;
  });
  router.get('/search', validate({ query: queryParams({ page: number().int() }) }), (ctx) => {
    ctx.body = (ctx.state as any).validated.query;
  });
  router.get('/users/:id', validate({ params: object({ id: string().minLength(5) }) }), (ctx) => {
    ctx.body = (ctx.state as any).validated.params;
  });
  router.post(
    '/users-flaky',
    validate({
      body: object({
        name: string().refine(async () => {
          throw new Error('db connection refused');
        }, 'unused'),
      }),
    }),
    (ctx) => {
      ctx.body = { unreachable: true };
    }
  );

  app.use(router.routes());
  return app.callback();
}

describe('vali-valid/server/koa', () => {
  it('passes a valid body through, exposed on ctx.state.validated.body', async () => {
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

  it('an unconfigured source is never READ off ctx at all, not just discarded after reading', async () => {
    const touched: string[] = [];
    const ctx: any = { request: {}, state: {} };
    for (const key of ['query', 'params', 'headers']) {
      Object.defineProperty(ctx, key, {
        get() {
          touched.push(key);
          throw new Error(`${key} should never be read — it was not configured`);
        },
      });
    }
    Object.defineProperty(ctx.request, 'body', {
      get() {
        touched.push('body');
        return { name: 'Alice' };
      },
    });
    const mw = validate({ body: object({ name: string() }) });
    let nextCalled = false;
    await mw(ctx, async () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(ctx.state.validated).toEqual({ body: { name: 'Alice' } });
    expect(touched).toEqual(['body']);
  });

  it('configuring headers validates them independently of body/query/params', async () => {
    const app = new Koa();
    const router = new Router();
    router.get('/x', validate({ headers: object({ 'x-api-key': string().minLength(5) }) }), (ctx) => {
      ctx.body = (ctx.state as any).validated.headers;
    });
    app.use(router.routes());
    const res = await request(app.callback()).get('/x').set('X-API-KEY', 'secret123');
    expect(res.status).toBe(200);
    expect(res.body['x-api-key']).toBe('secret123');
  });

  it('options.problemDetails: true wraps the 400 body in the RFC 7807 envelope with Content-Type: application/problem+json', async () => {
    const app = new Koa();
    const router = new Router();
    app.use(bodyParser());
    router.post('/users', validate({ body: object({ email: string().email() }) }, { problemDetails: true }), (ctx) => {
      ctx.body = (ctx.state as any).validated.body;
    });
    app.use(router.routes());
    const res = await request(app.callback()).post('/users').send({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.body).toEqual({
      type: 'about:blank',
      title: 'Validation Failed',
      status: 400,
      detail: 'One or more fields failed validation.',
      errors: { body: { email: ['Does not have email format.'] } },
    });
  });

  it('a warning-severity-only failure succeeds (200) and surfaces ctx.state.validatedWarnings (v4.7.2)', async () => {
    const app = new Koa();
    const router = new Router();
    app.use(bodyParser());
    router.post(
      '/users',
      validate({ body: object({ password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }) }) }),
      (ctx) => {
        ctx.body = { data: (ctx.state as any).validated.body, warnings: (ctx.state as any).validatedWarnings };
      }
    );
    app.use(router.routes());
    const res = await request(app.callback()).post('/users').send({ password: 'longenough' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { password: 'longenough' }, warnings: { body: { password: ['Weak (no uppercase)'] } } });
  });

  it('an async refine that throws responds 500 with a sanitized body (explicit catch, defense-in-depth over Koa\'s own default)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await request(buildApp()).post('/users-flaky').send({ name: 'Alice' });
      expect(res.status).toBe(500);
      expect(res.body).toEqual({ error: 'Internal validation error' });
      expect(res.text).not.toMatch(/db connection refused/);
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0].join(' ')).toMatch(/db connection refused/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
