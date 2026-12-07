import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { cabinLabel, localDay, localTime, statusBadge } from '@/lib/flight-format';
import type { Flight, PageOf } from '@/lib/flight-types';
import { label } from '@/lib/format';
import { getAirports } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import { CreateFlightForm } from './CreateFlightForm';
import { AirlineHeader, loadMyAirline } from './shared';

/** FLT-02..06/30 airline moderator: own flights + create a flight. Private -> dynamic SSR. */
export const metadata: Metadata = { title: 'My airline', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUSES = ['SCHEDULED', 'DEPARTED', 'CANCELLED'];

export default function AirlineDashboardPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Dashboard searchParams={searchParams} />
    </Suspense>
  );
}

async function Dashboard({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const loaded = await loadMyAirline();
  if ('fallback' in loaded) return loaded.fallback;
  const { airline } = loaded;
  const status = typeof sp.status === 'string' && STATUSES.includes(sp.status) ? sp.status : '';
  const page = Math.max(1, Number(sp.page) || 1);
  const [res, airports] = await Promise.all([
    serverFetch<PageOf<Flight>>(`/api/flights/mine?page=${page}&limit=10${status ? `&status=${status}` : ''}`),
    getAirports().catch(() => []),
  ]);

  return (
    <>
      <AirlineHeader airline={airline} active="/moderator/airline" />
      <div className="stack">
        <CreateFlightForm airports={airports} code={airline.code} />
        <div className="row between">
          <h2 style={{ margin: 0 }}>Flights</h2>
          <form method="get" className="row small">
            <label htmlFor="status">Show</label>
            <select id="status" name="status" defaultValue={status} style={{ width: 'auto' }}>
              <option value="">All</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {label(s)}
                </option>
              ))}
            </select>
            <button className="btn btn-ghost btn-sm">Apply</button>
          </form>
        </div>
        {!res.ok ? (
          <ServerError status={res.status} message={res.message} />
        ) : res.data.items.length === 0 ? (
          <EmptyState title="No flights yet" text="Create your first flight with the form above." />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Flight</th>
                  <th>Route</th>
                  <th>Departs (local)</th>
                  <th>Arrives (local)</th>
                  <th>Cabins · seats left</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((f) => (
                  <tr key={f._id}>
                    <td>
                      <strong>{f.flightNumber}</strong>
                    </td>
                    <td>
                      {f.originAirport} → {f.destinationAirport}
                    </td>
                    <td>
                      {localDay(f.departureLocal)} {localTime(f.departureLocal)}
                    </td>
                    <td>
                      {localDay(f.arrivalLocal)} {localTime(f.arrivalLocal)}
                    </td>
                    <td className="small">
                      {f.cabins.map((c) => `${cabinLabel(c.cabinClass)} ${c.availableSeats}/${c.totalSeats}`).join(' · ')}
                    </td>
                    <td>
                      <span className={statusBadge(f.status)}>{label(f.status)}</span>
                    </td>
                    <td>
                      <Link className="btn btn-ghost btn-sm" href={`/moderator/airline/flights/${f._id}`}>
                        Manage
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ status }} />}
      </div>
    </>
  );
}
