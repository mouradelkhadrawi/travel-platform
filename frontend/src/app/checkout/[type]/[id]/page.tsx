import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PaymentFlow } from '@/components/payment/PaymentFlow';
import { ServerError } from '@/components/ServerError';
import { serverFetch } from '@/lib/server';
import type { BookingPolicies, BookingType } from '@/lib/types';

/**
 * PAY-01/02: shared checkout for a held booking - /checkout/flight/<id> or /checkout/hotel/<id>.
 * Private and per-user, so dynamic SSR (cookies are read inside <Suspense>).
 */
export const metadata: Metadata = { title: 'Payment', robots: { index: false } };

type Params = Promise<{ type: string; id: string }>;

const AFTER_PAY: Record<BookingType, { success: (id: string) => string; back: string }> = {
  flight: { success: (id) => `/my/bookings/flights/${id}?paid=1`, back: '/flights' },
  hotel: { success: (id) => `/my/bookings/hotels/${id}?paid=1`, back: '/hotels' },
};

export default function CheckoutPage({ params }: { params: Params }) {
  return (
    <>
      <h1>Complete your booking</h1>
      <Suspense fallback={<div className="skeleton" />}>
        <Checkout params={params} />
      </Suspense>
    </>
  );
}

async function Checkout({ params }: { params: Params }) {
  const { type, id } = await params;
  if (type !== 'flight' && type !== 'hotel') notFound();
  const res = await serverFetch<BookingPolicies>(`/api/bookings/${type}/${encodeURIComponent(id)}/policies`);
  if (!res.ok) return <ServerError status={res.status} message={res.message} />;
  const routes = AFTER_PAY[type];
  return <PaymentFlow initial={res.data} successHref={routes.success(id)} backHref={routes.back} />;
}
