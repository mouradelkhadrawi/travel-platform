import 'server-only';
import { DashTabs } from '@/components/dashboard/DashTabs';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { ratingText, stars } from '@/lib/hotel-format';
import type { Hotel } from '@/lib/hotel-types';
import { serverFetch } from '@/lib/server';
import type { User } from '@/lib/types';

/**
 * Loads the logged-in hotel moderator's hotel (a moderator manages exactly one hotel, ACC-13).
 * Returns either the hotel or the element to render instead (login / no access).
 */
export async function loadMyHotel(): Promise<{ hotel: Hotel } | { fallback: React.ReactNode }> {
  const me = await serverFetch<User & { assignment?: { providerType: string; providerId: string } }>('/api/auth/me');
  if (!me.ok) return { fallback: <ServerError status={me.status} message={me.message} /> };
  if (me.data.role !== 'HOTEL_MODERATOR' || !me.data.assignment?.providerId) return { fallback: <Alert>This page is only for hotel moderators.</Alert> };
  const h = await serverFetch<Hotel>(`/api/hotels/${me.data.assignment.providerId}`);
  if (!h.ok) return { fallback: <ServerError status={h.status} message={h.message} /> };
  return { hotel: h.data };
}

export function HotelHeader({ hotel, active }: { hotel: Hotel; active: string }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1 style={{ margin: 0 }}>{hotel.name}</h1>
          <span className="muted small">
            {hotel.starRating ? `${stars(hotel.starRating)} · ` : ''}
            {hotel.cityName}, {hotel.countryCode} · {ratingText(hotel.averageRating, hotel.ratingCount)}{' '}
            {hotel.isActive === false && <span className="badge badge-red">Deactivated by admin</span>}
          </span>
        </div>
      </div>
      <DashTabs
        active={active}
        tabs={[
          { href: '/moderator/hotel', label: 'Rooms & availability' },
          { href: '/moderator/hotel/calendar', label: 'Calendar' },
          { href: '/moderator/hotel/reservations', label: 'Reservations' },
          { href: '/moderator/hotel/policies', label: 'Policies' },
          { href: '/moderator/hotel/profile', label: 'Profile & photos' },
        ]}
      />
    </>
  );
}
