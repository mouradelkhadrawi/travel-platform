import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { BookingTabs, GroupTabs } from '@/components/bookings/BookingTabs';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import { date, label, money } from '@/lib/format';
import { plural } from '@/lib/hotel-format';
import type { HotelBooking } from '@/lib/hotel-types';
import { serverFetch } from '@/lib/server';
import type { Paginated } from '@/lib/types';

/** HTL-20 my hotel reservations: Upcoming / Past / Cancelled. Private -> dynamic SSR. */
export const metadata: Metadata = { title: 'My hotel bookings', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const GROUPS = ['UPCOMING', 'PAST', 'CANCELLED'];

export default function MyHotelBookingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <BookingTabs active="hotels" />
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
  const sortBy = group === 'UPCOMING' ? 'checkIn&order=asc' : 'checkIn&order=desc';
  const res = await serverFetch<Paginated<HotelBooking>>(`/api/hotel-bookings?group=${group}&page=${page}&limit=10&sortBy=${sortBy}`);
  if (!res.ok) return <ServerError status={res.status} message={res.message} />;
  const { items, totalPages } = res.data;

  return (
    <>
      <GroupTabs base="/my/bookings/hotels" active={group} />
      {items.length === 0 ? (
        <EmptyState
          title={group === 'UPCOMING' ? 'No upcoming stays' : group === 'PAST' ? 'No past stays yet' : 'No cancelled reservations'}
          text={group === 'UPCOMING' ? 'Find a hotel for your next trip.' : undefined}
          action={group === 'UPCOMING' ? { href: '/hotels', label: 'Search hotels' } : undefined}
        />
      ) : (
        <div className="stack">
          {items.map((b) => (
            <article key={b._id} className="card row between">
              <div className="stack" style={{ gap: 0 }}>
                <div className="row">
                  <strong>{b.hotelName}</strong>
                  <span className={statusBadge(b.status)}>{label(b.status)}</span>
                </div>
                <span className="small muted">
                  {b.reference} · {date(b.checkIn)} → {date(b.checkOut)} · {plural(b.nights, 'night')} · {plural(b.rooms.length, 'room')}
                </span>
              </div>
              <div className="row">
                <strong>{money(b.totalPrice, b.currency)}</strong>
                {b.status === 'PENDING_PAYMENT' && (
                  <Link className="btn btn-sm" href={`/checkout/hotel/${b._id}`}>
                    Complete payment
                  </Link>
                )}
                <Link className="btn btn-ghost btn-sm" href={`/my/bookings/hotels/${b._id}`}>
                  View
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} params={{ group }} />
    </>
  );
}
