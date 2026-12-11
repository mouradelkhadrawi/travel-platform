/* eslint-disable @next/next/no-img-element -- hotel photos are served by the backend through the /uploads rewrite */
import { ReportButton } from '@/components/ReportButton';
import type { Metadata } from 'next';
import { cacheLife } from 'next/cache';
import Link from 'next/link';
import { Suspense } from 'react';
import { connection } from 'next/server';
import { TiersText } from '@/components/payment/PolicySummary';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { Alert, EmptyState } from '@/components/ui';
import { date } from '@/lib/format';
import { addDaysIso, day, nightsBetween, plural, ratingText, stars, todayIso } from '@/lib/hotel-format';
import { hotelFetch } from '@/lib/hotel-server';
import type { Hotel, HotelReviewsPage } from '@/lib/hotel-types';
import { publicFetch } from '@/lib/server';
import { RoomPicker } from './RoomPicker';

/**
 * HTL-02/15/24 hotel page: profile, photos, amenities, policies, free rooms for the dates, reviews.
 * Dynamic SSR (free rooms change all the time). Reads ?checkIn=&checkOut=&guests=&rooms= - the same
 * params the itinerary "Find hotels" page (ITN-25) and the search page link with.
 */
type Params = Promise<{ id: string }>;
type SP = Promise<Record<string, string | string[] | undefined>>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

/** Name + description for SEO, cached for a few minutes (anonymous fetch, safe inside 'use cache'). */
async function getHotelForMeta(id: string): Promise<Hotel | null> {
  'use cache';
  cacheLife('minutes');
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const res = await publicFetch<Hotel>(`/api/hotels/${id}`);
  return res.ok ? res.data : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const h = await getHotelForMeta((await params).id).catch(() => null);
  if (!h) return { title: 'Hotel' };
  const description = `${h.name} in ${h.cityName}${h.starRating ? `, ${h.starRating}-star hotel` : ''}. ${h.description ?? ''}`.trim().slice(0, 160);
  return { title: h.name, description, openGraph: { title: h.name, description, images: h.images?.[0]?.url ? [h.images[0].url] : undefined } };
}

export default function HotelPage({ params, searchParams }: { params: Params; searchParams: SP }) {
  return (
    <>
      <p className="small">
        <Link href="/hotels">← Back to search</Link>
      </p>
      <Suspense fallback={<div className="skeleton" />}>
        <Details params={params} searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Details({ params, searchParams }: { params: Params; searchParams: SP }) {
  await connection(); // per-request: free rooms and today's date
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const checkIn = day(pick(sp.checkIn));
  const checkOut = day(pick(sp.checkOut));
  const guests = Math.min(100, Math.max(1, Number(pick(sp.guests)) || 2));
  const rooms = Math.min(10, Math.max(1, Number(pick(sp.rooms)) || 1));
  const reviewsPage = Math.max(1, Number(pick(sp.page)) || 1);
  const hasStay = !!(checkIn && checkOut);

  // with dates: profile + free rooms in one call; if the dates are invalid, show the profile and the date error
  let res = await hotelFetch<Hotel>(`/api/hotels/${encodeURIComponent(id)}${hasStay ? `?${new URLSearchParams({ checkIn, checkOut })}` : ''}`);
  let dateError = '';
  if (!res.ok && hasStay && res.status === 400) {
    dateError = res.message;
    res = await hotelFetch<Hotel>(`/api/hotels/${encodeURIComponent(id)}`);
  }
  if (!res.ok) return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;
  const h = res.data;
  const reviews = await hotelFetch<HotelReviewsPage>(`/api/hotels/${h._id}/reviews?page=${reviewsPage}&limit=5`);

  const today = todayIso();
  const stay = { checkIn: checkIn ?? '', checkOut: checkOut ?? '', guests: String(guests), rooms: String(rooms) };
  const selfHref = `/hotels/${h._id}?${new URLSearchParams(stay)}`;
  const nights = hasStay ? nightsBetween(checkIn!, checkOut!) : 0;
  const [main, ...others] = h.images ?? [];

  return (
    <div className="stack">
      {!h.isActive && <Alert kind="info">This hotel is deactivated and cannot be booked right now.</Alert>}

      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>{h.name}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {h.starRating ? `${stars(h.starRating)} · ` : ''}
            {h.address}, {h.cityName}, {h.countryCode}
          </p>
          <p className="small" style={{ margin: 0 }}>
            {ratingText(h.averageRating, h.ratingCount)}
          </p>
        </div>
      </div>

      {main ? (
        <section className="stack">
          <img src={main.url} alt={h.name} style={{ width: '100%', maxHeight: 380, objectFit: 'cover', borderRadius: 10 }} />
          {others.length > 0 && (
            <div className="thumbs">
              {others.map((img) => (
                <a key={img._id} href={img.url} target="_blank" rel="noreferrer">
                  <img src={img.url} alt={`${h.name} photo`} />
                </a>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {(h.description || h.amenities?.length > 0) && (
        <section className="card stack">
          {h.description && <p style={{ margin: 0, whiteSpace: 'pre-line' }}>{h.description}</p>}
          {h.amenities?.length > 0 && (
            <div className="row small">
              {h.amenities.map((a) => (
                <span key={a} className="badge badge-gray">
                  {a}
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card stack">
        <h2 style={{ margin: 0 }}>Hotel policies</h2>
        <ul className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>
          <li>
            Check-in from {h.checkInTime}, check-out until {h.checkOutTime} (hotel local time)
          </li>
          <li>
            Cancellation: <TiersText tiers={h.cancellationTiers} before="check-in" />
          </li>
        </ul>
      </section>

      <section className="stack" id="rooms">
        <h2 style={{ margin: 0 }}>Available rooms</h2>
        <form method="get" action={`/hotels/${h._id}#rooms`} className="card form-inline" aria-label="Choose your dates">
          <div className="field">
            <label htmlFor="checkIn">Check-in</label>
            <input id="checkIn" name="checkIn" type="date" min={today} defaultValue={checkIn ?? today} required />
          </div>
          <div className="field">
            <label htmlFor="checkOut">Check-out</label>
            <input id="checkOut" name="checkOut" type="date" min={addDaysIso(today, 1)} defaultValue={checkOut ?? addDaysIso(today, 1)} required />
          </div>
          <div className="field">
            <label htmlFor="guests">Guests</label>
            <input id="guests" name="guests" type="number" min={1} max={100} defaultValue={guests} style={{ width: 90 }} />
          </div>
          <div className="field">
            <label htmlFor="rooms">Rooms</label>
            <input id="rooms" name="rooms" type="number" min={1} max={10} defaultValue={rooms} style={{ width: 90 }} />
          </div>
          <button className="btn">Check availability</button>
        </form>

        {dateError ? (
          <Alert>{dateError}</Alert>
        ) : !hasStay ? (
          <EmptyState title="Choose your dates" text="Pick check-in and check-out dates to see which rooms are free." />
        ) : !h.isActive ? null : !h.availableRooms?.length ? (
          <EmptyState title="No rooms free for these dates" text="Try other dates, or search for another hotel." action={{ href: '/hotels', label: 'Search hotels' }} />
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              {date(checkIn)} → {date(checkOut)} · {plural(nights, 'night')} · {plural(h.availableRooms.length, 'room')} free
            </p>
            {h.availableRooms.length < rooms && (
              <Alert kind="info">Only {plural(h.availableRooms.length, 'room')} free for these dates - fewer than the {rooms} you asked for.</Alert>
            )}
            <RoomPicker
              hotelId={h._id}
              rooms={h.availableRooms}
              checkIn={checkIn!}
              checkOut={checkOut!}
              nights={nights}
              wantedGuests={guests}
              wantedRooms={rooms}
              checkInTime={h.checkInTime}
              checkOutTime={h.checkOutTime}
              tiers={h.cancellationTiers}
              selfHref={`${selfHref}#rooms`}
            />
          </>
        )}
      </section>

      <section className="stack" id="reviews">
        <h2 style={{ margin: 0 }}>Guest reviews</h2>
        {!reviews.ok ? (
          <Alert>{reviews.message}</Alert>
        ) : reviews.data.items.length === 0 ? (
          <EmptyState title="No reviews yet" text="Guests can rate the hotel after their stay." />
        ) : (
          <>
            <p className="muted" style={{ margin: 0 }}>
              Average {ratingText(reviews.data.averageRating, reviews.data.ratingCount)}
            </p>
            {reviews.data.items.map((r) => (
              <article key={r.id} className="card">
                <div className="row between">
                  <strong>
                    {'★'.repeat(r.rating)}
                    <span className="muted">{'☆'.repeat(5 - r.rating)}</span> {r.author.name}
                  </strong>
                  <span className="small muted">{date(r.createdAt)}</span>
                </div>
                {r.hidden && <span className="badge badge-yellow">Hidden by a moderator - only you can see it</span>}

{r.text && <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-line' }}>{r.text}</p>}

{!r.hidden && (
  <ReportButton targetType="review" targetId={r.id} />
)}
</article>

            ))}
            <Pagination page={reviewsPage} totalPages={reviews.data.totalPages} params={{ ...stay }} />
          </>
        )}
      </section>
    </div>
  );
}
