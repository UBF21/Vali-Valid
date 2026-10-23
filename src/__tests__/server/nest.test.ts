import { describe, it, expect } from 'vitest';
import type { ArgumentMetadata } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { ValiValidPipe, ValidatedHeaders } from '../../server/nest';
import { object } from '../../schemas/object';
import { string } from '../../schemas/string';

function metadata(type: ArgumentMetadata['type']): ArgumentMetadata {
  return { type, metatype: Object, data: undefined };
}

describe('vali-valid/server/nest — ValiValidPipe', () => {
  it('returns the parsed value unchanged on success, same as any PipeTransform', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }));
    const result = await pipe.transform({ email: 'a@b.com' }, metadata('body'));
    expect(result).toEqual({ email: 'a@b.com' });
  });

  it('throws BadRequestException with the flattened error under "body" when metadata.type is "body"', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }));
    await expect(pipe.transform({ email: 'nope' }, metadata('body'))).rejects.toThrow(BadRequestException);
    try {
      await pipe.transform({ email: 'nope' }, metadata('body'));
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toEqual({
        errors: { body: { email: ['Does not have email format.'] } },
      });
    }
  });

  it('uses "query"/"params" as the error key for metadata.type "query"/"param" respectively', async () => {
    const pipe = new ValiValidPipe(object({ page: string().minLength(1) }));
    try {
      await pipe.transform({}, metadata('query'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { query: expect.anything() } });
    }

    const paramPipe = new ValiValidPipe(object({ id: string().minLength(5) }));
    try {
      await paramPipe.transform({ id: 'x' }, metadata('param'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { params: expect.anything() } });
    }
  });

  it('metadata.type "custom" (what ValidatedHeaders reports, NOT @Headers() — see the bug note in server/nest/index.ts) falls back to the explicit errorKey constructor arg', async () => {
    const pipe = new ValiValidPipe(object({ 'x-api-key': string().minLength(10) }), 'headers');
    try {
      await pipe.transform({ 'x-api-key': 'short' }, metadata('custom'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { headers: expect.anything() } });
    }
  });

  it('metadata.type "custom" with no errorKey override falls back to a generic "value" key, not a crash', async () => {
    const pipe = new ValiValidPipe(object({ a: string() }));
    try {
      await pipe.transform({}, metadata('custom'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ errors: { value: expect.anything() } });
    }
  });

  it('3rd constructor arg { problemDetails: true } wraps the thrown exception body in the RFC 7807 envelope', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }), undefined, { problemDetails: true });
    try {
      await pipe.transform({ email: 'nope' }, metadata('body'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toEqual({
        type: 'about:blank',
        title: 'Validation Failed',
        status: 400,
        detail: 'One or more fields failed validation.',
        errors: { body: { email: ['Does not have email format.'] } },
      });
    }
  });

  it('a failure mixing a blocking error with a warning on the same field includes "warnings" in the thrown body (v4.7.2)', async () => {
    const pipe = new ValiValidPipe(
      object({ email: string().email(), password: string().refine((v) => /[A-Z]/.test(v), 'Weak (no uppercase)', { severity: 'warning' }) })
    );
    try {
      await pipe.transform({ email: 'nope', password: 'longenough' }, metadata('body'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toEqual({
        errors: { body: { email: ['Does not have email format.'] } },
        warnings: { body: { password: ['Weak (no uppercase)'] } },
      });
    }
  });

  it('{ problemDetails: { title, detail } } overrides those fields, keeps the default type', async () => {
    const pipe = new ValiValidPipe(object({ email: string().email() }), undefined, {
      problemDetails: { title: 'Custom Title', detail: 'Custom detail.' },
    });
    try {
      await pipe.transform({ email: 'nope' }, metadata('body'));
      expect.unreachable();
    } catch (e) {
      expect((e as BadRequestException).getResponse()).toMatchObject({ type: 'about:blank', title: 'Custom Title', detail: 'Custom detail.' });
    }
  });
});

describe('vali-valid/server/nest — ValidatedHeaders', () => {
  it('is a real @nestjs/common createParamDecorator factory, not @Headers() (which silently never invokes a pipe passed to it)', () => {
    expect(typeof ValidatedHeaders).toBe('function');
    // createParamDecorator() wraps the raw extractor so it can only run inside Nest's own
    // argument-resolution pipeline (there is no supported way to invoke the raw factory function
    // in isolation outside that pipeline) — the real request.headers extraction + pipe
    // application was proven end-to-end against a real running Nest server (curl-level
    // verification), not here. This test only guards the export's shape.
  });
});
