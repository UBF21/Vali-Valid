import { describe, it, expect, afterEach, vi } from 'vitest';
import * as http from 'node:http';
import { EventEmitter } from 'node:events';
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

  it('a completely empty body (zero bytes) resolves to undefined, letting the schema\'s own required/optional semantics decide', async () => {
    const port = await listen(
      withValidation({ body: object({ name: string() }).optional() as any }, (req, res, validated) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ body: validated.body ?? null }));
      })
    );
    const res = await new Promise<{ status: number; json: any }>((resolve, reject) => {
      const req = http.request({ port, method: 'POST', path: '/' }, (response) => {
        let raw = '';
        response.on('data', (c) => (raw += c));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, json: raw ? JSON.parse(raw) : undefined }));
      });
      req.on('error', reject);
      req.end(); // no body written at all
    });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ body: null });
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

  it('a body exceeding maxBodyBytes is rejected with 413 instead of being buffered without limit', async () => {
    const port = await listen(
      withValidation(
        { body: object({ big: string() }) },
        (req, res, validated) => {
          res.writeHead(200);
          res.end('should not reach here');
        },
        { maxBodyBytes: 50 }
      )
    );
    const res = await request(port, { method: 'POST', path: '/', body: { big: 'x'.repeat(100) } });
    expect(res.status).toBe(413);
    expect(res.json).toEqual({ errors: { body: { '': ['Request body exceeds the maximum allowed size.'] } } });
  });

  it('a body within the default maxBodyBytes (no options passed) is accepted normally', async () => {
    const port = await listen(
      withValidation({ body: object({ name: string() }) }, (req, res, validated) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(validated.body));
      })
    );
    const res = await request(port, { method: 'POST', path: '/', body: { name: 'Alice' } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ name: 'Alice' });
  });

  it('the server stays alive and answers a normal request after rejecting an oversized one', async () => {
    const port = await listen(
      withValidation(
        { body: object({ big: string() }) },
        (req, res, validated) => {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify(validated.body));
        },
        { maxBodyBytes: 50 }
      )
    );
    const rejected = await request(port, { method: 'POST', path: '/', body: { big: 'x'.repeat(100) } });
    expect(rejected.status).toBe(413);
    const ok = await request(port, { method: 'POST', path: '/', body: { big: 'ok' } });
    expect(ok.status).toBe(200);
  });

  it('options.problemDetails: true wraps the 400 body in the RFC 7807 envelope with Content-Type: application/problem+json', async () => {
    const port = await listen(
      withValidation(
        { body: object({ email: string().email() }) },
        (req, res, validated) => {
          res.writeHead(200);
          res.end('should not reach here');
        },
        { problemDetails: true }
      )
    );
    const res = await new Promise<{ status: number; contentType?: string; json: any }>((resolve, reject) => {
      const req = http.request({ port, method: 'POST', path: '/', headers: { 'Content-Type': 'application/json' } }, (response) => {
        let raw = '';
        response.on('data', (c) => (raw += c));
        response.on('end', () => resolve({ status: response.statusCode ?? 0, contentType: response.headers['content-type'], json: raw ? JSON.parse(raw) : undefined }));
      });
      req.on('error', reject);
      req.write(JSON.stringify({ email: 'nope' }));
      req.end();
    });
    expect(res.status).toBe(400);
    expect(res.contentType).toMatch(/application\/problem\+json/);
    expect(res.json).toEqual({
      type: 'about:blank',
      title: 'Validation Failed',
      status: 400,
      detail: 'One or more fields failed validation.',
      errors: { body: { email: ['Does not have email format.'] } },
    });
  });

  it('a warning-severity-only failure succeeds (200) and passes warnings as the handler\'s 4th argument (v4.7.2)', async () => {
    const port = await listen(
      withValidation({ body: object({ password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }) }) }, (req, res, validated, warnings) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: validated.body, warnings }));
      })
    );
    const res = await request(port, { method: 'POST', path: '/', body: { password: 'longenough' } });
    expect(res.status).toBe(200);
    expect(res.json).toEqual({ data: { password: 'longenough' }, warnings: { body: { password: ['Weak (no uppercase)'] } } });
  });

  it('an unconfigured headers source is never READ off req, even though it exists on every real IncomingMessage', async () => {
    class FakeReq extends EventEmitter {
      url = '/';
    }
    const fakeReq = new FakeReq();
    const req = fakeReq as unknown as http.IncomingMessage;
    let headersTouched = false;
    Object.defineProperty(req, 'headers', {
      get() {
        headersTouched = true;
        throw new Error('headers should never be read — it was not configured');
      },
    });
    const wrapped = withValidation({ body: object({ name: string() }) }, (r, res, validated) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(validated.body));
    });
    let sent = '';
    const fakeRes = { writeHead: () => {}, end: (s: string) => { sent = s; } } as unknown as http.ServerResponse;
    const promise = wrapped(req, fakeRes);
    fakeReq.emit('data', Buffer.from(JSON.stringify({ name: 'Alice' })));
    fakeReq.emit('end');
    await promise;
    expect(headersTouched).toBe(false);
    expect(JSON.parse(sent)).toEqual({ name: 'Alice' });
  });

  it('an async refine that throws responds 500 instead of hanging the connection (no framework net on raw http)', async () => {
    const flaky = object({
      name: string().refine(async () => {
        throw new Error('db connection refused');
      }, 'unused'),
    });
    const port = await listen(
      withValidation({ body: flaky }, (req, res, validated) => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(validated.body));
      })
    );
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const res = await request(port, { method: 'POST', path: '/', body: { name: 'Alice' } });
      expect(res.status).toBe(500);
      // Deliberately generic — the thrown error may carry infra detail (DB host, internal message)
      // that must not leak to an unauthenticated HTTP caller.
      expect(res.json).toEqual({ error: 'Internal validation error' });
      expect(JSON.stringify(res.json)).not.toMatch(/db connection refused/);
      // ... but it must not vanish entirely either — an operator needs SOMETHING to diagnose the
      // real failure with (post-review fix, second pass: a prior version of this fix caught the
      // exception with no logging at all, a silent failure in the opposite direction).
      expect(consoleError).toHaveBeenCalledTimes(1);
      expect(consoleError.mock.calls[0].join(' ')).toMatch(/db connection refused/);
    } finally {
      consoleError.mockRestore();
    }
  });
});
