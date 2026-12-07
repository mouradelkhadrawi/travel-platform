import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import type { Account, PageOf } from '@/lib/flight-types';
import { date, label } from '@/lib/format';
import { serverFetch } from '@/lib/server';
import { AccountActions } from './AccountActions';
import { AdminHeader, pick, qs, requireAdmin } from './shared';

/** ACC-14/15/16/07a accounts: search, filter, suspend / reactivate, reset password. */
export const metadata: Metadata = { title: 'Admin · Accounts', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const ROLES = ['USER', 'AIRLINE_MODERATOR', 'HOTEL_MODERATOR', 'ADMIN'];
const STATUSES = ['ACTIVE', 'SUSPENDED', 'DEACTIVATED'];

export default function AdminAccountsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Accounts searchParams={searchParams} />
    </Suspense>
  );
}

async function Accounts({ searchParams }: { searchParams: SP }) {
  const gate = await requireAdmin();
  if ('fallback' in gate) return gate.fallback;
  const sp = await searchParams;
  const search = pick(sp.search);
  const role = ROLES.includes(pick(sp.role)) ? pick(sp.role) : '';
  const status = STATUSES.includes(pick(sp.status)) ? pick(sp.status) : '';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const res = await serverFetch<PageOf<Account>>(`/api/admin/accounts?${qs({ search, role, status, page, limit: 10 })}`);

  return (
    <>
      <AdminHeader active="/admin" />
      <form method="get" className="form-inline card" style={{ marginBottom: '1rem' }} aria-label="Filter accounts">
        <div className="field">
          <label htmlFor="search">Name or email</label>
          <input id="search" name="search" defaultValue={search} placeholder="Search…" />
        </div>
        <div className="field">
          <label htmlFor="role">Role</label>
          <select id="role" name="role" defaultValue={role}>
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {label(r)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="status">Status</label>
          <select id="status" name="status" defaultValue={status}>
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {label(s)}
              </option>
            ))}
          </select>
        </div>
        <button className="btn">Filter</button>
      </form>
      <p className="small muted">To create a moderator, open &quot;Airlines &amp; hotels&quot; and use &quot;Add moderator&quot; on the airline or hotel.</p>
      {!res.ok ? (
        <ServerError status={res.status} message={res.message} />
      ) : res.data.items.length === 0 ? (
        <EmptyState title="No accounts match" text="Try another name, email or filter." />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Status</th>
                <th>Joined</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((a) => (
                <tr key={a._id}>
                  <td>{a.name}</td>
                  <td>{a.email}</td>
                  <td>
                    {label(a.role)}
                    {a.assignment && <div className="small muted">{a.assignment.providerType}</div>}
                  </td>
                  <td>
                    <span className={statusBadge(a.status)}>{label(a.status)}</span>
                  </td>
                  <td>{date(a.createdAt)}</td>
                  <td>{a.role === 'ADMIN' || a._id === gate.me._id ? <span className="muted small">—</span> : <AccountActions account={a} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ search, role, status }} />}
    </>
  );
}
