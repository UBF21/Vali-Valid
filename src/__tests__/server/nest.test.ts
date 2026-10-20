import { describe, it, expect } from 'vitest';
import type { ArgumentMetadata } from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { ValiValidPipe } from '../../server/nest';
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

  it('metadata.type "custom" (what @Headers() reports) falls back to the explicit errorKey constructor arg', async () => {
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
});
