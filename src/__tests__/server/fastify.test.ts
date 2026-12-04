import { describe, it, expect, vi } from 'vitest';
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
  app.post(
    '/users-flaky',
    {
      preHandler: validate({
        body: object({
          name: string().refine(async () => {
            throw new Error('db connection refused');
          }, 'unused'),
        }),
      }),
    },
    (_req, reply) => reply.send({ unreachable: true })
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

  it('an unconfigured source is never READ off request at all, not just discarded after reading', async () => {
    const touched: string[] = [];
    const request: any = {};
    for (const key of ['body', 'query', 'params', 'headers']) {
      Object.defineProperty(request, key, {
        get() {
          touched.push(key);
          if (key === 'body') return { name: 'Alice' };
          throw new Error(`${key} should never be read — it was not configured`);
        },
      });
    }
    const mw = validate({ body: object({ name: string() }) });
    let sentBody: unknown;
    const reply: any = { status: () => reply, send: (b: unknown) => { sentBody = b; } };
    await mw(request, reply);
    expect(sentBody).toBeUndefined();
    expect(request.validated).toEqual({ body: { name: 'Alice' } });
    expect(touched).toEqual(['body']);
  });

  it('configuring params and headers together validates both independently of body/query', async () => {
    const app = Fastify();
    app.get(
      '/users/:id',
      {
        preHandler: validate({
          params: object({ id: string().minLength(5) }),
          headers: object({ 'x-api-key': string().minLength(5) }),
        }),
      },
      (req, reply) => {
        reply.send((req as any).validated);
      }
    );
    const ok = await app.inject({ method: 'GET', url: '/users/abcde', headers: { 'x-api-key': 'secret' } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ params: { id: 'abcde' }, headers: { 'x-api-key': 'secret' } });

    const badParams = await app.inject({ method: 'GET', url: '/users/ab', headers: { 'x-api-key': 'secret' } });
    expect(badParams.statusCode).toBe(400);
    expect(badParams.json().errors.params).toBeDefined();
  });

  it('options.problemDetails: true wraps the 400 body in the RFC 7807 envelope with Content-Type: application/problem+json', async () => {
    const app = Fastify();
    app.post('/users', { preHandler: validate({ body: object({ email: string().email() }) }, { problemDetails: true }) }, (req, reply) =>
      reply.send((req as any).validated.body)
    );
    const res = await app.inject({ method: 'POST', url: '/users', payload: { email: 'nope' } });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.json()).toEqual({
      type: 'about:blank',
      title: 'Validation Failed',
      status: 400,
      detail: 'One or more fields failed validation.',
      errors: { body: { email: ['Does not have email format.'] } },
    });
  });

  it('a warning-severity-only failure succeeds (200) and surfaces request.validatedWarnings (v4.7.2)', async () => {
    const app = Fastify();
    app.post(
      '/users',
      { preHandler: validate({ body: object({ password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }) }) }) },
      (req, reply) => reply.send({ data: (req as any).validated.body, warnings: (req as any).validatedWarnings })
    );
    const res = await app.inject({ method: 'POST', url: '/users', payload: { password: 'longenough' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ data: { password: 'longenough' }, warnings: { body: { password: ['Weak (no uppercase)'] } } });
  });

  it('an async refine that throws responds 500 with a sanitized body, not Fastify\'s default handler leaking the real error (confirmed to leak unconditionally otherwise)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const app = buildApp();
      const res = await app.inject({ method: 'POST', url: '/users-flaky', payload: { name: 'Alice' } });
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ error: 'Internal validation error' });
      expect(res.body).not.toMatch(/db connection refused/);
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0].join(' ')).toMatch(/db connection refused/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
