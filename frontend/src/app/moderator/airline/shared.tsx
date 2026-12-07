import 'server-only';
import { DashTabs } from '@/components/dashboard/DashTabs';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import type { Airline } from '@/lib/flight-types';
import { serverFetch } from '@/lib/server';
import type { User } from '@/lib/types';

/**
 * Loads the logged-in airline moderator's airline (FLT-01: a moderator manages exactly one airline).
 * Returns either the airline or the element to render instead (login / no access).
 */
export async function loadMyAirline(): Promise<{ airline: Airline } | { fallback: React.ReactNode }> {
  const me = await serverFetch<User & { assignment?: { providerId: string } }>('/api/auth/me');
  if (!me.ok) return { fallback: <ServerError status={me.status} message={me.message} /> };
  if (me.data.role !== 'AIRLINE_MODERATOR' || !me.data.assignment?.providerId) return { fallback: <Alert>This page is only for airline moderators.</Alert> };
  const a = await serverFetch<Airline>(`/api/airlines/${me.data.assignment.providerId}`);
  if (!a.ok) return { fallback: <ServerError status={a.status} message={a.message} /> };
  return { airline: a.data };
}

export function AirlineHeader({ airline, active }: { airline: Airline; active: string }) {
  return (
    <>
      <div className="page-head">
        <div className="row">
          {airline.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- served by the backend through the /uploads rewrite
            <img src={airline.logoUrl} alt={`${airline.name} logo`} width={48} height={48} style={{ objectFit: 'contain', borderRadius: 8, border: '1px solid var(--border)' }} />
          )}
          <div>
            <h1 style={{ margin: 0 }}>{airline.name}</h1>
            <span className="muted small">
              Airline code {airline.code} {airline.isActive === false && <span className="badge badge-red">Deactivated by admin</span>}
            </span>
          </div>
        </div>
      </div>
      <DashTabs
        active={active}
        tabs={[
          { href: '/moderator/airline', label: 'Flights' },
          { href: '/moderator/airline/policies', label: 'Policies' },
          { href: '/moderator/airline/profile', label: 'Profile & logo' },
        ]}
      />
    </>
  );
}
