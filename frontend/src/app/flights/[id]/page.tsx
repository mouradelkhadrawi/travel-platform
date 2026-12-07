import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { TiersText } from '@/components/payment/PolicySummary';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { cabinLabel, dayShift, duration, localDay, localTime } from '@/lib/flight-format';
import type { Flight } from '@/lib/flight-types';
import { money } from '@/lib/format';
import { publicFetch } from '@/lib/server';

/**
 * FLT-17 flight details: local times, duration, every cabin (price, seats remaining, baggage)
 * and the airline's baggage + cancellation policy. Dynamic SSR: seats remaining change all the time.
 */
export const metadata: Metadata = { title: 'Flight details' };

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function FlightDetailsPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Details params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Details({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const res = await publicFetch<Flight>(`/api/flights/${encodeURIComponent(id)}`);
  if (!res.ok) return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;
  const f = res.data;
  const party = { adults: pick(sp.adults) ?? '1', children: pick(sp.children) ?? '0', infants: pick(sp.infants) ?? '0' };
  const book = (cabin: string) => `/flights/book?${new URLSearchParams({ ...party, out: f._id, outCabin: cabin })}`;

  return (
    <div className="stack">
      <p className="small">
        <Link href="/flights">← Back to search</Link>
      </p>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>
            {f.originAirport} → {f.destinationAirport}
          </h1>
          <p className="muted" style={{ margin: 0 }}>
            {f.airline?.name} · {f.flightNumber}
          </p>
        </div>
      </div>
      {f.status !== 'SCHEDULED' && <Alert>This flight is {f.status.toLowerCase()} and cannot be booked.</Alert>}

      <section className="card row" style={{ gap: '2rem' }}>
        <div>
          <div className="card-meta">Departs (local time)</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>{localTime(f.departureLocal)}</div>
          <div className="small">{localDay(f.departureLocal)}</div>
          <div className="small muted">
            {f.origin?.name} ({f.originAirport}), {f.origin?.cityName}
          </div>
        </div>
        <div>
          <div className="card-meta">Duration</div>
          <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>{duration(f.durationMinutes)}</div>
        </div>
        <div>
          <div className="card-meta">Arrives (local time)</div>
          <div style={{ fontSize: '1.4rem', fontWeight: 700 }}>
            {localTime(f.arrivalLocal)} {dayShift(f) && <sup className="small muted">{dayShift(f)}</sup>}
          </div>
          <div className="small">{localDay(f.arrivalLocal)}</div>
          <div className="small muted">
            {f.destination?.name} ({f.destinationAirport}), {f.destination?.cityName}
          </div>
        </div>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Cabins</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Cabin</th>
                <th>Price per seat</th>
                <th>Seats remaining</th>
                <th>Free baggage per passenger</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {f.cabins.map((c) => (
                <tr key={c._id}>
                  <td>{cabinLabel(c.cabinClass)}</td>
                  <td>{money(c.price)}</td>
                  <td>{(c.seatsRemaining ?? c.availableSeats) > 0 ? (c.seatsRemaining ?? c.availableSeats) : <span className="badge badge-red">Sold out</span>}</td>
                  <td>
                    {c.freeBags} bag{c.freeBags === 1 ? '' : 's'}, up to {c.maxKgPerBag} kg each
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {f.status === 'SCHEDULED' && (c.seatsRemaining ?? c.availableSeats) > 0 && (
                      <Link className="btn btn-sm" href={book(c.cabinClass)}>
                        Book one way
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="small muted" style={{ margin: 0 }}>
          For a round trip, use the search page to choose the outbound and return flights together.
        </p>
      </section>

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Policies</h2>
        <ul style={{ margin: 0, paddingLeft: '1.2rem' }}>
          <li>
            Extra baggage:{' '}
            {f.airline?.extraBaggage
              ? `${money(f.airline.extraBaggage.pricePerBag)} per bag, at most ${f.airline.extraBaggage.maxExtraBagsPerPassenger} per passenger`
              : 'not offered on this airline'}
          </li>
          <li>
            Cancellation: <TiersText tiers={f.airline?.cancellationTiers} before="departure" />
          </li>
        </ul>
      </section>
    </div>
  );
}
