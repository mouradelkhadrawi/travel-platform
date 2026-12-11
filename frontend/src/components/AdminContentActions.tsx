'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, apiFetch } from '@/lib/api';
import { ConfirmButton } from '@/components/ui';

type ContentType = 'post' | 'comment' | 'review' | 'itinerary';

/**
 * GEN-10 (second half): an admin can hide or delete ANY post, comment, review or itinerary
 * directly, without waiting for a report. Hidden content stays visible only to its author and admins.
 * Shown in place of the Report button when the logged-in user is an admin (see ReportButton).
 * Public pages are cached for about a minute (ISR), so a change can take that long to show there.
 */
export function AdminContentActions({ targetType, targetId }: { targetType: ContentType; targetId: string }) {
  const router = useRouter();
  const [state, setState] = useState<'visible' | 'hidden' | 'deleted'>('visible');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function call(path: string, method: 'PATCH' | 'DELETE', next: typeof state) {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/admin/content/${targetType}/${targetId}${path}`, { method });
      setState(next);
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.text : 'Could not change this content. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'deleted') return <span className="small muted">Deleted by admin.</span>;

  return (
    <span className="row small" style={{ display: 'inline-flex', gap: '0.4rem', alignItems: 'center' }}>
      <span className="badge badge-gray">Admin</span>
      {state === 'visible' ? (
        <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => call('/hide', 'PATCH', 'hidden')}>
          Hide
        </button>
      ) : (
        <>
          <span className="muted">Hidden (author and admins only)</span>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => call('/unhide', 'PATCH', 'visible')}>
            Unhide
          </button>
        </>
      )}
      <ConfirmButton message={`Delete this ${targetType} for everyone?`} onConfirm={() => call('', 'DELETE', 'deleted')}>
        Delete
      </ConfirmButton>
      {error && <span className="field-error">{error}</span>}
    </span>
  );
}
