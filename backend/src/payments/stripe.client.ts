import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Stripe from 'stripe';
import { randomBytes } from 'crypto';

/**
 * The only Stripe calls this app makes. Keeping them behind one small interface means
 * the rest of the code never imports Stripe directly, and tests can swap in FakeStripe.
 */
export interface StripeLike {
  paymentIntents: {
    create(params: Stripe.PaymentIntentCreateParams, opts?: Stripe.RequestOptions): Promise<Stripe.PaymentIntent>;
    retrieve(id: string): Promise<Stripe.PaymentIntent>;
    cancel(id: string): Promise<Stripe.PaymentIntent>;
  };
  refunds: {
    create(params: Stripe.RefundCreateParams, opts?: Stripe.RequestOptions): Promise<Stripe.Refund>;
  };
  webhooks: {
    constructEvent(payload: Buffer | string, signature: string, secret: string): Stripe.Event;
  };
}

export const STRIPE = Symbol('STRIPE');

/**
 * Factory used by PaymentsModule:
 *  - STRIPE_SECRET_KEY=sk_test_...  -> real Stripe (TEST mode, PAY-01)
 *  - STRIPE_SECRET_KEY=sk_test_fake -> in-memory FakeStripe for offline tests (never in production)
 *  - anything else / missing        -> null: payment endpoints answer 503 with a clear message
 */
export function createStripeClient(config: ConfigService): StripeLike | null {
  const key = config.get<string>('stripe.secretKey');
  const log = new Logger('Stripe');
  if (key === 'sk_test_fake' && !config.get<boolean>('isProd')) {
    log.warn('Using FakeStripe (offline test mode) - no real Stripe calls are made');
    return new FakeStripe();
  }
  if (!key?.startsWith('sk_test_') || key === 'sk_test_xxx') {
    log.warn('STRIPE_SECRET_KEY is missing or not a TEST key - payments are disabled');
    return null;
  }
  return new Stripe(key) as unknown as StripeLike;
}

/** Zero-decimal currencies are charged in whole units (Stripe docs: "zero-decimal currencies"). */
const ZERO_DECIMAL = new Set(['BIF', 'CLP', 'DJF', 'GNF', 'JPY', 'KMF', 'KRW', 'MGA', 'PYG', 'RWF', 'UGX', 'VND', 'VUV', 'XAF', 'XOF', 'XPF']);
export const toMinorUnits = (amount: number, currency: string) =>
  ZERO_DECIMAL.has(currency.toUpperCase()) ? Math.round(amount) : Math.round(amount * 100);

// ---------------------------------------------------------------------------------------------
/**
 * Minimal in-memory imitation of the Stripe API, ONLY for automated tests without internet.
 * Webhook "signatures" are not checked: the payload is parsed as-is, and the event also updates
 * the fake's stored PaymentIntent so that retrieve() reflects it (like real Stripe would).
 */
export class FakeStripe implements StripeLike {
  private intents = new Map<string, Stripe.PaymentIntent>();
  private id = (p: string) => `${p}_fake_${randomBytes(8).toString('hex')}`;

  paymentIntents = {
    create: async (params: Stripe.PaymentIntentCreateParams) => {
      const id = this.id('pi');
      const pi = {
        id,
        object: 'payment_intent',
        amount: params.amount,
        currency: params.currency,
        status: 'requires_payment_method',
        client_secret: `${id}_secret_${randomBytes(6).toString('hex')}`,
        metadata: params.metadata ?? {},
        last_payment_error: null,
      } as unknown as Stripe.PaymentIntent;
      this.intents.set(id, pi);
      return pi;
    },
    retrieve: async (id: string) => {
      const pi = this.intents.get(id);
      if (!pi) throw new Error(`No such payment_intent: ${id}`);
      return pi;
    },
    cancel: async (id: string) => {
      const pi = await this.paymentIntents.retrieve(id);
      if (pi.status === 'succeeded') throw new Error('PaymentIntent already succeeded and cannot be canceled');
      (pi as { status: string }).status = 'canceled';
      return pi;
    },
  };

  refunds = {
    create: async (params: Stripe.RefundCreateParams) =>
      ({ id: this.id('re'), object: 'refund', amount: params.amount, status: 'succeeded', payment_intent: params.payment_intent }) as unknown as Stripe.Refund,
  };

  webhooks = {
    constructEvent: (payload: Buffer | string) => {
      const event = JSON.parse(payload.toString()) as Stripe.Event;
      const obj = event.data?.object as { object?: string; id?: string; status?: string; last_payment_error?: unknown };
      if (obj?.object === 'payment_intent' && obj.id && this.intents.has(obj.id)) {
        const pi = this.intents.get(obj.id)! as unknown as Record<string, unknown>;
        pi.status = obj.status;
        pi.last_payment_error = obj.last_payment_error ?? null;
      }
      return event;
    },
  };
}
