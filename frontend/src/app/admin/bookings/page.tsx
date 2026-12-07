import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { DashTabs } from '@/components/dashboard/DashTabs';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { statusBadge, utcDateTime } from '@/lib/flight-format';
import type { AdminHotelBooking, FlightBooking, PageOf } from '@/lib/flight-types';
import { date, label, money } from '@/lib/format';
import { serverFetch } from '@/lib/server';
import { AdminHeader, pick, qs, requireAdmin } from '../shared';

/** ACC-17: inspect every booking on the platform (filter by status and booking date). */
export const metadata: Metadata = { title: 'Admin · Bookings', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUSES = ['PENDING_PAYMENT', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'EXPIRED'];
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

export default function AdminBookingsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Bookings searchParams={searchParams} />
    </Suspense>
  );
}

async function Bookings({ searchParams }: { searchParams: SP }) {
  const gate = await requireAdmin();
  if ('fallback' in gate) return gate.fallback;
  const sp = await searchParams;
  const type = pick(sp.type) === 'hotel' ? 'hotel' : 'flight';
  const status = STATUSES.includes(pick(sp.status)) ? pick(sp.status) : '';
  const dateFrom = ISO_DAY.test(pick(sp.dateFrom)) ? pick(sp.dateFrom) : '';
  const dateTo = ISO_DAY.test(pick(sp.dateTo)) ? pick(sp.dateTo) : '';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const res = await serverFetch<PageOf<FlightBooking | AdminHotelBooking>>(`/api/admin/bookings?${qs({ type, status, dateFrom, dateTo, page, limit: 10 })}`);

  return (
    <>
      <AdminHeader active="/admin/bookings" />
      <DashTabs
        active={`/admin/bookings?type=${type}`}
        tabs={[
          { href: '/admin/bookings?type=flight', label: 'Flight bookings' },
          { href: '/admin/bookings?type=hotel', label: 'Hotel bookings' },
        ]}
      />
      <form method="get" className="form-inline" style={{ marginBottom: '1rem' }} aria-label="Filter bookings">
        <input type="hidden" name="type" value={type} />
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status}>
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="dateFrom">Booked from</label>
          <input id="dateFrom" name="dateFrom" type="date" defaultValue={dateFrom} />
        </div>
        <div className="field">
          <label htmlFor="dateTo">Booked to</label>
          <input id="dateTo" name="dateTo" type="date" defaultValue={dateTo} />
        </div>
        <button className="btn btn-ghost">Filter</button>
      </form>
      {!res.ok ? (
        <ServerError status={res.status} message={res.message} />
      ) : res.data.items.length === 0 ? (
        <EmptyState title="No bookings match" />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reference</th>
                <th>{type === 'flight' ? 'Route' : 'Hotel'}</th>
                <th>{type === 'flight' ? 'Departs' : 'Stay'}</th>
                <th>Status</th>
                <th>Total</th>
                <th>Booked</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((b) =>
                type === 'flight' ? (
                  <FlightRow key={b._id} b={b as FlightBooking} />
                ) : (
                  <tr key={b._id}>
                    <td>{b.reference}</td>
                    <td>{(b as AdminHotelBooking).policySnapshot?.hotel ?? '—'}</td>
                    <td>
                      {date((b as AdminHotelBooking).checkIn)} → {date((b as AdminHotelBooking).checkOut)}
                    </td>
                    <td>
                      <span className={statusBadge(b.status)}>{label(b.status)}</span>
                    </td>
                    <td>{money(b.totalPrice, b.currency)}</td>
                    <td>{date(b.createdAt)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ type, status, dateFrom, dateTo }} />}
    </>
  );
}

function FlightRow({ b }: { b: FlightBooking }) {
  const s = b.segments[0];
  return (
    <tr>
      <td>
        <Link href={`/my/bookings/flights/${b._id}`}>{b.reference}</Link>
      </td>
      <td>
        {s.originAirport} → {s.destinationAirport} {b.tripType === 'ROUND_TRIP' ? '(round trip)' : ''}
        <div className="small muted">
          {s.policySnapshot.airline} {s.flightNumber} · {b.passengers.length} passenger{b.passengers.length === 1 ? '' : 's'}
        </div>
      </td>
      <td>{utcDateTime(s.departureTime)}</td>
      <td>
        <span className={statusBadge(b.status)}>{label(b.status)}</span>
      </td>
      <td>{money(b.totalPrice, b.currency)}</td>
      <td>{date(b.createdAt)}</td>
    </tr>
  );
}
