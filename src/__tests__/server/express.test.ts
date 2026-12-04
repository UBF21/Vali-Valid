import { describe, it, expect, vi } from 'vitest';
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
  app.post(
    '/users-problem-details',
    validate({ body: object({ email: string().email() }) }, { problemDetails: true }),
    (req, res) => res.json((req as any).validated.body)
  );
  app.post(
    '/users-problem-details-custom',
    validate({ body: object({ email: string().email() }) }, { problemDetails: { title: 'Custom Title', detail: 'Custom detail.' } }),
    (req, res) => res.json((req as any).validated.body)
  );
  app.post(
    '/users-warning',
    validate({ body: object({ password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }) }) }),
    (req, res) => res.json({ data: (req as any).validated.body, warnings: (req as any).validatedWarnings })
  );
  app.post(
    '/users-flaky',
    validate({
      body: object({
        name: string().refine(async () => {
          throw new Error('db connection refused');
        }, 'unused'),
      }),
    }),
    (_req, res) => res.json({ unreachable: true })
  );
  // No custom error middleware registered on purpose — this exercises Express's own DEFAULT
  // error handler (triggered by `next(err)`), not a handler this library controls.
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

  it('an unconfigured source is never READ off req at all, not just discarded after reading', async () => {
    const touched: string[] = [];
    const makeTrackedReq = (configured: 'body' | 'query') => {
      const req: any = {};
      for (const key of ['body', 'query', 'params', 'headers']) {
        Object.defineProperty(req, key, {
          get() {
            touched.push(key);
            if (key === configured) return { name: 'Alice' };
            throw new Error(`${key} should never be read — it was not configured`);
          },
        });
      }
      return req;
    };

    const mw = validate({ body: object({ name: string() }) });
    const req = makeTrackedReq('body');
    let nextCalled = false;
    await mw(req, { status: () => ({ json: () => {} }) } as any, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(touched).toEqual(['body']);
  });

  it('options.problemDetails: true wraps the 400 body in the RFC 7807 envelope with Content-Type: application/problem+json', async () => {
    const res = await request(buildApp()).post('/users-problem-details').send({ email: 'nope' });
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

  it('options.problemDetails object overrides title/detail, keeps the default type', async () => {
    const res = await request(buildApp()).post('/users-problem-details-custom').send({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ type: 'about:blank', title: 'Custom Title', detail: 'Custom detail.' });
  });

  it('a warning-severity-only failure succeeds (200) and surfaces req.validatedWarnings (v4.7.2)', async () => {
    const res = await request(buildApp()).post('/users-warning').send({ password: 'longenough' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ data: { password: 'longenough' }, warnings: { body: { password: ['Weak (no uppercase)'] } } });
  });

  it('an async refine that throws responds 500 with a sanitized body, not Express\'s default handler leaking the real error (Express <5 has no automatic rejection forwarding, and its default error page serializes the raw error unless NODE_ENV=production + custom middleware)', async () => {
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
