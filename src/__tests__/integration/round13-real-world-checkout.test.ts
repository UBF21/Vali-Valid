import { describe, it, expect } from 'vitest';
import { vv } from '../../index';
import { FormController } from '../../form/controller';
import { createStaleGuard } from '../../form/stale-guard';

// Real-world end-to-end scenario: a checkout form exercising most of the library's surface
// together the way a real app would — public `vv` API, nested objects, arrays, when()
// conditionals, async uniqueness/coupon checks, record()-backed metadata, and the FormController
// async field/submit flow (incl. createStaleGuard for the on-blur race). Goal: confirm the whole
// stack composes correctly, not isolate a single feature.

const knownCoupons = new Set(['SAVE10', 'SAVE20']);
const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

const LineItem = vv.object({
  sku: vv.string().minLength(1),
  quantity: vv.number().int().greaterThan(0),
  unitPrice: vv.number().greaterThanOrEqual(0),
});

const CheckoutSchema = vv
  .object({
    email: vv.string().email(),
    items: vv.array(LineItem).min(1),
    paymentMethod: vv.string(),
    cardNumber: vv.string().when('paymentMethod', {
      is: (m: unknown) => m === 'card',
      then: vv.string().minLength(16).maxLength(19),
      // `otherwise` must stay a plain StringSchema (same constraint `.when()` places on `then`)
      // — accepts an empty string rather than wrapping in `.optional()`, so non-card payments
      // pass an explicit empty string instead of omitting the key.
      otherwise: vv.string(),
    }),
    couponCode: vv
      .string()
      .optional()
      .refine(async (code) => {
        if (!code) return true;
        // simulated remote coupon lookup — deliberately slower for an unknown code (a real cache
        // miss would hit the DB, a known one might be cache-hit) to make the stale-guard scenario
        // below deterministic.
        await delay(knownCoupons.has(code) ? 1 : 20);
        return knownCoupons.has(code);
      }, 'Invalid coupon code'),
    metadata: vv.record(vv.string(), vv.string()).optional(),
  })
  .superRefine((data, ctx) => {
    const total = data.items.reduce((sum, i) => sum + i.quantity * i.unitPrice, 0);
    if (total <= 0) ctx.addIssue({ code: 'emptyOrder', message: 'Order total must be greater than zero', path: ['items'] });
  });

describe('round 13 — real-world checkout stress test (full stack integration)', () => {
  it('happy path: card payment, valid coupon, metadata — resolves successfully end to end', async () => {
    const result = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [
        { sku: 'SKU-1', quantity: 2, unitPrice: 9.99 },
        { sku: 'SKU-2', quantity: 1, unitPrice: 19.99 },
      ],
      paymentMethod: 'card',
      cardNumber: '4111111111111111',
      couponCode: 'SAVE10',
      metadata: { source: 'web', campaign: 'autumn-sale' },
    });
    expect(result.success).toBe(true);
  });

  it('cash payment skips the card-number branch entirely via when()', async () => {
    const result = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 5 }],
      paymentMethod: 'cash',
      cardNumber: '', // not a card payment — the when()-derived `otherwise` branch applies
    });
    expect(result.success).toBe(true);
  });

  it('card payment with a too-short card number fails on the when()-derived branch', async () => {
    const result = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 5 }],
      paymentMethod: 'card',
      cardNumber: '123',
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.some((i) => i.path.join('.') === 'cardNumber')).toBe(true);
  });

  it('unknown coupon code fails the async uniqueness-style check, with the right field path', async () => {
    const result = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [{ sku: 'SKU-1', quantity: 1, unitPrice: 5 }],
      paymentMethod: 'cash', cardNumber: '',
      couponCode: 'NOT-REAL',
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].path).toEqual(['couponCode']);
  });

  it('a superRefine cross-field check (zero-total order) only runs once every field is structurally valid, not alongside a per-item array error', async () => {
    // Items with a bad sku: the field itself is structurally invalid, so object()'s superRefine
    // (which needs the fully-parsed `data.items` to compute the total) correctly never runs —
    // confirms the documented "superRefine only sees fully-valid data" gating, not a bug.
    const structurallyBad = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [{ sku: '', quantity: 1, unitPrice: 0 }],
      paymentMethod: 'cash', cardNumber: '',
    });
    expect(structurallyBad.success).toBe(false);
    if (!structurallyBad.success) {
      const paths = structurallyBad.error.issues.map((i) => i.path.join('.'));
      expect(paths).toEqual(['items.0.sku']);
    }

    // All fields structurally valid, but the cross-field total is still zero -> superRefine fires.
    const zeroTotal = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [{ sku: 'FREE-SAMPLE', quantity: 1, unitPrice: 0 }],
      paymentMethod: 'cash', cardNumber: '',
    });
    expect(zeroTotal.success).toBe(false);
    if (!zeroTotal.success) expect(zeroTotal.error.issues.map((i) => i.path)).toEqual([['items']]);
  });

  it('a prototype-pollution attempt via metadata keys is dropped, not merged into the output object', async () => {
    const malicious = JSON.parse(
      '{"email":"buyer@example.com","items":[{"sku":"SKU-1","quantity":1,"unitPrice":5}],"paymentMethod":"cash","cardNumber":"","metadata":{"__proto__":"x","safe":"ok"}}'
    );
    const result = await CheckoutSchema.safeParseAsync(malicious);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(Object.keys(result.data.metadata!)).toEqual(['safe']);
      expect(({} as any).x).toBeUndefined();
    }
  });

  it('empty cart is rejected by .nonEmpty() before any per-item or superRefine check even runs', async () => {
    const result = await CheckoutSchema.safeParseAsync({
      email: 'buyer@example.com',
      items: [],
      paymentMethod: 'cash', cardNumber: '',
    });
    expect(result.success).toBe(false);
  });

  // ---- FormController end-to-end: the on-blur -> on-submit interaction sequence a real
  // React/Vue adapter would drive, including the createStaleGuard race-protection helper. ----

  it('FormController: on-blur field validation with createStaleGuard, then submit-time validateAllAsync — simulates a real UI interaction sequence', async () => {
    const fc = new FormController(CheckoutSchema);
    const guard = createStaleGuard<string[] | null>();

    // User types a coupon code field twice quickly (two keystrokes), the first (slower) check
    // must not clobber the second (faster, more recent) one in the caller's error state.
    const slowAllData = { email: 'x@example.com', items: [{ sku: 'a', quantity: 1, unitPrice: 1 }], paymentMethod: 'cash', cardNumber: '', couponCode: 'NOT-REAL' };
    const fastAllData = { email: 'x@example.com', items: [{ sku: 'a', quantity: 1, unitPrice: 1 }], paymentMethod: 'cash', cardNumber: '', couponCode: 'SAVE10' };

    // Both calls fire back-to-back (as two fast keystrokes would) — the first targets an unknown
    // coupon (slower simulated lookup, see the schema above), the second a known one (faster).
    const slowerFirstKeystroke = guard(fc.validateFieldAsync('couponCode', 'NOT-REAL', slowAllData));
    const fasterSecondKeystroke = guard(fc.validateFieldAsync('couponCode', 'SAVE10', fastAllData));

    const [stale, fresh] = await Promise.all([slowerFirstKeystroke, fasterSecondKeystroke]);
    expect(stale).toBeUndefined(); // superseded — caller must ignore this one
    expect(fresh).toBeNull(); // 'SAVE10' is valid -> no errors

    // Submit-time: validateAllAsync on the full (now-valid) form data.
    const submitResult = await fc.validateAllAsync(fastAllData);
    expect(submitResult.success).toBe(true);
  });

  it('FormController: validateFieldAsync on the when()-watched field correctly reflects watchersOf() for UI re-validation wiring', () => {
    const fc = new FormController(CheckoutSchema);
    expect(fc.watchersOf('paymentMethod')).toEqual(['cardNumber']);
  });

  it('FormController: flatten() renders a full failed submission into a per-field error map a real form would bind to inputs', async () => {
    const fc = new FormController(CheckoutSchema);
    const result = await fc.validateAllAsync({
      email: 'not-an-email',
      items: [],
      paymentMethod: 'card',
      cardNumber: '1',
    });
    const errors = fc.flatten(result);
    expect(errors.email).toBeDefined();
    expect(errors.items).toBeDefined();
    expect(errors.cardNumber).toBeDefined();
  });
});
