import type { Metadata } from 'next';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { HotelCard } from '@/components/hotels/HotelCard';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { PLATFORM_CURRENCY } from '@/lib/format';
import { addDaysIso, todayIso } from '@/lib/hotel-format';
import { hotelFetch } from '@/lib/hotel-server';
import type { HotelSearchItem } from '@/lib/hotel-types';
import { getCities, getCountries } from '@/lib/reference';
import type { Paginated } from '@/lib/types';

/**
 * HTL-11/12 hotel search - dynamic SSR (results depend on the query and on live room availability).
 * A plain GET form: every search is a shareable URL and works without JavaScript.
 */
export const metadata: Metadata = {
  title: 'Search hotels',
  description: 'Find hotels by city or country, dates and guests. Filter by price and rating.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ['cityId', 'countryCode', 'checkIn', 'checkOut', 'guests', 'rooms', 'minPrice', 'maxPrice', 'minRating', 'sortBy', 'order'] as const;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function HotelsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <div className="page-head">
        <h1 style={{ margin: 0 }}>Search hotels</h1>
      </div>
      <Suspense fallback={<div className="skeleton" />}>
        <Search searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Search({ searchParams }: { searchParams: SP }) {
  await connection(); // per-request: the default dates use today's date
  const sp = await searchParams;
  const v: Record<string, string | undefined> = {};
  for (const k of KEYS) v[k] = pick(sp[k]);
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const [cities, countries] = await Promise.all([getCities().catch(() => []), getCountries().catch(() => [])]);
  const sortedCities = [...cities].sort((a, b) => a.name.localeCompare(b.name));
  const sortedCountries = [...countries].sort((a, b) => a.name.localeCompare(b.name));

  const ready = (v.cityId || v.countryCode) && v.checkIn && v.checkOut;
  const submitted = KEYS.some((k) => sp[k] !== undefined); // the form was sent at least once
  const problem = ready ? checkQuery(v) : null;
  const res = ready && !problem ? await search(v, page) : null;

  const guests = v.guests ?? '2';
  const rooms = v.rooms ?? '1';
  const today = todayIso();
  const hotelHref = (id: string) => `/hotels/${id}?${new URLSearchParams({ checkIn: v.checkIn!, checkOut: v.checkOut!, guests, rooms })}`;

  return (
    <div className="stack">
      <form method="get" className="card stack" aria-label="Hotel search">
        <div className="form-inline">
          <div className="field">
            <label htmlFor="cityId">City</label>
            <select id="cityId" name="cityId" defaultValue={v.cityId ?? ''}>
              <option value="">Any city</option>
              {sortedCities.map((c) => (
                <option key={c.cityId} value={c.cityId}>
                  {c.name} ({c.countryCode})
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="countryCode">or country</label>
            <select id="countryCode" name="countryCode" defaultValue={v.countryCode ?? ''}>
              <option value="">Any country</option>
              {sortedCountries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="checkIn">Check-in</label>
            <input id="checkIn" name="checkIn" type="date" min={today} defaultValue={v.checkIn ?? today} required />
          </div>
          <div className="field">
            <label htmlFor="checkOut">Check-out</label>
            <input id="checkOut" name="checkOut" type="date" min={addDaysIso(today, 1)} defaultValue={v.checkOut ?? addDaysIso(today, 2)} required />
          </div>
          <div className="field">
            <label htmlFor="guests">Guests</label>
            <input id="guests" name="guests" type="number" min={1} max={100} defaultValue={guests} style={{ width: 90 }} />
          </div>
          <div className="field">
            <label htmlFor="rooms">Rooms</label>
            <input id="rooms" name="rooms" type="number" min={1} max={10} defaultValue={rooms} style={{ width: 90 }} />
          </div>
        </div>
        <div className="form-inline">
          <div className="field">
            <label htmlFor="minPrice">Min price / night ({PLATFORM_CURRENCY})</label>
            <input id="minPrice" name="minPrice" type="number" min={0} defaultValue={v.minPrice} style={{ width: 130 }} />
          </div>
          <div className="field">
            <label htmlFor="maxPrice">Max price / night ({PLATFORM_CURRENCY})</label>
            <input id="maxPrice" name="maxPrice" type="number" min={0} defaultValue={v.maxPrice} style={{ width: 130 }} />
          </div>
          <div className="field">
            <label htmlFor="minRating">Guest rating</label>
            <select id="minRating" name="minRating" defaultValue={v.minRating ?? ''}>
              <option value="">Any</option>
              <option value="3">3+</option>
              <option value="4">4+</option>
              <option value="4.5">4.5+</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sortBy">Sort by</label>
            <select id="sortBy" name="sortBy" defaultValue={v.sortBy ?? 'price'}>
              <option value="price">Price</option>
              <option value="rating">Rating</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="order">Order</label>
            <select id="order" name="order" defaultValue={v.order ?? ''}>
              <option value="">Default (cheapest / best first)</option>
              <option value="asc">Low to high</option>
              <option value="desc">High to low</option>
            </select>
          </div>
          <button className="btn">Search</button>
        </div>
      </form>

      {!ready && submitted ? (
        <Alert>{!(v.cityId || v.countryCode) ? 'Choose a city or a country to search.' : 'Choose your check-in and check-out dates.'}</Alert>
      ) : !ready ? (
        <EmptyState title="Where are you staying?" text="Choose a city or a country, your dates and the number of guests." />
      ) : problem ? (
        <Alert>{problem}</Alert>
      ) : !res!.ok ? (
        <Alert>{res!.message}</Alert>
      ) : res!.data.items.length === 0 ? (
        <EmptyState title="No hotels found" text="Try other dates, fewer guests or rooms, or a wider price range." />
      ) : (
        <>
          <p className="muted" style={{ margin: 0 }}>
            {res!.data.total} hotel{res!.data.total === 1 ? '' : 's'} available
          </p>
          <div className="grid">
            {res!.data.items.map((h) => (
              <HotelCard key={h.hotelId} h={h} href={hotelHref(h.hotelId)} />
            ))}
          </div>
          <Pagination page={page} totalPages={res!.data.totalPages} params={v} />
        </>
      )}
    </div>
  );
}

/** Quick checks so the user gets a clear message without a round trip (the backend checks again). */
function checkQuery(v: Record<string, string | undefined>): string | null {
  if (v.checkOut! <= v.checkIn!) return 'Check-out must be after check-in.';
  if (v.checkIn! < todayIso()) return 'Check-in cannot be in the past.';
  if (v.minPrice && v.maxPrice && Number(v.minPrice) > Number(v.maxPrice)) return 'The minimum price cannot be higher than the maximum price.';
  return null;
}

async function search(v: Record<string, string | undefined>, page: number) {
  const q = new URLSearchParams();
  for (const k of KEYS) if (v[k]) q.set(k, v[k]!);
  if (!q.has('guests')) q.set('guests', '2');
  q.set('page', String(page));
  q.set('limit', '10');
  return hotelFetch<Paginated<HotelSearchItem>>(`/api/hotels/search?${q}`);
}
