import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PolicySummary } from '@/components/payment/PolicySummary';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import { date, label, money } from '@/lib/format';
import { plural } from '@/lib/hotel-format';
import type { HotelBooking } from '@/lib/hotel-types';
import { serverFetch } from '@/lib/server';
import { CancelHotelBooking } from './CancelHotelBooking';
import { ReviewForm } from './ReviewForm';

/** HTL-20/21/23 one hotel reservation: rooms, guests, price, policies, cancel with refund preview, review. */
export const metadata: Metadata = { title: 'Hotel reservation', robots: { index: false } };

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

interface Refund {
  amount: number;
  refundPercent: number;
  status: 'PENDING' | 'REFUNDED' | 'FAILED';
}

export default function HotelBookingPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <>
      <p className="small no-print">
        <Link href="/my/bookings/hotels">← My hotel bookings</Link>
      </p>
      <Suspense fallback={<div className="skeleton" />}>
        <Booking params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Booking({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const res = await serverFetch<HotelBooking>(`/api/hotel-bookings/${encodeURIComponent(id)}`);
  if (!res.ok) return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;
  const b = res.data;
  const refund = b.refundId ? await serverFetch<Refund>(`/api/refunds/${b.refundId}`) : null;
  const guests = b.rooms.reduce((s, r) => s + r.adults + r.childAges.length, 0);

  return (
    <div className="stack">
      {sp.paid && b.status === 'CONFIRMED' && <Alert kind="success">Payment received - your booking is confirmed. Have a great stay!</Alert>}
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>{b.hotelName}</h1>
          <div className="row small">
            <span className="muted">Reservation {b.reference}</span>
            <span className={statusBadge(b.status)}>{label(b.status)}</span>
          </div>
        </div>
        <div className="row no-print">
          {b.status === 'PENDING_PAYMENT' && (
            <Link className="btn" href={`/checkout/hotel/${b._id}`}>
              Complete payment
            </Link>
          )}
          <Link className="btn btn-ghost" href={`/hotels/${b.hotelId}`}>
            View hotel
          </Link>
        </div>
      </div>

      {b.status === 'CANCELLED' && (
        <Alert kind="info">
          This reservation was cancelled{b.cancelledAt ? ` on ${date(b.cancelledAt)}` : ''}.{' '}
          {refund?.ok ? `Refund: ${money(refund.data.amount, b.currency)} (${refund.data.refundPercent}%) - ${label(refund.data.status)}.` : 'No refund applies.'}
        </Alert>
      )}
      {b.status === 'EXPIRED' && <Alert kind="info">This reservation was not paid within 10 minutes, so the rooms were released.</Alert>}

      <section className="card row" style={{ gap: '2rem' }}>
        <div>
          <div className="card-meta">Check-in</div>
          <strong>{date(b.checkIn)}</strong>
          {b.policySnapshot?.checkInTime && <div className="small muted">from {b.policySnapshot.checkInTime}</div>}
        </div>
        <div>
          <div className="card-meta">Check-out</div>
          <strong>{date(b.checkOut)}</strong>
          {b.policySnapshot?.checkOutTime && <div className="small muted">until {b.policySnapshot.checkOutTime}</div>}
        </div>
        <div>
          <div className="card-meta">Stay</div>
          <strong>{plural(b.nights, 'night')}</strong>
          <div className="small muted">
            {plural(b.rooms.length, 'room')} · {plural(guests, 'guest')}
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Rooms</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Room</th>
                <th>Guests</th>
                <th>Price / night</th>
                <th>Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {b.rooms.map((r) => (
                <tr key={r.roomId}>
                  <td>
                    {r.roomType} <span className="muted small">(room {r.roomNumber})</span>
                  </td>
                  <td>
                    {plural(r.adults, 'adult')}
                    {r.childAges.length > 0 && `, ${r.childAges.length} ${r.childAges.length === 1 ? 'child' : 'children'} (age ${r.childAges.join(', ')})`}
                  </td>
                  <td>{money(r.pricePerNight, b.currency)}</td>
                  <td>{money(r.subtotal, b.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row between">
          <strong>{b.status === 'PENDING_PAYMENT' || b.status === 'EXPIRED' ? 'Total' : 'Total paid'}</strong>
          <strong>{money(b.totalPrice, b.currency)}</strong>
        </div>
      </section>

      {b.policySnapshot && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>{b.policyAcceptance ? 'Policies you accepted' : 'Policies'}</h2>
          <PolicySummary policies={b.policySnapshot} currency={b.currency} />
          {b.policyAcceptance?.acceptedAt && <p className="small muted" style={{ margin: 0 }}>Accepted on {date(b.policyAcceptance.acceptedAt)}</p>}
        </section>
      )}

      {b.canCancel && (
        <section className="card stack no-print">
          <h2 style={{ margin: 0 }}>Cancel this reservation</h2>
          <CancelHotelBooking id={b._id} />
        </section>
      )}

      {(b.canReview || b.review) && (
        <section className="card stack">
          <h2 style={{ margin: 0 }}>{b.review ? 'Your review' : 'Rate your stay'}</h2>
          <ReviewForm bookingId={b._id} existing={b.review ?? null} />
        </section>
      )}
    </div>
  );
}
