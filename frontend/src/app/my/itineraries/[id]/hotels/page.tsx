/* eslint-disable @next/next/no-img-element */
import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ItineraryTabs } from '@/components/itineraries/ItineraryTabs';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { Alert, EmptyState } from '@/components/ui';
import { date, money, PLATFORM_CURRENCY } from '@/lib/format';
import { serverFetch } from '@/lib/server';
import type { CityGroup, Itinerary, Paginated } from '@/lib/types';

/**
 * ITN-25 hotels for one city stop of the itinerary - dynamic SSR.
 * Check-in = the stop's first day, check-out = the day after its last day (computed by the backend).
 */
export const metadata: Metadata = { title: 'Hotels for my trip', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

interface HotelResult {
  hotelId: string;
  name: string;
  cityName: string;
  starRating: number;
  averageRating: number;
  ratingCount: number;
  image?: string;
  amenities?: string[];
  startingPricePerNight: number;
  nights: number;
  startingStayTotal: number;
  freeRooms: number;
}
type HotelsResponse = Paginated<HotelResult> & { group: CityGroup; checkIn: string; checkOut: string; guests: number; rooms: number };

export default function ItineraryHotelsPage(props: Props) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Hotels {...props} />
    </Suspense>
  );
}

const pick = (v: string | string[] | undefined) => (typeof v === 'string' ? v : undefined);

async function Hotels({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const itRes = await serverFetch<Itinerary>(`/api/itineraries/${encodeURIComponent(id)}`);
  if (!itRes.ok) return <ServerError status={itRes.status === 400 ? 404 : itRes.status} message={itRes.message} />;
  const it = itRes.data;

  const group = pick(sp.group) ?? '1';
  const guests = pick(sp.guests) ?? '2';
  const rooms = pick(sp.rooms) ?? '1';
  const sortBy = pick(sp.sortBy) ?? 'price';
  const page = pick(sp.page) ?? '1';
  const q = new URLSearchParams({ group, guests, rooms, sortBy, page, limit: '10' });
  const res = it.cityGroups.length ? await serverFetch<HotelsResponse>(`/api/itineraries/${id}/hotels?${q}`) : null;

  return (
    <>
      <ItineraryTabs id={id} title={it.title} active="/hotels" />
      {it.cityGroups.length === 0 ? (
        <EmptyState title="Add a day first" text="Hotels are searched for the cities in your plan." action={{ href: `/my/itineraries/${id}`, label: 'Back to the plan' }} />
      ) : (
        <div className="stack">
          <form method="get" className="form-inline card">
            <div className="field">
              <label htmlFor="group">City stop</label>
              <select id="group" name="group" defaultValue={group}>
                {it.cityGroups.map((g) => (
                  <option key={g.groupIndex} value={g.groupIndex}>
                    {g.cityName} · {date(g.startDate)} – {date(g.endDate)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="guests">Guests</label>
              <input id="guests" name="guests" type="number" min={1} max={100} defaultValue={guests} style={{ width: 90 }} />
            </div>
            <div className="field">
              <label htmlFor="rooms">Rooms</label>
              <input id="rooms" name="rooms" type="number" min={1} max={10} defaultValue={rooms} style={{ width: 90 }} />
            </div>
            <div className="field">
              <label htmlFor="sortBy">Sort by</label>
              <select id="sortBy" name="sortBy" defaultValue={sortBy}>
                <option value="price">Price</option>
                <option value="rating">Rating</option>
              </select>
            </div>
            <button className="btn">Search</button>
          </form>

          {res && !res.ok && <Alert>{res.message}</Alert>}
          {res?.ok && (
            <>
              <p className="muted">
                {res.data.group.cityName}: check-in {date(res.data.checkIn)}, check-out {date(res.data.checkOut)} · {res.data.total} hotel
                {res.data.total === 1 ? '' : 's'} available
              </p>
              {res.data.items.length === 0 ? (
                <EmptyState title="No hotels available" text="Try fewer guests or rooms, or another city stop." />
              ) : (
                <div className="grid">
                  {res.data.items.map((h) => (
                    <article key={h.hotelId} className="card stack">
                      {h.image && <img src={h.image} alt={h.name} style={{ width: '100%', height: 150, objectFit: 'cover', borderRadius: 8 }} />}
                      <div>
                        <h3>
                          <Link
                            href={`/hotels/${h.hotelId}?${new URLSearchParams({ checkIn: res.data.checkIn, checkOut: res.data.checkOut, guests, rooms })}`}
                          >
                            {h.name}
                          </Link>
                        </h3>
                        <p className="card-meta">
                          {'★'.repeat(h.starRating)} · {h.ratingCount ? `${h.averageRating.toFixed(1)}/5 (${h.ratingCount})` : 'no reviews yet'}
                        </p>
                      </div>
                      <p style={{ margin: 0 }}>
                        from <strong>{money(h.startingPricePerNight, PLATFORM_CURRENCY)}</strong>/night ·{' '}
                        {money(h.startingStayTotal, PLATFORM_CURRENCY)} for {h.nights} night{h.nights === 1 ? '' : 's'}
                      </p>
                    </article>
                  ))}
                </div>
              )}
              <Pagination page={res.data.page} totalPages={res.data.totalPages} params={{ group, guests, rooms, sortBy }} />
            </>
          )}
        </div>
      )}
    </>
  );
}
