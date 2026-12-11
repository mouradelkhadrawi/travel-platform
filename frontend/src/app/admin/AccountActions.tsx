'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { ConfirmButton, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Account } from '@/lib/flight-types';

/** ACC-15/16 suspend / reactivate (suspension logs the person out at once), ACC-07a temporary password. */
export function AccountActions({ account }: { account: Account }) {
  const { busy, error, success, run } = useSubmit();
  const reset = useSubmit();
  const [resetting, setResetting] = useState(false);
  const [temp, setTemp] = useState('');

  return (
    <div className="stack" style={{ minWidth: 220 }}>
      <div className="row">
        {account.status === 'SUSPENDED' ? (
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => apiFetch(`/api/admin/accounts/${account._id}/reactivate`, { method: 'PATCH' }), 'Reactivated')}>
            Reactivate
          </button>
        ) : account.status === 'ACTIVE' ? (
          <ConfirmButton message={`Suspend ${account.name}? They are logged out now.`} onConfirm={() => run(() => apiFetch(`/api/admin/accounts/${account._id}/suspend`, { method: 'PATCH', body: {} }), 'Suspended')}>
            Suspend
          </ConfirmButton>
        ) : null}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setResetting((r) => !r)}>
          Reset password
        </button>
      </div>
      {resetting && (
        <form
          className="row"
          noValidate
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await reset.run(
              () => apiFetch(`/api/admin/users/${account._id}/reset-password`, { method: 'POST', body: { temporaryPassword: temp } }),
              `Temporary password set. Give it to ${account.name}; they must change it at next login.`,
              { refresh: false },
            );
            if (ok !== undefined) {
              setTemp('');
              setResetting(false);
            }
          }}
        >
          <input aria-label={`Temporary password for ${account.name}`} type="text" autoComplete="off" placeholder="Temporary password" value={temp} onChange={(e) => setTemp(e.target.value)} style={{ width: 170 }} />
          <button className="btn btn-sm" disabled={reset.busy}>
            {reset.busy ? 'Saving…' : 'Set'}
          </button>
        </form>
      )}
      <FieldError error={error || reset.fieldErrors.temporaryPassword || reset.error} />
      {(success || reset.success) && <span className="small" style={{ color: 'var(--success)' }}>{success || reset.success}</span>}
    </div>
  );
}
