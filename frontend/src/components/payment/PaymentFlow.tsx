'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadStripe } from '@stripe/stripe-js/pure'; // pure = no <script> injected on import (avoids a hydration race); Stripe.js loads only when a key is set
import type { Stripe } from '@stripe/stripe-js';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { ApiError, apiFetch } from '@/lib/api';
import { money } from '@/lib/format';
import type { BookingPolicies, Payment, PaymentStart } from '@/lib/types';
import { Alert, Spinner } from '@/components/ui';
import { PolicySummary } from './PolicySummary';

/**
 * Shared payment step for flight AND hotel bookings (PAY-01, PAY-02, PAY-04).
 *
 *   1. show total, hold countdown and the booking's policies -> user ticks "I accept" (PAY-02)
 *   2. POST /api/payments -> clientSecret -> Stripe Elements card form (card data goes straight to
 *      Stripe, never to our servers)
 *   3. stripe.confirmPayment(...) -> then poll GET /api/payments/:id until the BACKEND says SUCCEEDED.
 *      The booking is confirmed only after the backend verified the payment with Stripe (PAY-01).
 *
 * Usage (e.g. after creating a hotel hold):  router.push(`/checkout/hotel/${booking._id}`)
 */

const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY ?? '';
// Loaded once per page load (Stripe's recommendation), only if a real test key is configured.
const stripePromise: Promise<Stripe | null> | null =
  PUBLISHABLE_KEY.startsWith('pk_test_') && PUBLISHABLE_KEY !== 'pk_test_xxx' ? loadStripe(PUBLISHABLE_KEY) : null;

type Step = 'policies' | 'card' | 'verifying';

export function PaymentFlow({ initial, successHref, backHref }: { initial: BookingPolicies; successHref: string; backHref: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const returningPaymentId = search.get('paymentId'); // set when Stripe redirected back (3-D Secure)

  const [accepted, setAccepted] = useState(!!initial.accepted);
  const [agree, setAgree] = useState(false);
  const [step, setStep] = useState<Step>(returningPaymentId ? 'verifying' : initial.accepted ? 'card' : 'policies');
  const [payment, setPayment] = useState<PaymentStart | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const remaining = useCountdown(initial.holdExpiresAt);
  const expired = remaining !== null && remaining <= 0;

  const finish = useCallback(() => {
    router.push(successHref);
    router.refresh();
  }, [router, successHref]);

  /** Asks the backend (which asks Stripe) until the payment is final. */
  const verify = useCallback(
    async (paymentId: string) => {
      setStep('verifying');
      setError('');
      for (let i = 0; i < 20; i++) {
        try {
          const p = await apiFetch<Payment>(`/api/payments/${paymentId}`);
          if (p.status === 'SUCCEEDED') return finish();
          if (p.status === 'FAILED') {
            setError(p.failureReason ?? 'Your payment did not go through. You can try again.');
            setPayment(null);
            return setStep('card');
          }
          if (p.status === 'CANCELLED') {
            setError('This payment was cancelled because the hold expired.');
            return setStep('card');
          }
        } catch (e) {
          if (e instanceof ApiError && e.status !== 503) {
            setError(e.text);
            return setStep('card');
          }
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
      setError('We are still waiting for the payment confirmation. Check "My bookings" in a minute - you will also get a notification.');
    },
    [finish],
  );

  // Coming back from a Stripe redirect: verify straight away.
  const verifiedReturn = useRef(false);
  useEffect(() => {
    if (returningPaymentId && !verifiedReturn.current) {
      verifiedReturn.current = true;
      void verify(returningPaymentId);
    }
  }, [returningPaymentId, verify]);

  // Once policies are accepted, create (or reuse) the PaymentIntent.
  const startingPayment = useRef(false);
  useEffect(() => {
    if (step !== 'card' || payment || expired || startingPayment.current) return;
    startingPayment.current = true;
    apiFetch<PaymentStart>('/api/payments', { method: 'POST', body: { bookingType: initial.bookingType, bookingId: initial.bookingId } })
      .then((p) => setPayment(p))
      .catch((e) => {
        if (e instanceof ApiError && e.status === 409 && /already paid/i.test(e.message)) return finish();
        setError(e instanceof ApiError ? e.text : 'Could not start the payment. Please try again.');
      })
      .finally(() => (startingPayment.current = false));
  }, [step, payment, expired, initial.bookingType, initial.bookingId, finish]);

  async function acceptPolicies() {
    if (!agree) return setError('Please tick the box to accept the policies before paying.');
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/bookings/${initial.bookingType}/${initial.bookingId}/accept-policies`, { method: 'POST' });
      setAccepted(true);
      setStep('card');
    } catch (e) {
      setError(e instanceof ApiError ? e.text : 'Could not save your acceptance. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  // ---------- states that end the flow ----------
  if (initial.status === 'CONFIRMED' || initial.status === 'COMPLETED') {
    return (
      <Alert kind="success">
        This booking is already paid. <Link href={successHref}>View your booking</Link>
      </Alert>
    );
  }
  if (initial.status !== 'PENDING_PAYMENT') {
    return (
      <Alert>
        This booking can no longer be paid (status: {initial.status.toLowerCase().replace('_', ' ')}). <Link href={backHref}>Start a new booking</Link>
      </Alert>
    );
  }

  return (
    <div className="stack">
      <div className="card row between">
        <div>
          <div className="card-meta">Booking reference</div>
          <strong>{initial.reference}</strong>
        </div>
        <div>
          <div className="card-meta">Total to pay</div>
          <strong style={{ fontSize: '1.25rem' }}>{money(initial.totalPrice, initial.currency)}</strong>
        </div>
        <HoldTimer remaining={remaining} />
      </div>

      {expired && step !== 'verifying' ? (
        <Alert>
          Your 10-minute hold has expired and the {initial.bookingType === 'flight' ? 'seats were' : 'rooms were'} released. <Link href={backHref}>Search again</Link>
        </Alert>
      ) : (
        <>
          <section className="card stack" aria-labelledby="policies-title">
            <h2 id="policies-title" style={{ margin: 0 }}>
              1. Booking policies
            </h2>
            <PolicySummary policies={initial.policies} currency={initial.currency} />
            {accepted ? (
              <p className="small" style={{ margin: 0, color: 'var(--success)' }}>
                ✓ You accepted these policies.
              </p>
            ) : (
              <div className="stack">
                <label className="checkbox">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  I have read and accept the cancellation{initial.bookingType === 'flight' ? ' and baggage' : ''} policies above.
                </label>
                <div>
                  <button type="button" className="btn" disabled={busy} onClick={acceptPolicies}>
                    {busy ? 'Saving…' : 'Accept and continue to payment'}
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="card stack" aria-labelledby="pay-title" style={{ opacity: accepted ? 1 : 0.55 }}>
            <h2 id="pay-title" style={{ margin: 0 }}>
              2. Payment
            </h2>
            <Alert kind="error">{error}</Alert>
            {!accepted ? (
              <p className="muted small" style={{ margin: 0 }}>
                Accept the policies first.
              </p>
            ) : step === 'verifying' ? (
              <Spinner text="Confirming your payment with the bank…" />
            ) : !stripePromise ? (
              <Alert>
                Card payments are not configured. Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY (pk_test_…) in frontend/.env.local and restart the frontend.
              </Alert>
            ) : !payment?.clientSecret ? (
              error ? (
                <button type="button" className="btn btn-ghost" onClick={() => setError('')}>
                  Try again
                </button>
              ) : (
                <Spinner text="Preparing secure payment…" />
              )
            ) : (
              <Elements stripe={stripePromise} options={{ clientSecret: payment.clientSecret, appearance: { theme: 'stripe' } }}>
                <CardForm
                  amountLabel={money(payment.amount, payment.currency)}
                  returnUrl={returnUrl(initial, payment.paymentId)}
                  onConfirmed={() => verify(payment.paymentId)}
                  onError={setError}
                />
              </Elements>
            )}
            <p className="small muted" style={{ margin: 0 }}>
              Test mode: use card 4242 4242 4242 4242, any future date and any CVC. 4000 0000 0000 0002 is declined.
            </p>
          </section>
        </>
      )}
    </div>
  );
}

/** The card form itself. Must live inside <Elements> to use the Stripe hooks. */
function CardForm({ amountLabel, returnUrl, onConfirmed, onError }: { amountLabel: string; returnUrl: string; onConfirmed: () => void; onError: (m: string) => void }) {
  const stripe = useStripe();
  const elements = useElements();
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setBusy(true);
    onError('');
    // redirect only happens for payment methods that need it (e.g. 3-D Secure); cards normally stay here
    const { error } = await stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: returnUrl } });
    if (error) {
      // card declined, wrong CVC, ... -> booking stays unconfirmed, the user can fix it and retry (PAY-01)
      onError(error.message ?? 'Your payment did not go through.');
      setBusy(false);
      return;
    }
    onConfirmed();
  }

  return (
    <form onSubmit={pay} className="stack" style={{ maxWidth: 520 }}>
      <PaymentElement onReady={() => setReady(true)} />
      {!ready && <Spinner text="Loading the secure card form…" />}
      <div>
        <button className="btn" disabled={!stripe || !ready || busy}>
          {busy ? 'Paying…' : `Pay ${amountLabel}`}
        </button>
      </div>
    </form>
  );
}

function returnUrl(b: BookingPolicies, paymentId: string) {
  if (typeof window === 'undefined') return '';
  return `${window.location.origin}/checkout/${b.bookingType}/${b.bookingId}?paymentId=${encodeURIComponent(paymentId)}`;
}

/** Seconds left on the 10-minute hold, updated every second (null = no hold). */
function useCountdown(until?: string) {
  const [now, setNow] = useState<number | null>(null); // null on the server -> no hydration mismatch
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  if (!until || now === null) return null;
  return Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
}

function HoldTimer({ remaining }: { remaining: number | null }) {
  if (remaining === null) return <div />;
  const m = Math.floor(remaining / 60);
  const s = String(remaining % 60).padStart(2, '0');
  const urgent = remaining < 120;
  return (
    <div aria-live="polite">
      <div className="card-meta">Held for you</div>
      <strong style={{ color: urgent ? 'var(--danger)' : undefined }}>{remaining > 0 ? `${m}:${s}` : 'Expired'}</strong>
    </div>
  );
}
