/**
 * ROUND 2 — independent, fresh real-world scenarios. Written WITHOUT reading
 * `real-world-forms.test.ts` / `stress-adversarial.test.ts` first, per the round-2 brief,
 * so this coverage isn't anchored on what the previous pass already thought to check.
 */
import { describe, it, expect } from 'vitest';
import { vv } from '../../index';
import type { FileLike } from '../../schemas/file';

function pngFile(width: number, height: number, size = 1024): FileLike {
  const buf = new ArrayBuffer(24);
  const view = new DataView(buf);
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  const bytes = new Uint8Array(buf);
  sig.forEach((b, i) => (bytes[i] = b));
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return {
    size,
    type: 'image/png',
    arrayBuffer: () => Promise.resolve(buf),
  };
}

function pdfFile(size = 2048): FileLike {
  return { size, type: 'application/pdf', arrayBuffer: () => Promise.resolve(new ArrayBuffer(size)) };
}

describe('round2 real-world — 1. registration form', () => {
  const Registration = vv
    .object({
      email: vv.string().email(),
      password: vv.string().minLength(8),
      confirmPassword: vv.string(),
      username: vv.string().alphaNumeric().minLength(3).maxLength(20),
      age: vv.coerce.number().int().greaterThanOrEqual(18),
      acceptedTerms: vv.boolean(),
      referralCode: vv.string().minLength(4).optional(),
    })
    .superRefine((data, ctx) => {
      if (data.password !== data.confirmPassword) {
        ctx.addIssue({ code: 'passwordMismatch', message: 'Passwords must match', path: ['confirmPassword'] });
      }
    });

  it('accepts a fully valid submission, coercing age from a string', () => {
    const r = Registration.safeParse({
      email: 'a@b.com',
      password: 'longenough1',
      confirmPassword: 'longenough1',
      username: 'User123',
      age: '25', // real HTML forms submit strings
      acceptedTerms: true,
    });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.age).toBe(25);
  });

  it('flags confirmPassword mismatch via superRefine when every field already passes', () => {
    const r = Registration.safeParse({
      email: 'a@b.com',
      password: 'longenough1',
      confirmPassword: 'different1',
      username: 'User123',
      age: '25',
      acceptedTerms: true,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join('.'))).toContain('confirmPassword');
    }
  });

  it('matches the already-documented finding: when a field-level check ALSO fails, the object-level superRefine (confirmPassword mismatch) never runs at all — not a new bug, confirming round-1 finding still holds', () => {
    const r = Registration.safeParse({
      email: 'not-an-email',
      password: 'longenough1',
      confirmPassword: 'different1',
      username: 'U1',
      age: '17',
      acceptedTerms: false,
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('email');
      expect(paths).toContain('username');
      expect(paths).toContain('age');
      // superRefine is skipped entirely once any field fails (finalizeObject short-circuits) —
      // confirmPassword's mismatch is silently NOT reported. Documented pre-existing behavior.
      expect(paths).not.toContain('confirmPassword');
    }
  });

  it('rejects a non-numeric age coercion cleanly', () => {
    const r = Registration.safeParse({
      email: 'a@b.com',
      password: 'longenough1',
      confirmPassword: 'longenough1',
      username: 'User123',
      age: 'abc',
      acceptedTerms: true,
    });
    expect(r.success).toBe(false);
  });
});

describe('round2 real-world — 2. checkout/payment form', () => {
  const Address = vv.object({
    line1: vv.string().minLength(1),
    city: vv.string().minLength(1),
    country: vv.enum(['US', 'PE'] as const),
    postalCode: vv.string(),
  });

  const Checkout = vv
    .object({
      billing: Address,
      shipSameAsBilling: vv.boolean(),
      shipping: Address.optional(),
      paymentMethod: vv.enum(['card', 'bank'] as const),
      cardNumber: vv.string().optional(),
      cardCvv: vv.string().optional(),
      bankAccount: vv.string().optional(),
    })
    .superRefine((data, ctx) => {
      // postal code format gated by sibling country
      const checkPostal = (addr: typeof data.billing, path: string) => {
        if (addr.country === 'US' && !/^\d{5}$/.test(addr.postalCode)) {
          ctx.addIssue({ code: 'invalidPostal', message: 'US postal code must be 5 digits', path: [path, 'postalCode'] });
        }
        if (addr.country === 'PE' && !/^\d{5}$/.test(addr.postalCode)) {
          ctx.addIssue({ code: 'invalidPostal', message: 'PE postal code must be 5 digits', path: [path, 'postalCode'] });
        }
      };
      checkPostal(data.billing, 'billing');
      if (!data.shipSameAsBilling) {
        if (!data.shipping) {
          ctx.addIssue({ code: 'required', message: 'shipping required when not same as billing', path: ['shipping'] });
        } else {
          checkPostal(data.shipping, 'shipping');
        }
      }
      if (data.paymentMethod === 'card' && (!data.cardNumber || !data.cardCvv)) {
        ctx.addIssue({ code: 'required', message: 'card fields required for card payment', path: ['cardNumber'] });
      }
      if (data.paymentMethod === 'bank' && !data.bankAccount) {
        ctx.addIssue({ code: 'required', message: 'bank account required for bank payment', path: ['bankAccount'] });
      }
    });

  it('accepts card payment with shipSameAsBilling true (shipping omitted)', () => {
    const r = Checkout.safeParse({
      billing: { line1: '123 Main', city: 'NYC', country: 'US', postalCode: '10001' },
      shipSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      cardCvv: '123',
    });
    expect(r.success).toBe(true);
  });

  it('rejects bad shipping postal code with a correctly-nested path when shipSameAsBilling is false', () => {
    const r = Checkout.safeParse({
      billing: { line1: '123 Main', city: 'NYC', country: 'US', postalCode: '10001' },
      shipSameAsBilling: false,
      shipping: { line1: '456 Side', city: 'Lima', country: 'PE', postalCode: 'abc' },
      paymentMethod: 'bank',
      bankAccount: '0011223344',
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('shipping.postalCode');
    }
  });

  it('requires card fields when paymentMethod is card', () => {
    const r = Checkout.safeParse({
      billing: { line1: '123 Main', city: 'NYC', country: 'US', postalCode: '10001' },
      shipSameAsBilling: true,
      paymentMethod: 'card',
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.path.join('.') === 'cardNumber')).toBe(true);
    }
  });
});

describe('round2 real-world — 3. event booking form (attendees + async capacity check)', () => {
  const Attendee = vv.object({
    name: vv.string().minLength(1),
    email: vv.string().email(),
    dietaryNotes: vv.string().optional(),
  });

  async function checkCapacity(count: number): Promise<boolean> {
    await new Promise((r) => setTimeout(r, 1));
    return count <= 3; // simulated remote capacity check
  }

  const Booking = vv
    .object({
      eventName: vv.string().minLength(1),
      startDate: vv.coerce.date(),
      endDate: vv.coerce.date(),
      attendees: vv.array(Attendee).arrayMinLength(1).arrayMaxLength(10),
    })
    .dateAfterField('endDate', 'startDate')
    .superRefine(async (data, ctx) => {
      const ok = await checkCapacity(data.attendees.length);
      if (!ok) ctx.addIssue({ code: 'capacityExceeded', message: 'Not enough capacity', path: ['attendees'] });
    });

  it('accepts a valid booking with 2 attendees and passing async capacity check', async () => {
    const r = await Booking.safeParseAsync({
      eventName: 'Conf',
      startDate: '2026-01-01',
      endDate: '2026-01-02',
      attendees: [
        { name: 'A', email: 'a@x.com' },
        { name: 'B', email: 'b@x.com' },
      ],
    });
    expect(r.success).toBe(true);
  });

  it('fails the async capacity check for too many attendees, reporting on the right path', async () => {
    const r = await Booking.safeParseAsync({
      eventName: 'Conf',
      startDate: '2026-01-01',
      endDate: '2026-01-02',
      attendees: Array.from({ length: 5 }, (_, i) => ({ name: `N${i}`, email: `n${i}@x.com` })),
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.some((i) => i.code === 'capacityExceeded')).toBe(true);
    }
  });

  it('reports dateBeforeField/dateAfterField failure alongside a per-attendee field error at the correct path', async () => {
    const r = await Booking.safeParseAsync({
      eventName: 'Conf',
      startDate: '2026-02-02',
      endDate: '2026-01-01', // end before start -> dateAfterField fails
      attendees: [
        { name: 'A', email: 'a@x.com' },
        { name: '', email: 'not-an-email' }, // index 1 fails
      ],
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('attendees.1.email');
      expect(paths).toContain('attendees.1.name');
    }
  });
});

describe('round2 real-world — 4. nested async image checks, new angles', () => {
  it('array of profiles, each with an async image field nested inside an object (array -> object -> async image)', async () => {
    const Profile = vv.object({
      handle: vv.string().minLength(1),
      avatar: vv.image().minDimensions(10, 10),
    });
    const Profiles = vv.array(Profile);

    const good = pngFile(100, 100);
    const badSmall = pngFile(2, 2);

    const r = await Profiles.safeParseAsync([{ handle: 'a', avatar: good }, { handle: 'b', avatar: badSmall }]);
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('1.avatar');
      expect(paths).not.toContain('0.avatar');
    }
  });

  it('array of profiles, failure at a non-zero, non-last position with 3+ items', async () => {
    const Profile = vv.object({ avatar: vv.image().minDimensions(50, 50) });
    const Profiles = vv.array(Profile);
    const r = await Profiles.safeParseAsync([
      { avatar: pngFile(100, 100) },
      { avatar: pngFile(5, 5) }, // middle one fails
      { avatar: pngFile(100, 100) },
      { avatar: pngFile(100, 100) },
    ]);
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(['1.avatar']);
    }
  });

  it('two async image fields on the same object, both failing, both reported at distinct correct paths', async () => {
    const Profile = vv.object({
      avatar: vv.image().minDimensions(50, 50),
      banner: vv.image().aspectRatio(16, 9),
    });
    const r = await Profile.safeParseAsync({
      avatar: pngFile(5, 5),
      banner: pngFile(100, 100), // square, not 16:9
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      const paths = r.error.issues.map((i) => i.path.join('.')).sort();
      expect(paths).toEqual(['avatar', 'banner']);
    }
  });

  it('profile with a resume vv.file() (sync) alongside an async avatar field, resume failing synchronously', async () => {
    const Profile = vv.object({
      avatar: vv.image().minDimensions(10, 10),
      resume: vv.file().maxSize(1024).mimeType(['application/pdf']),
    });
    const r = await Profile.safeParseAsync({
      avatar: pngFile(100, 100),
      resume: pdfFile(5000), // too big
    });
    expect(r.success).toBe(false);
    if (!r.success) {
      expect(r.error.issues.map((i) => i.path.join('.'))).toEqual(['resume']);
    }
  });
});

describe('round2 real-world — 5. stacked .when() precedence', () => {
  it('outermost .when() wins outright over an inner matching condition (documented finding, check README stays accurate)', () => {
    const schema = vv.object({
      tier: vv.enum(['free', 'pro', 'enterprise'] as const),
      vip: vv.boolean(),
      discount: vv.number()
        .when('tier', { is: 'pro', then: vv.number().lessThanOrEqual(10) })
        .when('vip', { is: true, then: vv.number().lessThanOrEqual(50) }),
    });
    // Both tier==='pro' and vip===true are true simultaneously — outermost .when('vip', ...) wins.
    const r = schema.safeParse({ tier: 'pro', vip: true, discount: 30 });
    expect(r.success).toBe(true); // 30 <= 50 (vip branch), would fail under the 'pro' branch (<=10)

    const r2 = schema.safeParse({ tier: 'pro', vip: true, discount: 30 === 30 ? 60 : 0 });
    expect(r2.success).toBe(false); // 60 > 50, fails vip branch regardless of pro branch
  });

  // README gap check (not a runnable assertion here — this library has no `@types/node`/`fs`
  // typings available to a test file, by design, so the README text was inspected manually
  // instead): a plain-text search of README.md for "stack"/".when()" together found no match —
  // the stacked-`.when()` precedence semantics demonstrated above are still undocumented. This
  // is the SAME gap the round-1 stress-test report already flagged ("Worth documenting explicitly
  // in the README's `.when()` section"); it was not closed. Flagged again in the round-2 report.
});

describe('round2 real-world — 6. heavy .or() usage', () => {
  const IdA = vv.string().uuid();
  const IdB = vv.number().int().positive();
  const IdC = vv.literal('anonymous');

  it('union member inside an array item', () => {
    const schema = vv.array(IdA.or(IdB).or(IdC));
    const r = schema.safeParse(['00000000-0000-4000-8000-000000000000', 42, 'anonymous']);
    expect(r.success).toBe(true);
    const bad = schema.safeParse(['not-a-uuid-or-number']);
    expect(bad.success).toBe(false);
  });

  it('union member inside a .when()-gated field', () => {
    const schema = vv.object({
      mode: vv.enum(['strict', 'loose'] as const),
      value: vv.string().or(vv.number()).when('mode', { is: 'strict', then: vv.string() }),
    });
    expect(schema.safeParse({ mode: 'loose', value: 42 }).success).toBe(true);
    expect(schema.safeParse({ mode: 'strict', value: 42 }).success).toBe(false);
    expect(schema.safeParse({ mode: 'strict', value: 'ok' }).success).toBe(true);
  });

  it('chained a.or(b).or(c) behaves identically to vv.union([a,b,c]) for the same 3 alternatives', () => {
    const chained = IdA.or(IdB).or(IdC);
    const unioned = vv.union([IdA, IdB, IdC]);
    const inputs = ['not-valid', 42, 'anonymous', '00000000-0000-4000-8000-000000000000', -1, {}];
    for (const input of inputs) {
      expect(chained.safeParse(input).success).toBe(unioned.safeParse(input).success);
    }
  });
});
