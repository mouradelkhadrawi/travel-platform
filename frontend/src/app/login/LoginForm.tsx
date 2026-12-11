'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { safeNext } from '@/lib/next-url';
import type { User } from '@/lib/types';

/** ACC-04: each role's home page after login. */
const ROLE_HOME: Record<string, string> = {
  ADMIN: '/admin',
  AIRLINE_MODERATOR: '/moderator/airline',
  HOTEL_MODERATOR: '/moderator/hotel',
  USER: '/',
};

export function LoginForm() {
  const router = useRouter();
  const requested = useSearchParams().get('next');
  const next = safeNext(requested);
  const { setUser } = useAuth();
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    setFields({});
    try {
      const res = await apiFetch<{ user: User; mustChangePassword?: boolean }>('/api/auth/login', {
        method: 'POST',
        body: { email: f.get('email'), password: f.get('password') },
      });
      setUser(res.user);
      // ACC-04: without a ?next= link, land on the role's home page; ACC-10: otherwise go back there.
      const target = requested && next !== '/' ? next : ROLE_HOME[res.user.role] ?? '/';
      // ACC-07a/13: accounts with a temporary password must change it first.
      router.replace(res.mustChangePassword ? `/account/password?next=${encodeURIComponent(target)}` : target);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.text);
        setFields(err.fieldErrors());
      } else setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="form card" onSubmit={submit} noValidate>
      <Alert>{error}</Alert>
      <div className="field">
        <label htmlFor="email">Email</label>
        <input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!fields.email} />
        <FieldError error={fields.email} />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required aria-invalid={!!fields.password} />
        <FieldError error={fields.password} />
      </div>
      <button className="btn" disabled={busy}>
        {busy ? 'Logging in…' : 'Log in'}
      </button>
      <p className="muted small">
        No account? <Link href={`/register?next=${encodeURIComponent(next)}`}>Sign up</Link>
      </p>
    </form>
  );
}
