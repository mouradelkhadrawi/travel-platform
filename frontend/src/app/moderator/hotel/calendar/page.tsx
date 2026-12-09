import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { Alert, EmptyState } from '@/components/ui';
import { addDaysIso, day, todayIso } from '@/lib/hotel-format';
import { hotelFetch } from '@/lib/hotel-server';
import type { CalendarNight, CalendarRoom } from '@/lib/hotel-types';
import { HotelHeader, loadMyHotel } from '../shared';

/** HTL-08 availability calendar: per room, per night Available / Booked (reference) / Blocked. Dynamic SSR. */
export const metadata: Metadata = { title: 'Hotel calendar', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function HotelCalendarPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Calendar searchParams={searchParams} />
    </Suspense>
  );
}

const CELL: Record<CalendarNight['status'], { cls: string; text: string }> = {
  Available: { cls: 'badge badge-green', text: 'Free' },
  Booked: { cls: 'badge badge-yellow', text: 'Booked' },
  Blocked: { cls: 'badge badge-red', text: 'Blocked' },
  'Not offered': { cls: 'badge badge-gray', text: '—' },
};

async function Calendar({ searchParams }: { searchParams: SP }) {
  await connection(); // per-request: the default period starts today
  const sp = await searchParams;
  const loaded = await loadMyHotel();
  if ('fallback' in loaded) return loaded.fallback;
  const { hotel } = loaded;

  const from = day(pick(sp.from)) ?? todayIso();
  const to = day(pick(sp.to)) ?? addDaysIso(from, 13);
  const res = await hotelFetch<CalendarRoom[]>(`/api/hotels/${hotel._id}/availability?${new URLSearchParams({ from, to })}`);
  const prev = { from: addDaysIso(from, -14), to: addDaysIso(from, -1) };
  const next = { from: addDaysIso(to, 1), to: addDaysIso(to, 14) };

  return (
    <>
      <HotelHeader hotel={hotel} active="/moderator/hotel/calendar" />
      <div className="stack">
        <form method="get" className="card form-inline" aria-label="Choose the period">
          <div className="field">
            <label htmlFor="from">From</label>
            <input id="from" name="from" type="date" defaultValue={from} required />
          </div>
          <div className="field">
            <label htmlFor="to">To (at most 62 nights)</label>
            <input id="to" name="to" type="date" defaultValue={to} required />
          </div>
          <button className="btn">Show</button>
          <Link className="btn btn-ghost btn-sm" href={`?${new URLSearchParams(prev)}`}>
            ← Previous 2 weeks
          </Link>
          <Link className="btn btn-ghost btn-sm" href={`?${new URLSearchParams(next)}`}>
            Next 2 weeks →
          </Link>
        </form>

        <div className="row small">
          {Object.entries(CELL).map(([k, v]) => (
            <span key={k}>
              <span className={v.cls}>{v.text}</span> {k === 'Not offered' ? 'not bookable' : k.toLowerCase()}
            </span>
          ))}
          <span>
            <span className="badge badge-yellow">Booked*</span> waiting for payment
          </span>
        </div>

        {!res.ok ? (
          <Alert>{res.message}</Alert>
        ) : res.data.length === 0 ? (
          <EmptyState title="No rooms yet" text="Add rooms on the Rooms & availability tab." action={{ href: '/moderator/hotel', label: 'Add rooms' }} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ position: 'sticky', left: 0 }}>Room</th>
                  {res.data[0].nights.map((n) => (
                    <th key={n.date} className="small" style={{ whiteSpace: 'nowrap', textAlign: 'center' }}>
                      {weekday(n.date)}
                      <br />
                      {n.date.slice(8, 10)}/{n.date.slice(5, 7)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.data.map((room) => (
                  <tr key={room.roomId}>
                    <th style={{ position: 'sticky', left: 0, whiteSpace: 'nowrap' }}>
                      {room.roomNumber}
                      <div className="small muted" style={{ fontWeight: 400 }}>
                        {room.roomType}
                        {!room.isActive && ' (inactive)'}
                      </div>
                    </th>
                    {room.nights.map((n) => (
                      <td key={n.date} style={{ textAlign: 'center' }} title={n.reference ? `Reservation ${n.reference}` : n.status}>
                        <span className={CELL[n.status].cls}>
                          {CELL[n.status].text}
                          {n.pendingPayment ? '*' : ''}
                        </span>
                        {n.reference && <div className="small muted">{n.reference}</div>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}

function weekday(iso: string) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' });
}
