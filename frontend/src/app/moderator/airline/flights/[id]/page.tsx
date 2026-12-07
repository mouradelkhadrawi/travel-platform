import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { Alert, EmptyState } from '@/components/ui';
import { cabinLabel, duration, localDay, localTime, statusBadge } from '@/lib/flight-format';
import type { Flight, FlightBookingsForFlight } from '@/lib/flight-types';
import { label } from '@/lib/format';
import { getAirports } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import { loadMyAirline } from '../../shared';
import { CabinsEditor, CancelFlight, EditFlightForm } from './FlightForms';

/** FLT-04/05/06/29 manage one flight: times, cabins, cancel, bookings + passenger CSV. */
export const metadata: Metadata = { title: 'Manage flight', robots: { index: false } };

type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;

export default function ManageFlightPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Manage params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Manage({ params, searchParams }: { params: Params; searchParams: SP }) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const loaded = await loadMyAirline();
  if ('fallback' in loaded) return loaded.fallback;
  const status = sp.status === 'CONFIRMED' || sp.status === 'CANCELLED' ? sp.status : '';
  const page = Math.max(1, Number(sp.page) || 1);
  const [fr, br, airports] = await Promise.all([
    serverFetch<Flight>(`/api/flights/${encodeURIComponent(id)}`),
    serverFetch<FlightBookingsForFlight>(`/api/flights/${encodeURIComponent(id)}/bookings?page=${page}&limit=10${status ? `&status=${status}` : ''}`),
    getAirports().catch(() => []),
  ]);
  if (!fr.ok) return <ServerError status={fr.status === 400 ? 404 : fr.status} message={fr.message} />;
  const f = fr.data;
  const editable = f.status === 'SCHEDULED';

  return (
    <div className="stack">
      <p className="small">
        <Link href="/moderator/airline">← All flights</Link>
      </p>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>
            {f.flightNumber} · {f.originAirport} → {f.destinationAirport}
          </h1>
          <span className="muted small">
            {localDay(f.departureLocal)} {localTime(f.departureLocal)} → {localDay(f.arrivalLocal)} {localTime(f.arrivalLocal)} (local times) · {duration(f.durationMinutes)}
          </span>
        </div>
        <span className={statusBadge(f.status)}>{label(f.status)}</span>
      </div>
      {!editable && <Alert kind="info">This flight is {f.status.toLowerCase()}, so it can no longer be changed.</Alert>}

      {editable && <EditFlightForm flight={f} airports={airports} />}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Cabins</h2>
        <CabinsEditor flight={f} editable={editable} />
      </section>

      <section className="card stack">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Bookings</h2>
          <div className="row small">
            <form method="get" className="row">
              <label htmlFor="status">Show</label>
              <select id="status" name="status" defaultValue={status} style={{ width: 'auto' }}>
                <option value="">All</option>
                <option value="CONFIRMED">Confirmed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
              <button className="btn btn-ghost btn-sm">Apply</button>
            </form>
            <a className="btn btn-sm" href={`/api/flights/${f._id}/passengers/export`} download>
              Download passenger list (CSV)
            </a>
          </div>
        </div>
        {!br.ok ? (
          <ServerError status={br.status} message={br.message} />
        ) : (
          <>
            <p className="small muted" style={{ margin: 0 }}>
              Seats remaining: {br.data.seatsRemaining.map((s) => `${cabinLabel(s.cabinClass)} ${s.seatsRemaining}/${s.totalSeats}`).join(' · ')}
            </p>
            {br.data.items.length === 0 ? (
              <EmptyState title="No bookings yet" />
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Reference</th>
                      <th>Passengers</th>
                      <th>Cabin</th>
                      <th>Seats</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {br.data.items.map((b) => (
                      <tr key={b.bookingId}>
                        <td>{b.reference}</td>
                        <td>
                          {b.passengers.map((p, i) => (
                            <div key={i}>
                              {p.fullName} <span className="muted small">({label(p.type)}{p.extraBags ? `, +${p.extraBags} bag${p.extraBags === 1 ? '' : 's'}` : ''})</span>
                            </div>
                          ))}
                        </td>
                        <td>{cabinLabel(b.cabinClass)}</td>
                        <td>{b.seats}</td>
                        <td>
                          <span className={statusBadge(b.status)}>{label(b.status)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination page={page} totalPages={br.data.totalPages} params={{ status }} />
          </>
        )}
      </section>

      {editable && (
        <section className="card stack" style={{ borderColor: '#fecaca' }}>
          <h2 style={{ margin: 0 }}>Cancel this flight</h2>
          <p className="small muted" style={{ margin: 0 }}>
            All confirmed bookings are cancelled with a 100% refund, pending holds are released and every passenger is notified. This cannot be undone.
          </p>
          <CancelFlight id={f._id} />
        </section>
      )}
    </div>
  );
}
