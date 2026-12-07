import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DashTabs } from '@/components/dashboard/DashTabs';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import type { PageOf, Provider } from '@/lib/flight-types';
import { date } from '@/lib/format';
import { getCities } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import { AdminHeader, pick, qs, requireAdmin } from '../shared';
import { AddModerator, CreateProvider, ProviderToggle } from './ProviderForms';

/** FLT-01 / HTL-01 create airlines + hotels, ACC-13 create their moderator, ACC-15 (de)activate them. */
export const metadata: Metadata = { title: 'Admin · Airlines & hotels', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function AdminProvidersPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Providers searchParams={searchParams} />
    </Suspense>
  );
}

async function Providers({ searchParams }: { searchParams: SP }) {
  const gate = await requireAdmin();
  if ('fallback' in gate) return gate.fallback;
  const sp = await searchParams;
  const type = pick(sp.type) === 'hotel' ? 'hotel' : 'airline';
  const search = pick(sp.search);
  const active = ['true', 'false'].includes(pick(sp.active)) ? pick(sp.active) : '';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const [res, cities] = await Promise.all([
    serverFetch<PageOf<Provider>>(`/api/admin/providers?${qs({ type, search, active, page, limit: 10, sortBy: 'name', order: 'asc' })}`),
    type === 'hotel' ? getCities().catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <>
      <AdminHeader active="/admin/providers" />
      <DashTabs
        active={`/admin/providers?type=${type}`}
        tabs={[
          { href: '/admin/providers?type=airline', label: 'Airlines' },
          { href: '/admin/providers?type=hotel', label: 'Hotels' },
        ]}
      />
      <div className="stack">
        <CreateProvider type={type} cities={cities.map((c) => ({ cityId: c.cityId, name: c.name, countryCode: c.countryCode }))} />
        <form method="get" className="form-inline" aria-label="Filter">
          <input type="hidden" name="type" value={type} />
          <div className="field">
            <label htmlFor="search">Search</label>
            <input id="search" name="search" defaultValue={search} placeholder={type === 'airline' ? 'Name or code' : 'Name or city'} />
          </div>
          <div className="field">
            <label htmlFor="active">Status</label>
            <select id="active" name="active" defaultValue={active}>
              <option value="">All</option>
              <option value="true">Active</option>
              <option value="false">Deactivated</option>
            </select>
          </div>
          <button className="btn btn-ghost">Filter</button>
        </form>
        {!res.ok ? (
          <ServerError status={res.status} message={res.message} />
        ) : res.data.items.length === 0 ? (
          <EmptyState title={`No ${type}s found`} text={`Create the first ${type} with the button above.`} />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>{type === 'airline' ? 'Code' : 'City'}</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th>Moderator</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {res.data.items.map((p) => (
                  <tr key={p._id}>
                    <td>{p.name}</td>
                    <td>{type === 'airline' ? p.code : `${p.cityName ?? ''}${p.countryCode ? `, ${p.countryCode}` : ''}`}</td>
                    <td>
                      <span className={statusBadge(p.isActive ? 'ACTIVE' : 'DEACTIVATED')}>{p.isActive ? 'Active' : 'Deactivated'}</span>
                    </td>
                    <td>{date(p.createdAt)}</td>
                    <td>{p.moderatorId ? <span className="badge badge-green">Assigned</span> : <AddModerator type={type} provider={p} />}</td>
                    <td>
                      <ProviderToggle type={type} provider={p} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ type, search, active }} />}
      </div>
    </>
  );
}
