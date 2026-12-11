import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ItineraryTabs } from '@/components/itineraries/ItineraryTabs';
import { ServerError } from '@/components/ServerError';
import { Alert, EmptyState } from '@/components/ui';
import { date, label, money, PLATFORM_CURRENCY } from '@/lib/format';
import { getAirports } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import type { Itinerary, Paginated } from '@/lib/types';

/**
 * ITN-26 flights to the first city of the itinerary - dynamic SSR.
 * Dates default to the first day (and the last day for the return), but can be changed.
 */
export const metadata: Metadata = { title: 'Flights for my trip', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

interface FlightResult {
  _id: string;
  flightNumber: string;
  departureLocal?: string;
  arrivalLocal?: string;
  durationMinutes: number;
  origin?: { iataCode: string; cityName: string };
  destination?: { iataCode: string; cityName: string };
  cabins: { cabinClass: string; price: number; partyTotal: number; seatsRemaining: number }[];
}
interface FlightsResponse {
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  from: string;
  departDate: string;
  returnDate?: string;
  destinationCity: string;
  results: { destination: { iataCode: string; name: string }; outbound: Paginated<FlightResult>; inbound?: Paginated<FlightResult> }[];
}

const pick = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);
const KEYS = ['from', 'tripType', 'departDate', 'returnDate', 'adults', 'children', 'infants', 'cabinClass', 'sortBy'] as const;

export default function ItineraryFlightsPage(props: Props) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Flights {...props} />
    </Suspense>
  );
}

async function Flights({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [itRes, airports] = await Promise.all([serverFetch<Itinerary>(`/api/itineraries/${encodeURIComponent(id)}`), getAirports().catch(() => [])]);
  if (!itRes.ok) return <ServerError status={itRes.status === 400 ? 404 : itRes.status} message={itRes.message} />;
  const it = itRes.data;

  const v: Record<string, string | undefined> = {};
  for (const k of KEYS) v[k] = pick(sp[k]);
  const q = new URLSearchParams();
  for (const [k, val] of Object.entries(v)) if (val) q.set(k, val);
  const res = v.from && it.days.length ? await serverFetch<FlightsResponse>(`/api/itineraries/${id}/flights?${q}`) : null;
  const first = it.days[0];
  const last = it.days[it.days.length - 1];
  const passengers = { adults: v.adults ?? '1', children: v.children ?? '0', infants: v.infants ?? '0' };

  return (
    <>
      <ItineraryTabs id={id} title={it.title} active="/flights" />
      {!first ? (
        <EmptyState title="Add a day first" text="Flights are searched to the first city of your trip." action={{ href: `/my/itineraries/${id}`, label: 'Back to the plan' }} />
      ) : (
        <div className="stack">
          <p className="muted">
            Flights to <strong>{first.cityName}</strong> (your first stop).
          </p>
          <form method="get" className="form-inline card">
            <div className="field">
              <label htmlFor="from">From airport</label>
              <select id="from" name="from" defaultValue={v.from ?? ''} required>
                <option value="" disabled>
                  Choose…
                </option>
                {airports
                  .filter((a) => a.cityId !== first.cityId)
                  .map((a) => (
                    <option key={a.iataCode} value={a.iataCode}>
                      {a.iataCode} – {a.cityName}
                    </option>
                  ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="tripType">Trip</label>
              <select id="tripType" name="tripType" defaultValue={v.tripType ?? 'ROUND_TRIP'}>
                <option value="ROUND_TRIP">Round trip</option>
                <option value="ONE_WAY">One way</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="departDate">Depart</label>
              <input id="departDate" name="departDate" type="date" defaultValue={v.departDate ?? first.date} />
            </div>
            <div className="field">
              <label htmlFor="returnDate">Return</label>
              <input id="returnDate" name="returnDate" type="date" defaultValue={v.returnDate ?? last.date} />
            </div>
            {(['adults', 'children', 'infants'] as const).map((k) => (
              <div className="field" key={k}>
                <label htmlFor={k}>{label(k)}</label>
                <input id={k} name={k} type="number" min={k === 'adults' ? 1 : 0} max={9} defaultValue={passengers[k]} style={{ width: 75 }} />
              </div>
            ))}
            <div className="field">
              <label htmlFor="cabinClass">Cabin</label>
              <select id="cabinClass" name="cabinClass" defaultValue={v.cabinClass ?? ''}>
                <option value="">Any</option>
                {['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'].map((c) => (
                  <option key={c} value={c}>
                    {label(c)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="sortBy">Sort by</label>
              <select id="sortBy" name="sortBy" defaultValue={v.sortBy ?? 'price'}>
                <option value="price">Price</option>
                <option value="durationMinutes">Duration</option>
                <option value="departureTime">Departure time</option>
              </select>
            </div>
            <button className="btn">Search flights</button>
          </form>

          {res && !res.ok && <Alert>{res.message}</Alert>}
          {res?.ok &&
            res.data.results.map((r) => (
              <section key={r.destination.iataCode} className="card stack">
                <h2>
                  {res.data.from} → {r.destination.iataCode} <span className="muted small">{r.destination.name}</span>
                </h2>
                <FlightList title={`Outbound · ${date(res.data.departDate)}`} list={r.outbound} passengers={passengers} />
                {r.inbound && <FlightList title={`Return · ${date(res.data.returnDate)}`} list={r.inbound} passengers={passengers} />}
              </section>
            ))}
        </div>
      )}
    </>
  );
}

function FlightList({ title, list, passengers }: { title: string; list: Paginated<FlightResult>; passengers: Record<string, string> }) {
  return (
    <div>
      <h3>{title}</h3>
      {list.items.length === 0 ? (
        <p className="muted">No flights found for this date.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Flight</th>
                <th>Departs</th>
                <th>Arrives</th>
                <th>Duration</th>
                <th>From (whole party)</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {list.items.map((f) => {
                const cheapest = [...f.cabins].sort((a, b) => a.partyTotal - b.partyTotal)[0];
                return (
                  <tr key={f._id}>
                    <td>{f.flightNumber}</td>
                    <td>{f.departureLocal?.replace('T', ' ').slice(0, 16)}</td>
                    <td>{f.arrivalLocal?.replace('T', ' ').slice(0, 16)}</td>
                    <td>
                      {Math.floor(f.durationMinutes / 60)}h {f.durationMinutes % 60}m
                    </td>
                    <td>{cheapest ? `${money(cheapest.partyTotal, PLATFORM_CURRENCY)} (${label(cheapest.cabinClass)})` : '—'}</td>
                    <td>
                      <Link href={`/flights/${f._id}?${new URLSearchParams(passengers)}`}>Details</Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
