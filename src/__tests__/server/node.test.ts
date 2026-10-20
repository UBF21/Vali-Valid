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
