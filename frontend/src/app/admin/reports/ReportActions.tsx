'use client';

import { useSubmit } from '@/components/dashboard/useSubmit';
import { ConfirmButton } from '@/components/ui';
import { apiFetch } from '@/lib/api';

/** GEN-10: dismiss the report, hide the content (author + admins still see it) or delete it (confirmed first). */
export function ReportActions({ id }: { id: string }) {
  const { busy, error, run } = useSubmit();
  const resolve = (action: string) => run(() => apiFetch(`/api/admin/reports/${id}`, { method: 'PATCH', body: { action } }));
  return (
    <div className="stack" style={{ minWidth: 200 }}>
      <div className="row">
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => resolve('DISMISSED')}>
          Dismiss
        </button>
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => resolve('CONTENT_HIDDEN')}>
          Hide content
        </button>
        <ConfirmButton message="Delete this content for everyone?" onConfirm={() => resolve('CONTENT_DELETED')}>
          Delete
        </ConfirmButton>
      </div>
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
