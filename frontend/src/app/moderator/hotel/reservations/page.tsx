import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import { date, label, money } from '@/lib/format';
import { day, plural } from '@/lib/hotel-format';
import { hotelFetch } from '@/lib/hotel-server';
import type { HotelReservation } from '@/lib/hotel-types';
import type { Paginated } from '@/lib/types';
import { HotelHeader, loadMyHotel } from '../shared';

/** HTL-22 reservations of my hotel: guest, rooms, dates, status; filter by status and check-in range. Dynamic SSR. */
export const metadata: Metadata = { title: 'Hotel reservations', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const STATUSES = ['CONFIRMED', 'PENDING_PAYMENT', 'COMPLETED', 'CANCELLED', 'EXPIRED'];

export default function HotelReservationsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Reservations searchParams={searchParams} />
    </Suspense>
  );
}

async function Reservations({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const loaded = await loadMyHotel();
  if ('fallback' in loaded) return loaded.fallback;
  const { hotel } = loaded;

  const status = STATUSES.includes(pick(sp.status) ?? '') ? pick(sp.status)! : '';
  const from = day(pick(sp.from)) ?? '';
  const to = day(pick(sp.to)) ?? '';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const q = new URLSearchParams({ page: String(page), limit: '10' });
  if (status) q.set('status', status);
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  const res = await hotelFetch<Paginated<HotelReservation>>(`/api/hotels/${hotel._id}/reservations?${q}`);

  return (
    <>
      <HotelHeader hotel={hotel} active="/moderator/hotel/reservations" />
      <div className="stack">
        <form method="get" className="card form-inline" aria-label="Filter reservations">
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
            <label htmlFor="from">Check-in from</label>
            <input id="from" name="from" type="date" defaultValue={from} />
          </div>
          <div className="field">
            <label htmlFor="to">Check-in to</label>
            <input id="to" name="to" type="date" defaultValue={to} />
          </div>
          <button className="btn">Filter</button>
          {(status || from || to) && (
            <Link className="btn btn-ghost btn-sm" href="/moderator/hotel/reservations">
              Clear
            </Link>
          )}
        </form>

        {!res.ok ? (
          <Alert>{res.message}</Alert>
        ) : res.data.items.length === 0 ? (
          <EmptyState title="No reservations found" text={status || from || to ? 'Try other filters.' : 'Reservations appear here when guests book your rooms.'} />
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              {plural(res.data.total, 'reservation')}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Reference</th>
                    <th>Guest</th>
                    <th>Rooms</th>
                    <th>Check-in</th>
                    <th>Check-out</th>
                    <th>Total</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {res.data.items.map((r) => (
                    <tr key={r.bookingId}>
                      <td>
                        <strong>{r.reference}</strong>
                        <div className="small muted">booked {date(r.createdAt)}</div>
                      </td>
                      <td>
                        {r.guest ? (
                          <>
                            {r.guest.name}
                            <div className="small muted">{r.guest.email}</div>
                          </>
                        ) : (
                          <span className="muted">Deleted account</span>
                        )}
                      </td>
                      <td className="small">
                        {r.rooms.map((room) => (
                          <div key={room.roomNumber}>
                            {room.roomNumber} · {room.roomType} · {plural(room.adults, 'adult')}
                            {room.children ? `, ${room.children} ${room.children === 1 ? 'child' : 'children'}` : ''}
                          </div>
                        ))}
                      </td>
                      <td>{date(r.checkIn)}</td>
                      <td>
                        {date(r.checkOut)}
                        <div className="small muted">{plural(r.nights, 'night')}</div>
                      </td>
                      <td>{money(r.totalPrice, r.currency)}</td>
                      <td>
                        <span className={statusBadge(r.status)}>{label(r.status)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={page} totalPages={res.data.totalPages} params={{ status, from, to }} />
          </>
        )}
      </div>
    </>
  );
}
