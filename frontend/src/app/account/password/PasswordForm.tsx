'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Alert, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { safeNext } from '@/lib/next-url';

/** ACC-08 change password (also used for the forced change after a temporary password, ACC-07a/13). */
export function PasswordForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'), '/account');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (f.get('newPassword') !== f.get('confirm')) return setFields({ confirm: 'Passwords do not match' });
    setError('');
    setFields({});
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'PATCH',
        body: { currentPassword: f.get('currentPassword'), newPassword: f.get('newPassword') },
      });
      form.reset();
      setDone('Password changed.');
      router.replace(next);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) return router.replace(`/login?next=${encodeURIComponent('/account/password')}`);
        setError(err.text);
        setFields(err.fieldErrors());
      }
    }
  }

  return (
    <form className="form card" onSubmit={submit} noValidate>
      <Alert>{error}</Alert>
      <Alert kind="success">{done}</Alert>
      <div className="field">
        <label htmlFor="currentPassword">Current password</label>
        <input id="currentPassword" name="currentPassword" type="password" autoComplete="current-password" aria-invalid={!!fields.currentPassword} />
        <FieldError error={fields.currentPassword} />
      </div>
      <div className="field">
        <label htmlFor="newPassword">New password</label>
        <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" aria-invalid={!!fields.newPassword} />
        <FieldError error={fields.newPassword} />
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirm new password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" aria-invalid={!!fields.confirm} />
        <FieldError error={fields.confirm} />
      </div>
      <button className="btn">Change password</button>
    </form>
  );
}
