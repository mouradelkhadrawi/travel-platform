import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { statusBadge } from '@/lib/flight-format';
import type { ContentReport, PageOf } from '@/lib/flight-types';
import { date, label } from '@/lib/format';
import { serverFetch } from '@/lib/server';
import { AdminHeader, pick, qs, requireAdmin } from '../shared';
import { ReportActions } from './ReportActions';

/** GEN-09/10: reported posts, comments, reviews and itineraries - dismiss, hide or delete. */
export const metadata: Metadata = { title: 'Admin · Reports', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const STATUSES = ['OPEN', 'DISMISSED', 'CONTENT_HIDDEN', 'CONTENT_DELETED'];

export default function AdminReportsPage({ searchParams }: { searchParams: SP }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Reports searchParams={searchParams} />
    </Suspense>
  );
}

async function Reports({ searchParams }: { searchParams: SP }) {
  const gate = await requireAdmin();
  if ('fallback' in gate) return gate.fallback;
  const sp = await searchParams;
  const status = pick(sp.status) === 'ALL' ? '' : STATUSES.includes(pick(sp.status)) ? pick(sp.status) : 'OPEN';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const res = await serverFetch<PageOf<ContentReport>>(`/api/admin/reports?${qs({ status, page, limit: 10 })}`);

  return (
    <>
      <AdminHeader active="/admin/reports" />
      <form method="get" className="row small" style={{ marginBottom: '1rem' }}>
        <label htmlFor="status">Show</label>
        <select id="status" name="status" defaultValue={status || 'ALL'} style={{ width: 'auto' }}>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {label(s)}
            </option>
          ))}
          <option value="ALL">All</option>
        </select>
        <button className="btn btn-ghost btn-sm">Apply</button>
      </form>
      {!res.ok ? (
        <ServerError status={res.status} message={res.message} />
      ) : res.data.items.length === 0 ? (
        <EmptyState title={status === 'OPEN' ? 'No open reports' : 'No reports'} text={status === 'OPEN' ? 'Nothing needs moderation right now.' : undefined} />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Reported</th>
                <th>Content</th>
                <th>Reason</th>
                <th>Status</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {res.data.items.map((r) => (
                <tr key={r._id}>
                  <td>{date(r.createdAt)}</td>
                  <td>
                    {label(r.targetType)}
                    <div className="small muted">{r.targetId}</div>
                  </td>
                  <td>
                    {r.reason}
                    {r.details && <div className="small muted">{r.details}</div>}
                  </td>
                  <td>
                    <span className={statusBadge(r.status)}>{label(r.status)}</span>
                  </td>
                  <td>{r.status === 'OPEN' ? <ReportActions id={r._id} /> : <span className="muted small">{r.resolvedAt ? `Resolved ${date(r.resolvedAt)}` : '—'}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {res.ok && <Pagination page={page} totalPages={res.data.totalPages} params={{ status: status || 'ALL' }} />}
    </>
  );
}
