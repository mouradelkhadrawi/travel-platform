/* eslint-disable @next/next/no-img-element -- hotel photos are served by the backend through the /uploads rewrite */
import Link from 'next/link';
import { money, PLATFORM_CURRENCY } from '@/lib/format';
import { plural, ratingText, stars } from '@/lib/hotel-format';
import type { HotelSearchItem } from '@/lib/hotel-types';

/** One hotel in the search results (HTL-11/12). */
export function HotelCard({ h, href }: { h: HotelSearchItem; href: string }) {
  return (
    <article className="card stack">
      {h.image ? (
        <img src={h.image} alt={h.name} style={{ width: '100%', height: 160, objectFit: 'cover', borderRadius: 8 }} />
      ) : (
        <div className="muted small" style={{ height: 160, display: 'grid', placeItems: 'center', background: '#f1f5f9', borderRadius: 8 }}>
          No photo yet
        </div>
      )}
      <div>
        <h3 style={{ marginBottom: 0 }}>
          <Link href={href}>{h.name}</Link>
        </h3>
        <p className="card-meta" style={{ margin: 0 }}>
          {h.cityName}, {h.countryCode}
          {h.starRating ? ` · ${stars(h.starRating)}` : ''}
        </p>
        <p className="card-meta" style={{ margin: 0 }}>
          {ratingText(h.averageRating, h.ratingCount)}
        </p>
      </div>
      {h.amenities?.length > 0 && <p className="small muted" style={{ margin: 0 }}>{h.amenities.slice(0, 4).join(' · ')}</p>}
      <div className="row between">
        <div>
          <div>
            from <strong>{money(h.startingPricePerNight, PLATFORM_CURRENCY)}</strong> / night
          </div>
          <div className="small muted">
            {money(h.startingStayTotal, PLATFORM_CURRENCY)} for {plural(h.nights, 'night')} · {plural(h.freeRooms, 'room')} free
          </div>
        </div>
        <Link className="btn btn-sm" href={href}>
          See rooms
        </Link>
      </div>
    </article>
  );
}
