import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { PolicySummary } from '@/components/payment/PolicySummary';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { cabinLabel, localDay, localTime, statusBadge, utcDateTime } from '@/lib/flight-format';
import type { Flight, FlightBooking } from '@/lib/flight-types';
import { date, label, money } from '@/lib/format';
import { publicFetch, serverFetch } from '@/lib/server';
import { CancelBooking } from './CancelBooking';

/** FLT-23/25/26 one flight booking: itinerary, passengers, price, policies, e-ticket, cancel. */
export const metadata: Metadata = { title: 'Flight booking', robots: { index: false } };

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

interface Refund {
  amount: number;
  refundPercent: number;
  status: 'PENDING' | 'REFUNDED' | 'FAILED';
  reason?: string;
}

export default function FlightBookingPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <>
      <p className="small no-print">
        <Link href="/my/bookings/flights">← My flight bookings</Link>
      </p>
      <Suspense fallback={<div className="skeleton" />}>
        <Booking params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Booking({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const res = await serverFetch<FlightBooking>(`/api/flight-bookings/${encodeURIComponent(id)}`);
  if (!res.ok) return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;
  const b = res.data;

  // local airport times come from the flight itself (a cancelled flight is no longer public -> UTC fallback)
  const [flights, refund] = await Promise.all([
    Promise.all(b.segments.map((s) => publicFetch<Flight>(`/api/flights/${s.flightId}`))),
    b.refundId ? serverFetch<Refund>(`/api/refunds/${b.refundId}`) : null,
  ]);
  // the backend refuses (with a clear message) once the flight has departed
  const canCancel = b.status === 'CONFIRMED';
  const policies = {
    legs: b.segments.map((s) => ({
      flightNumber: s.flightNumber,
      route: `${s.originAirport} → ${s.destinationAirport}`,
      airline: s.policySnapshot.airline,
      cancellationTiers: s.policySnapshot.cancellationTiers,
      freeBaggage: s.policySnapshot.freeBaggage,
      extraBaggage: s.policySnapshot.extraBaggage,
    })),
    note: b.tripType === 'ROUND_TRIP' ? "For a round trip, the outbound flight's cancellation tiers decide the refund." : undefined,
  };

  return (
    <div className="stack">
      {sp.paid && b.status === 'CONFIRMED' && <Alert kind="success">Payment received - your booking is confirmed. Your e-ticket is ready below.</Alert>}
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>Booking {b.reference}</h1>
          <span className={statusBadge(b.status)}>{label(b.status)}</span>
        </div>
        <div className="row no-print">
          {(b.status === 'CONFIRMED' || b.status === 'COMPLETED') && (
            <a className="btn" href={`/api/flight-bookings/${b._id}/e-ticket`} download>
              Download e-ticket (PDF)
            </a>
          )}
          {b.status === 'PENDING_PAYMENT' && (
            <Link className="btn" href={`/checkout/flight/${b._id}`}>
              Complete payment
            </Link>
          )}
        </div>
      </div>

      {b.status === 'CANCELLED' && (
        <Alert kind="info">
          {b.cancelledBy === 'AIRLINE' ? 'The airline cancelled this flight.' : 'You cancelled this booking.'} {b.cancelledAt && `(${date(b.cancelledAt)})`}{' '}
          {refund?.ok
            ? `Refund: ${money(refund.data.amount, b.currency)} (${refund.data.refundPercent}%) - ${label(refund.data.status)}.`
            : 'No refund applies.'}
        </Alert>
      )}
      {b.status === 'EXPIRED' && <Alert kind="info">This booking was not paid within 10 minutes, so the seats were released.</Alert>}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Flights</h2>
        {b.segments.map((s, i) => {
          const f = flights[i].ok ? flights[i].data : null;
          return (
            <div key={s.flightId} className="row between">
              <div>
                <strong>
                  {b.segments.length > 1 ? (i === 0 ? 'Outbound: ' : 'Return: ') : ''}
                  {s.originAirport} → {s.destinationAirport}
                </strong>
                <div className="small muted">
                  {s.policySnapshot.airline} {s.flightNumber} · {cabinLabel(s.cabinClass)}
                </div>
              </div>
              <div className="small" style={{ textAlign: 'right' }}>
                {f ? (
                  <>
                    {localDay(f.departureLocal)}, {localTime(f.departureLocal)} → {localTime(f.arrivalLocal)}
                    <div className="muted">local airport times</div>
                  </>
                ) : (
                  utcDateTime(s.departureTime)
                )}
              </div>
            </div>
          );
        })}
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Passengers</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Date of birth</th>
                <th>Extra bags</th>
                <th>Ticket number</th>
              </tr>
            </thead>
            <tbody>
              {b.passengers.map((p, i) => (
                <tr key={i}>
                  <td>{p.fullName}</td>
                  <td>{label(p.type)}</td>
                  <td>{date(p.dateOfBirth)}</td>
                  <td>{p.extraBags ? `${p.extraBags} (${p.extraBaggageKg ?? '—'} kg)` : 0}</td>
                  <td>{p.ticketNumber ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Price</h2>
        <div className="row between small">
          <span>Fares</span>
          <span>{money(b.fareTotal, b.currency)}</span>
        </div>
        <div className="row between small">
          <span>Extra baggage</span>
          <span>{money(b.baggageFee, b.currency)}</span>
        </div>
        <div className="row between">
          <strong>Total paid</strong>
          <strong>{money(b.totalPrice, b.currency)}</strong>
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Policies you accepted</h2>
        <PolicySummary policies={policies} currency={b.currency} />
      </section>

      {canCancel && (
        <section className="card stack no-print">
          <h2 style={{ margin: 0 }}>Cancel this booking</h2>
          <CancelBooking id={b._id} />
        </section>
      )}
    </div>
  );
}
