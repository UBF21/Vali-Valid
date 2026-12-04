import { describe, it, expect, afterEach, vi } from 'vitest';
import Hapi from '@hapi/hapi';
import { validate } from '../../server/hapi';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';
import { number } from '../../schemas/number';
import { queryParams } from '../../queryparams/index';

let server: Hapi.Server | undefined;

afterEach(async () => {
  await server?.stop();
  server = undefined;
});

function buildServer(): Hapi.Server {
  server = Hapi.server();
  server.route({
    method: 'POST',
    path: '/users',
    options: { pre: [{ method: validate({ body: object({ email: string().email(), name: string() }) }), assign: 'validated' }] },
    handler: (request) => (request.pre as any).validated.body,
  });
  server.route({
    method: 'GET',
    path: '/search',
    options: { pre: [{ method: validate({ query: queryParams({ page: number().int() }) }), assign: 'validated' }] },
    handler: (request) => (request.pre as any).validated.query,
  });
  server.route({
    method: 'GET',
    path: '/users/{id}',
    options: { pre: [{ method: validate({ params: object({ id: string().minLength(5) }) }), assign: 'validated' }] },
    handler: (request) => (request.pre as any).validated.params,
  });
  return server;
}

describe('vali-valid/server/hapi', () => {
  it('passes a valid body through, exposed on request.pre.validated.body', async () => {
    const s = buildServer();
    const res = await s.inject({ method: 'POST', url: '/users', payload: { email: 'a@b.com', name: 'Alice' } });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual({ email: 'a@b.com', name: 'Alice' });
  });

  it('rejects an invalid body with 400 and the flattened error shape, never reaching the handler', async () => {
    const s = buildServer();
    const res = await s.inject({ method: 'POST', url: '/users', payload: { email: 'nope', name: 'Alice' } });
    expect(res.statusCode).toBe(400);
    expect(res.result).toEqual({ errors: { body: { email: ['Does not have email format.'] } } });
  });

  it('configuring only query never touches body — independent validation per route', async () => {
    const s = buildServer();
    const res = await s.inject({ method: 'GET', url: '/search?page=3' });
    expect(res.statusCode).toBe(200);
    expect(res.result).toEqual({ page: 3 });
  });

  it('configuring only params validates route params independently of body/query', async () => {
    const s = buildServer();
    const res = await s.inject({ method: 'GET', url: '/users/abc' }); // too short
    expect(res.statusCode).toBe(400);
    expect(res.result).toEqual({ errors: { params: { id: ['The field must have at least 5 characters.'] } } });
  });

  it('an unconfigured source is never READ off request at all, not just discarded after reading', async () => {
    const touched: string[] = [];
    const request: any = {};
    for (const key of ['payload', 'query', 'params', 'headers']) {
      Object.defineProperty(request, key, {
        get() {
          touched.push(key);
          if (key === 'payload') return { name: 'Alice' };
          throw new Error(`${key} should never be read — it was not configured`);
        },
      });
    }
    const fn = validate({ body: object({ name: string() }) });
    const fakeH = { response: (body: unknown) => ({ code: () => ({ takeover: () => ({ _body: body }) }) }) } as any;
    const result = await fn(request, fakeH);
    expect(result).toEqual({ body: { name: 'Alice' } });
    expect(touched).toEqual(['payload']);
  });

  it('configuring headers validates them independently of body/query/params', async () => {
    const s = Hapi.server();
    server = s;
    s.route({
      method: 'GET',
      path: '/x',
      options: { pre: [{ method: validate({ headers: object({ 'x-api-key': string().minLength(5) }) }), assign: 'validated' }] },
      handler: (request) => (request.pre as any).validated.headers,
    });
    const res = await s.inject({ method: 'GET', url: '/x', headers: { 'x-api-key': 'secret123' } });
    expect(res.statusCode).toBe(200);
    expect((res.result as any)['x-api-key']).toBe('secret123');
  });

  it('options.problemDetails: true wraps the 400 body in the RFC 7807 envelope with Content-Type: application/problem+json', async () => {
    const s = Hapi.server();
    server = s;
    s.route({
      method: 'POST',
      path: '/users',
      options: { pre: [{ method: validate({ body: object({ email: string().email() }) }, { problemDetails: true }), assign: 'validated' }] },
      handler: (request) => (request.pre as any).validated.body,
    });
    const res = await s.inject({ method: 'POST', url: '/users', payload: { email: 'nope' } });
    expect(res.statusCode).toBe(400);
    expect(res.headers['content-type']).toMatch(/application\/problem\+json/);
    expect(res.result).toEqual({
      type: 'about:blank',
      title: 'Validation Failed',
      status: 400,
      detail: 'One or more fields failed validation.',
      errors: { body: { email: ['Does not have email format.'] } },
    });
  });

  it('a failure mixing a blocking error with a warning on another field includes "warnings" in the response body (v4.7.2)', async () => {
    const s = Hapi.server();
    server = s;
    s.route({
      method: 'POST',
      path: '/users',
      options: {
        pre: [
          {
            method: validate({
              body: object({
                email: string().email(),
                password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }),
              }),
            }),
            assign: 'validated',
          },
        ],
      },
      handler: (request) => (request.pre as any).validated.body,
    });
    const res = await s.inject({ method: 'POST', url: '/users', payload: { email: 'nope', password: 'longenough' } });
    expect(res.statusCode).toBe(400);
    expect(res.result).toEqual({
      errors: { body: { email: ['Does not have email format.'] } },
      warnings: { body: { password: ['Weak (no uppercase)'] } },
    });
  });

  it('an async refine that throws responds 500 with a sanitized body (explicit catch, defense-in-depth over Hapi\'s own default)', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    const s = Hapi.server();
    server = s;
    s.route({
      method: 'POST',
      path: '/users-flaky',
      options: {
        pre: [
          {
            method: validate({
              body: object({
                name: string().refine(async () => {
                  throw new Error('db connection refused');
                }, 'unused'),
              }),
            }),
            assign: 'validated',
          },
        ],
      },
      handler: () => ({ unreachable: true }),
    });
    const res = await s.inject({ method: 'POST', url: '/users-flaky', payload: { name: 'Alice' } });
    expect(res.statusCode).toBe(500);
    expect(res.result).toEqual({ error: 'Internal validation error' });
    expect(JSON.stringify(res.result)).not.toMatch(/db connection refused/);
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0].join(' ')).toMatch(/db connection refused/);
    consoleError.mockRestore();
  });
});
