import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BookingTabs, GroupTabs } from '@/components/bookings/BookingTabs';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { cabinLabel, statusBadge, utcDateTime } from '@/lib/flight-format';
import type { FlightBooking, PageOf } from '@/lib/flight-types';
import { label, money } from '@/lib/format';
import { serverFetch } from '@/lib/server';

/** FLT-25 my flight bookings: Upcoming / Past / Cancelled. Private -> dynamic SSR. */
export const metadata: Metadata = { title: 'My flight bookings', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const GROUPS = ['UPCOMING', 'PAST', 'CANCELLED'];

export default function MyFlightBookingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <BookingTabs active="flights" />
      <Suspense fallback={<div className="skeleton" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const group = typeof sp.group === 'string' && GROUPS.includes(sp.group) ? sp.group : 'UPCOMING';
  const page = Math.max(1, Number(sp.page) || 1);
  const res = await serverFetch<PageOf<FlightBooking>>(`/api/flight-bookings?group=${group}&page=${page}&limit=10`);
  if (!res.ok) return <ServerError status={res.status} message={res.message} />;
  const { items, totalPages } = res.data;

  return (
    <>
      <GroupTabs base="/my/bookings/flights" active={group} />
      {items.length === 0 ? (
        <EmptyState
          title={group === 'UPCOMING' ? 'No upcoming flights' : group === 'PAST' ? 'No past flights yet' : 'No cancelled bookings'}
          text={group === 'UPCOMING' ? 'Find your next trip and book it here.' : undefined}
          action={group === 'UPCOMING' ? { href: '/flights', label: 'Search flights' } : undefined}
        />
      ) : (
        <div className="stack">
          {items.map((b) => {
            const first = b.segments[0];
            return (
              <article key={b._id} className="card row between">
                <div className="stack" style={{ gap: 0 }}>
                  <div className="row">
                    <strong>
                      {first.originAirport} → {first.destinationAirport}
                      {b.tripType === 'ROUND_TRIP' ? ' (round trip)' : ''}
                    </strong>
                    <span className={statusBadge(b.status)}>{label(b.status)}</span>
                  </div>
                  <span className="small muted">
                    {b.reference} · {first.flightNumber} · {cabinLabel(first.cabinClass)} · departs {utcDateTime(first.departureTime)} · {b.passengers.length} passenger
                    {b.passengers.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="row">
                  <strong>{money(b.totalPrice, b.currency)}</strong>
                  {b.status === 'PENDING_PAYMENT' && (
                    <Link className="btn btn-sm" href={`/checkout/flight/${b._id}`}>
                      Complete payment
                    </Link>
                  )}
                  <Link className="btn btn-ghost btn-sm" href={`/my/bookings/flights/${b._id}`}>
                    View
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} params={{ group }} />
    </>
  );
}
