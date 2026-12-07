'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { safeNext } from '@/lib/next-url';
import type { User } from '@/lib/types';

export function RegisterForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const { setUser } = useAuth();
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const body = { name: f.get('name'), email: f.get('email'), password: f.get('password'), acceptTerms: f.get('acceptTerms') === 'on' };
    if (body.password !== f.get('confirm')) {
      setFields({ confirm: 'Passwords do not match' });
      return;
    }
    setBusy(true);
    setError('');
    setFields({});
    try {
      await apiFetch('/api/auth/register', { method: 'POST', body });
      // registration does not log in by itself, so log in right away
      const res = await apiFetch<{ user: User }>('/api/auth/login', { method: 'POST', body: { email: body.email, password: body.password } });
      setUser(res.user);
      router.replace(next);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setFields(err.fieldErrors());
        setError(err.text);
      } else setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form card" onSubmit={submit} noValidate>
      <Alert>{error}</Alert>
      <div className="field">
        <label htmlFor="name">Full name</label>
        <input id="name" name="name" autoComplete="name" required maxLength={100} aria-invalid={!!fields.name} />
        <FieldError error={fields.name} />
      </div>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fields.email} />
        <FieldError error={fields.email} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="new-password" required aria-invalid={!!fields.password} />
        <p className="muted small">At least 8 characters, with at least one letter and one number.</p>
        <FieldError error={fields.password} />
      </div>
      <div className="field">
        <label htmlFor="confirm">Confirm password</label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" required aria-invalid={!!fields.confirm} />
        <FieldError error={fields.confirm} />
      </div>
      <label className="checkbox">
        <input type="checkbox" name="acceptTerms" /> I accept the terms of service and privacy policy
      </label>
      <FieldError error={fields.acceptTerms} />
      <button className="btn" disabled={busy}>
        {busy ? 'Creating account…' : 'Create account'}
      </button>
      <p className="muted small">
        Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`}>Log in</Link>
      </p>
    </form>
  );
}
