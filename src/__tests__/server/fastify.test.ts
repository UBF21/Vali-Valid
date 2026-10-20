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
