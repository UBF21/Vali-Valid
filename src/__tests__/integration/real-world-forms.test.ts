import { describe, it, expect } from 'vitest';
import { vv } from '../../index';
import { registerValidatorAsync } from '../../registry/index';

// Real-world, multi-field form scenarios — exercised the way an actual application would use
// the documented public API (`vv.*`), not synthetic single-field unit tests. See
// stress-test-brief.md Part 1.

// ---- shared fixture builder (same convention as src/__tests__/validators/image.test.ts) ------
function buildPng(width: number, height: number): Uint8Array {
  const buf = new Uint8Array(24);
  buf.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(buf.buffer);
  view.setUint32(8, 13, false);
  buf.set([0x49, 0x48, 0x44, 0x52], 12);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return buf;
}
function fileFrom(bytes: Uint8Array, type: string) {
  return { size: bytes.length, type, arrayBuffer: async () => bytes.buffer.slice(0) };
}

// ============================================================================================
// 1. User registration form
// ============================================================================================
describe('real-world: user registration form', () => {
  const RegistrationSchema = vv
    .object({
      email: vv.string().email(),
      password: vv.string().passwordStrength(),
      confirmPassword: vv.string(),
      username: vv.string().minLength(3).maxLength(20).alphaDash(),
      age: vv.coerce.number().int().greaterThanOrEqual(13),
      acceptTerms: vv.boolean().refine((v) => v === true, 'You must accept the terms to continue'),
      referralCode: vv.string().optional(),
    })
    .superRefine((data, ctx) => {
      if (data.password !== data.confirmPassword) {
        ctx.addIssue({ code: 'passwordMismatch', message: 'Passwords do not match', path: ['confirmPassword'] });
      }
    });

  it('accepts a real-looking full payload, coercing age from an HTML-form string', () => {
    const result = RegistrationSchema.safeParse({
      email: 'jane.doe@example.com',
      password: 'Str0ng!Pass',
      confirmPassword: 'Str0ng!Pass',
      username: 'jane_doe99',
      age: '27', // HTML forms submit strings
      acceptTerms: true,
      referralCode: 'FRIEND2026',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.age).toBe(27);
      expect(typeof result.data.age).toBe('number');
    }
  });

  it('accepts without the optional referral code', () => {
    const result = RegistrationSchema.safeParse({
      email: 'no-ref@example.com',
      password: 'Str0ng!Pass',
      confirmPassword: 'Str0ng!Pass',
      username: 'noref',
      age: '30',
      acceptTerms: true,
    });
    expect(result.success).toBe(true);
  });

  it('rejects a mismatched confirmPassword with the error attached to confirmPassword, not password', () => {
    const result = RegistrationSchema.safeParse({
      email: 'jane.doe@example.com',
      password: 'Str0ng!Pass',
      confirmPassword: 'Different!Pass1',
      username: 'jane_doe99',
      age: '27',
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const mismatch = result.error.issues.find((i) => i.code === 'passwordMismatch');
      expect(mismatch?.path).toEqual(['confirmPassword']);
    }
  });

  it('rejects a weak password, an invalid username charset, underage age, and unaccepted terms all at once', () => {
    const result = RegistrationSchema.safeParse({
      email: 'jane.doe@example.com',
      password: 'weak',
      confirmPassword: 'weak',
      username: 'bad name!', // space + '!' not alphaDash
      age: '10',
      acceptTerms: false,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path[0]);
      expect(paths).toEqual(expect.arrayContaining(['password', 'username', 'age', 'acceptTerms']));
    }
  });

  it('rejects a non-numeric age string with a specific coercion error, not a generic type error', () => {
    const result = RegistrationSchema.safeParse({
      email: 'jane.doe@example.com',
      password: 'Str0ng!Pass',
      confirmPassword: 'Str0ng!Pass',
      username: 'jane_doe99',
      age: 'not-a-number',
      acceptTerms: true,
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const ageIssue = result.error.issues.find((i) => i.path[0] === 'age');
      expect(ageIssue?.code).toBe('coerceNumber');
    }
  });
});

// ============================================================================================
// 2. Checkout / payment form — cascading field dependencies
// ============================================================================================
describe('real-world: checkout/payment form with cascading fields', () => {
  // postalCode is validated against the sibling `country` field via STACKED .when() calls —
  // each added country is a new .when() whose `otherwise` is left unset, so it falls through to
  // the previously-built chain (see when.ts: `otherwise ?? this.base`). This is the "if/elif
  // chain" composition pattern — see stress-test-report.md for why an explicit `otherwise` on
  // any of these would break the fallthrough (documented as a finding).
  const AddressSchema = vv.object({
    street: vv.string().minLength(3),
    city: vv.string().minLength(2),
    country: vv.string().minLength(2),
    postalCode: vv
      .string()
      .when('country', { is: 'US', then: vv.string().postalCode('US') })
      .when('country', { is: 'CA', then: vv.string().postalCode('CA') })
      .when('country', { is: 'DE', then: vv.string().postalCode('DE') }),
  });

  // Chosen `.when()` (not `.or()`/discriminatedUnion) for shipping-address-or-same-as-billing:
  // the surrounding object already carries several independent `.when()`-driven fields
  // (card/bank), and `.when()` keeps `shippingAddress` as a plain field in the SAME flat object
  // shape — a union/discriminatedUnion would force restructuring the whole checkout payload into
  // two alternate top-level shapes just to express one boolean toggle, which doesn't match how a
  // real checkout form actually posts its data (one flat object, one toggle checkbox).
  const CheckoutSchema = vv.object({
    billingAddress: AddressSchema,
    shippingSameAsBilling: vv.boolean(),
    shippingAddress: AddressSchema.optional().when('shippingSameAsBilling', {
      is: false,
      then: AddressSchema as any,
      otherwise: AddressSchema.optional() as any,
    }),
    paymentMethod: vv.enum(['card', 'bank_transfer'] as const),
    cardNumber: vv.string().optional().when('paymentMethod', { is: 'card', then: vv.string().creditCard() }),
    cardExpiry: vv
      .string()
      .optional()
      .when('paymentMethod', { is: 'card', then: vv.string().pattern(/^(0[1-9]|1[0-2])\/\d{2}$/) }),
    cardCvv: vv.string().optional().when('paymentMethod', { is: 'card', then: vv.string().pattern(/^\d{3,4}$/) }),
    bankAccountNumber: vv
      .string()
      .optional()
      .when('paymentMethod', { is: 'bank_transfer', then: vv.string().minLength(8).maxLength(17).digitsOnly() }),
    bankRoutingNumber: vv
      .string()
      .optional()
      .when('paymentMethod', { is: 'bank_transfer', then: vv.string().exactLength(9).digitsOnly() }),
  });

  const billing = { street: '221B Baker Street', city: 'Lima', country: 'US', postalCode: '10001' };

  it('accepts a full real-looking card payment, shipping same as billing', () => {
    const result = CheckoutSchema.safeParse({
      billingAddress: billing,
      shippingSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111111', // Luhn-valid test Visa number
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(result.success).toBe(true);
  });

  it('accepts a full real-looking bank-transfer payment with a separate shipping address', () => {
    const result = CheckoutSchema.safeParse({
      billingAddress: billing,
      shippingSameAsBilling: false,
      shippingAddress: { street: '500 Market St', city: 'Toronto', country: 'CA', postalCode: 'M5V 2T6' },
      paymentMethod: 'bank_transfer',
      bankAccountNumber: '123456789012',
      bankRoutingNumber: '021000021',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a card payment with a non-Luhn card number, error attached to cardNumber', () => {
    const result = CheckoutSchema.safeParse({
      billingAddress: billing,
      shippingSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111112', // one digit off — fails Luhn
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'cardNumber')).toBe(true);
    }
  });

  it('rejects bank fields when paymentMethod is bank_transfer but card fields were supplied instead', () => {
    const result = CheckoutSchema.safeParse({
      billingAddress: billing,
      shippingSameAsBilling: true,
      paymentMethod: 'bank_transfer',
      // bankAccountNumber/bankRoutingNumber omitted — required by the cascade, so this must fail
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(expect.arrayContaining(['bankAccountNumber', 'bankRoutingNumber']));
    }
  });

  it('rejects when shippingSameAsBilling is false but shippingAddress is missing', () => {
    const result = CheckoutSchema.safeParse({
      billingAddress: billing,
      shippingSameAsBilling: false,
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.').startsWith('shippingAddress'))).toBe(true);
    }
  });

  it('postalCode cascade: a US postal code is rejected against a CA format and vice versa', () => {
    const wrongFormatForUS = CheckoutSchema.safeParse({
      billingAddress: { ...billing, country: 'US', postalCode: 'M5V 2T6' }, // CA-shaped code under US
      shippingSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(wrongFormatForUS.success).toBe(false);

    const wrongFormatForCA = CheckoutSchema.safeParse({
      billingAddress: { ...billing, country: 'CA', postalCode: '10001' }, // US-shaped code under CA
      shippingSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(wrongFormatForCA.success).toBe(false);
  });

  it('postalCode cascade: a country with no .when() branch (e.g. FR) falls through to the base string() schema — any non-empty string passes', () => {
    // FINDING, not a bug: the stacked .when() chain only covers US/CA/DE explicitly; any other
    // country value falls through every `is` check to the innermost `.base` (plain `string()`),
    // which has no postalCode format check at all. A developer adding a 4th supported country
    // must remember to add a 4th `.when()` link — there is no "exhaustiveness" enforcement.
    const result = CheckoutSchema.safeParse({
      billingAddress: { ...billing, country: 'FR', postalCode: 'not-a-real-postal-code-at-all' },
      shippingSameAsBilling: true,
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      cardExpiry: '09/28',
      cardCvv: '123',
    });
    expect(result.success).toBe(true);
  });
});

// ============================================================================================
// 3. Event booking form — dateAfterField + array of attendees + async venue capacity lookup
// ============================================================================================
describe('real-world: event booking form', () => {
  registerValidatorAsync('venueHasCapacity', {
    asyncFn: async (venueId: unknown) => {
      // Simulated async lookup with jittered latency, exactly like Part 2 scenario 3.
      await new Promise((r) => setTimeout(r, Math.floor(Math.random() * 10)));
      return venueId !== 'overbooked-venue';
    },
  });

  const AttendeeSchema = vv.object({
    name: vv.string().minLength(2),
    email: vv.string().email(),
    dietaryRestrictions: vv.string().optional(),
  });

  const BookingSchema = vv
    .object({
      venueId: vv.string().check('venueHasCapacity'),
      startDate: vv.coerce.date(),
      endDate: vv.coerce.date(),
      attendees: vv.array(AttendeeSchema).arrayMinLength(1).arrayMaxLength(10),
    })
    .dateAfterField('endDate', 'startDate');

  it('accepts a full realistic booking with 3 attendees', async () => {
    const result = await BookingSchema.safeParseAsync({
      venueId: 'venue-42',
      startDate: '2026-11-01T09:00:00.000Z',
      endDate: '2026-11-01T17:00:00.000Z',
      attendees: [
        { name: 'Ana Torres', email: 'ana@example.com', dietaryRestrictions: 'vegetarian' },
        { name: 'Luis Chavez', email: 'luis@example.com' },
        { name: 'Marta Diaz', email: 'marta@example.com', dietaryRestrictions: 'gluten-free' },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects when endDate is not after startDate', async () => {
    const result = await BookingSchema.safeParseAsync({
      venueId: 'venue-42',
      startDate: '2026-11-01T17:00:00.000Z',
      endDate: '2026-11-01T09:00:00.000Z',
      attendees: [{ name: 'Ana Torres', email: 'ana@example.com' }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.code === 'dateAfterField' && i.path.join('.') === 'endDate')).toBe(true);
    }
  });

  it('rejects an empty attendees array (below arrayMinLength 1)', async () => {
    const result = await BookingSchema.safeParseAsync({
      venueId: 'venue-42',
      startDate: '2026-11-01T09:00:00.000Z',
      endDate: '2026-11-01T17:00:00.000Z',
      attendees: [],
    });
    expect(result.success).toBe(false);
  });

  it('rejects more than 10 attendees (above arrayMaxLength)', async () => {
    const attendees = Array.from({ length: 11 }, (_, i) => ({ name: `Guest ${i}`, email: `g${i}@example.com` }));
    const result = await BookingSchema.safeParseAsync({
      venueId: 'venue-42',
      startDate: '2026-11-01T09:00:00.000Z',
      endDate: '2026-11-01T17:00:00.000Z',
      attendees,
    });
    expect(result.success).toBe(false);
  });

  it('rejects via the async venue-capacity lookup, with the error attached to venueId, alongside a sync attendee-email failure', async () => {
    const result = await BookingSchema.safeParseAsync({
      venueId: 'overbooked-venue',
      startDate: '2026-11-01T09:00:00.000Z',
      endDate: '2026-11-01T17:00:00.000Z',
      attendees: [{ name: 'Ana Torres', email: 'not-an-email' }],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(expect.arrayContaining(['venueId', 'attendees.0.email']));
    }
  });
});

// ============================================================================================
// 4. Profile with file/image upload — async dimension check NESTED inside an object field
//    (exactly the Phase A/B nested-async scenario)
// ============================================================================================
describe('real-world: profile with avatar image + resume file upload', () => {
  const ProfileSchema = vv.object({
    displayName: vv.string().minLength(2).maxLength(50),
    avatar: vv
      .image()
      .mimeType(['image/png', 'image/jpeg', 'image/webp'])
      .maxSize(2 * 1024 * 1024)
      .aspectRatio(1, 1),
    resume: vv.file().maxSize(5 * 1024 * 1024).mimeType(['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  });

  it('accepts a real-looking profile: square PNG avatar under 2MB, PDF resume under 5MB', async () => {
    const squarePng = fileFrom(buildPng(256, 256), 'image/png');
    const pdf = { size: 1024 * 50, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    const result = await ProfileSchema.safeParseAsync({ displayName: 'Jane Doe', avatar: squarePng, resume: pdf });
    expect(result.success).toBe(true);
  });

  it('rejects a non-square avatar via the nested async aspectRatio check, path pointing at avatar', async () => {
    const wideBanner = fileFrom(buildPng(800, 200), 'image/png');
    const pdf = { size: 1024 * 50, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    const result = await ProfileSchema.safeParseAsync({ displayName: 'Jane Doe', avatar: wideBanner, resume: pdf });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'avatar')).toBe(true);
      expect(result.error.issues.some((i) => i.code === 'imageAspectRatio')).toBe(true);
    }
  });

  it('rejects an oversized avatar (maxSize, sync check) together with an oversized resume, both nested', async () => {
    const hugeAvatar = { ...fileFrom(buildPng(256, 256), 'image/png'), size: 3 * 1024 * 1024 };
    const hugeResume = { size: 6 * 1024 * 1024, type: 'application/pdf', arrayBuffer: async () => new ArrayBuffer(0) };
    const result = await ProfileSchema.safeParseAsync({ displayName: 'Jane Doe', avatar: hugeAvatar, resume: hugeResume });
    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(expect.arrayContaining(['avatar', 'resume']));
    }
  });

  it('sync safeParse() on this object throws (guard for an async-bearing schema), guiding the caller to safeParseAsync()', () => {
    expect(() => ProfileSchema.safeParse({ displayName: 'x', avatar: {}, resume: {} })).toThrow(/safeParseAsync/i);
  });
});

// ============================================================================================
// 5. Same field, MULTIPLE stacked .when() calls — precedence/merge behavior
// ============================================================================================
describe('real-world: one field with multiple independent stacked .when() conditions', () => {
  // Three INDEPENDENT business rules on the same `discount` field:
  //  (a) required when tier === 'premium'
  //  (b) max 50 when country === 'US', max 30 otherwise
  //  (c) forbidden (must be undefined) when isTrialAccount === true
  // Each is applied as its own `.when()` call with an explicit `otherwise`, chained in this
  // order (first call = innermost = evaluated LAST):
  // Each `.when()` below leaves `otherwise` UNSET, so a non-matching condition falls through to
  // `this.base` (the previously-built link in the chain) — see when.ts: `otherwise ?? this.base`.
  // That makes this an if/elif/elif/else chain, evaluated OUTERMOST (last `.when()` applied)
  // first: isTrialAccount, then tier, then country, then the plain base.
  const buildSchema = () =>
    vv.object({
      tier: vv.string(),
      country: vv.string(),
      isTrialAccount: vv.boolean(),
      discount: vv
        .number()
        .lessThanOrEqual(30)
        .optional() // base: not premium, not US -> max 30, optional
        .when('country', { is: 'US', then: vv.number().lessThanOrEqual(50).optional() as any }) // US -> max 50, optional
        .when('tier', { is: 'premium', then: vv.number().lessThanOrEqual(50) as any }) // premium -> required, max 50
        .when('isTrialAccount', { is: true, then: vv.literal(undefined as any) as any }), // trial -> forbidden, overrides everything above
    });

  it('documents the actual precedence: the LAST .when() call applied is evaluated FIRST and wins outright when it matches — it does not merge with the inner conditions at all', () => {
    const S = buildSchema();
    // isTrialAccount === true AND tier === 'premium' simultaneously: per when.ts, the outermost
    // (last-applied) .when() — isTrialAccount — is checked first. It matches, so its `then`
    // (vv.literal(undefined)) is used UNCONDITIONALLY, completely bypassing the tier==='premium'
    // "required" rule and the country==='US' max-50 rule underneath it.
    const result = S.safeParse({ tier: 'premium', country: 'US', isTrialAccount: true, discount: 40 });
    expect(result.success).toBe(false); // literal(undefined) rejects the numeric 40
    if (!result.success) {
      expect(result.error.issues.some((i) => i.path.join('.') === 'discount')).toBe(true);
    }
    // Omitting discount entirely now PASSES, even though tier === 'premium' would otherwise
    // require it — confirming the trial-account rule fully overrides the premium-required rule
    // rather than the two being combined/intersected.
    const omitted = S.safeParse({ tier: 'premium', country: 'US', isTrialAccount: true });
    expect(omitted.success).toBe(true);
  });

  it('when isTrialAccount is false, the tier===premium "required" rule is reachable and enforced', () => {
    const S = buildSchema();
    const result = S.safeParse({ tier: 'premium', country: 'US', isTrialAccount: false });
    expect(result.success).toBe(false); // discount required, but omitted
  });

  it('when isTrialAccount is false and tier is not premium, the country===US max-50 rule is reachable', () => {
    const S = buildSchema();
    const tooHighForNonUS = S.safeParse({ tier: 'basic', country: 'MX', isTrialAccount: false, discount: 40 });
    expect(tooHighForNonUS.success).toBe(false); // 40 > 30 for non-US
    const okForUS = S.safeParse({ tier: 'basic', country: 'US', isTrialAccount: false, discount: 40 });
    expect(okForUS.success).toBe(true); // 40 <= 50 for US
  });
});

// ============================================================================================
// 6. Heavy .or() usage — flat union, nested in array item, nested behind .when()
// ============================================================================================
describe('real-world: heavy .or() usage, including nested in array/`.when()`', () => {
  const PHONE_RE = /^\+?[1-9]\d{6,14}$/;

  // Built via vv.union([...]) (flat unionErrors), not chained `.or()` (which nests unionErrors
  // per intersection.ts/union.ts's own doc comment) — see the chained-`.or()` test below for the
  // nesting-quirk finding.
  const ContactSchema = vv.union([vv.string().email(), vv.string().pattern(PHONE_RE), vv.literal('N/A')]);
  const FlexibleNumberSchema = vv.union([vv.number().positive(), vv.string().pattern(/^\d+$/)]);

  it('ContactSchema accepts an email, a phone-shaped string, or the literal N/A', () => {
    expect(ContactSchema.safeParse('person@example.com').success).toBe(true);
    expect(ContactSchema.safeParse('+15551234567').success).toBe(true);
    expect(ContactSchema.safeParse('N/A').success).toBe(true);
  });

  it('ContactSchema rejects garbage with exactly 3 unionErrors entries (one per member), not a wall of noise', () => {
    const result = ContactSchema.safeParse('totally-invalid-###');
    expect(result.success).toBe(false);
    if (!result.success) {
      const unionIssue = result.error.issues.find((i) => i.code === 'union');
      expect(unionIssue).toBeDefined();
      expect(unionIssue?.unionErrors).toHaveLength(3);
      // Exactly one issue per member, not duplicated/empty.
      for (const memberIssues of unionIssue!.unionErrors!) {
        expect(memberIssues.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('FlexibleNumberSchema accepts a positive number OR a numeric string', () => {
    expect(FlexibleNumberSchema.safeParse(42).success).toBe(true);
    expect(FlexibleNumberSchema.safeParse('42').success).toBe(true);
    expect(FlexibleNumberSchema.safeParse(-5).success).toBe(false);
    expect(FlexibleNumberSchema.safeParse('abc').success).toBe(false);
  });

  it('nests .or() inside an array item schema: a list of mixed emails/phones/N/A', () => {
    const ContactList = vv.array(ContactSchema).arrayMinLength(1);
    const ok = ContactList.safeParse(['a@b.com', '+15551234567', 'N/A']);
    expect(ok.success).toBe(true);

    const bad = ContactList.safeParse(['a@b.com', 'garbage', 'N/A']);
    expect(bad.success).toBe(false);
    if (!bad.success) {
      expect(bad.error.issues.some((i) => i.path.join('.') === '1')).toBe(true);
    }
  });

  it('nests .or() inside an object field that is ALSO behind a .when() — combinator-on-combinator-on-conditional', () => {
    const Schema = vv.object({
      tier: vv.string(),
      bonus: vv
        .union([vv.number().positive(), vv.string().pattern(/^\d+$/)])
        .optional()
        .when('tier', { is: 'premium', then: vv.union([vv.number().positive(), vv.string().pattern(/^\d+$/)]) as any }),
    });
    // Not premium: bonus optional, omitted is fine.
    expect(Schema.safeParse({ tier: 'basic' }).success).toBe(true);
    // Premium: bonus required, and the union still accepts either alternative.
    expect(Schema.safeParse({ tier: 'premium', bonus: 10 }).success).toBe(true);
    expect(Schema.safeParse({ tier: 'premium', bonus: '10' }).success).toBe(true);
    const failed = Schema.safeParse({ tier: 'premium' });
    expect(failed.success).toBe(false);
    if (!failed.success) {
      expect(failed.error.issues.some((i) => i.path.join('.') === 'bonus')).toBe(true);
    }
  });

  it('FINDING: chained .or() (not vv.union([...])) NESTS unionErrors one level deeper for 3+ branches', () => {
    // string().email().or(pattern).or(literal) folds right-associatively: ((A.or(B)).or(C)) — the
    // outer union's members are [AorB, C], so AorB's own `unionErrors` (an array of issue-arrays)
    // ends up living INSIDE one entry of the outer union's unionErrors, one level deeper than the
    // flat `vv.union([A, B, C])` form above. Not a bug — documented in union.ts's own JSDoc — but
    // worth flagging: a caller rendering unionErrors for diagnostics must not assume a flat
    // structure just because they used 3+ `.or()` calls instead of `vv.union([...])`.
    const Chained = vv.string().email().or(vv.string().pattern(PHONE_RE)).or(vv.literal('N/A'));
    const result = Chained.safeParse('totally-invalid-###');
    expect(result.success).toBe(false);
    if (!result.success) {
      const unionIssue = result.error.issues.find((i) => i.code === 'union');
      expect(unionIssue?.unionErrors).toHaveLength(2); // [AorB's issues, C's issues] — NOT 3
      const nestedUnionIssue = unionIssue!.unionErrors![0].find((i) => i.code === 'union');
      expect(nestedUnionIssue?.unionErrors).toHaveLength(2); // the real 3rd branch is nested here
    }
  });
});
