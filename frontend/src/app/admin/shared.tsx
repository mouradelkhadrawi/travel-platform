import 'server-only';
import { DashTabs } from '@/components/dashboard/DashTabs';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { serverFetch } from '@/lib/server';
import type { User } from '@/lib/types';

/** Only admins may see /admin/* (the backend checks again on every call). */
export async function requireAdmin(): Promise<{ me: User } | { fallback: React.ReactNode }> {
  const me = await serverFetch<User>('/api/auth/me');
  if (!me.ok) return { fallback: <ServerError status={me.status} message={me.message} /> };
  if (me.data.role !== 'ADMIN') return { fallback: <Alert>This page is only for administrators.</Alert> };
  return { me: me.data };
}

export function AdminHeader({ active }: { active: string }) {
  return (
    <>
      <h1>Admin</h1>
      <DashTabs
        active={active}
        tabs={[
          { href: '/admin', label: 'Accounts' },
          { href: '/admin/providers', label: 'Airlines & hotels' },
          { href: '/admin/bookings', label: 'Bookings' },
          { href: '/admin/reports', label: 'Reports' },
          { href: '/admin/audit', label: 'Audit log' },
        ]}
      />
    </>
  );
}

export const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || '';
export const qs = (o: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(o)) if (v !== undefined && v !== '') q.set(k, String(v));
  return q.toString();
};
