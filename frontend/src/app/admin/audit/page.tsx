import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import type { AuditEntry, PageOf } from '@/lib/flight-types';
import { label } from '@/lib/format';
import { serverFetch } from '@/lib/server';
import { AdminHeader, pick, qs, requireAdmin } from '../shared';

/** GEN-07: who did what, when (newest first). */
export const metadata: Metadata = { title: 'Admin · Audit log', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function AdminAuditPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Audit searchParams={searchParams} />
    </Suspense>
  );
}

async function Audit({ searchParams }: { searchParams: SP }) {
  const gate = await requireAdmin();
  if ('fallback' in gate) return gate.fallback;
  const sp = await searchParams;
  const action = pick(sp.action).trim().toUpperCase().replace(/\s+/g, '_');
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const res = await serverFetch<PageOf<AuditEntry>>(`/api/admin/audit-logs?${qs({ action, page, limit: 20 })}`);

  return (
    <>
      <AdminHeader active="/admin/audit" />
      <form method="get" className="form-inline" style={{ marginBottom: '1rem' }}>
        <div className="field">
          <label htmlFor="action">Action (e.g. USER_SUSPENDED)</label>
          <input id="action" name="action" defaultValue={action} />
        </div>
        <button className="btn btn-ghost">Filter</button>
      </form>
      {!res.ok ? (
        <ServerError status={res.status} message={res.message} />
      ) : res.data.items.length === 0 ? (
        <EmptyState title="No entries" />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>When (UTC)</th>
                <th>Who</th>
                <th>Action</th>
                <th>Target</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((e) => (
                <tr key={e._id}>
                  <td className="small">{e.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  <td className="small">
                    {label(e.actorRole)}
                    <div className="muted">{e.actorId}</div>
                  </td>
                  <td>
                    <code>{e.action}</code>
                  </td>
                  <td className="small">
                    {e.targetType ?? '—'}
                    {e.targetId && <div className="muted">{e.targetId}</div>}
                  </td>
                  <td className="small muted" style={{ maxWidth: 320, wordBreak: 'break-word' }}>
                    {e.details && Object.keys(e.details).length ? JSON.stringify(e.details) : '—'}
                    {e.ip && <div>IP {e.ip}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ action }} />}
    </>
  );
}
