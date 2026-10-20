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
