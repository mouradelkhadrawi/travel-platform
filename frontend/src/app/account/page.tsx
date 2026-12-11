
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import {
  Alert,
  FieldError,
  Spinner,
} from '@/components/ui';
import type { User } from '@/lib/types';

interface Profile extends User {
  phone?: string;
  preferredCurrency: string;
}

export default function AccountPage() {
  const { user, loading, setUser } = useAuth();
  const router = useRouter();

  const [profile, setProfile] =
    useState<Profile | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [currency, setCurrency] = useState('');
  const [currencies, setCurrencies] = useState<string[]>([]);
  const [password, setPassword] = useState('');
  const [confirmDelete, setConfirmDelete] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [errors, setErrors] = useState<
    Record<string, string>
  >({});

  useEffect(() => {
    if (loading) return;

    if (!user) {
      router.replace('/login?next=%2Faccount');
      return;
    }

    let active = true;

    apiFetch<Profile>('/api/users/me')
      .then((result) => {
        if (!active) return;

        setProfile(result);
        setName(result.name);
        setPhone(result.phone ?? '');
        setCurrency(result.preferredCurrency ?? '');
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.text
              : 'Could not load your profile.'
          );
        }
      });

    return () => {
      active = false;
    };
  }, [user, loading, router]);

   useEffect(() => {
  let active = true;

  apiFetch<string[]>('/api/currencies')
    .then((result) => {
      if (active) setCurrencies(result);
    })
    .catch(() => {
      if (active) setCurrencies([]);
    });

  return () => {
    active = false;
  };
}, []);
async function saveProfile(e: React.FormEvent) {
    e.preventDefault();

    setError('');
    setSuccess('');

    const validation: Record<string, string> = {};

    if (!name.trim() || name.trim().length > 100) {
      validation.name =
        'Enter a name between 1 and 100 characters.';
    }

    if (
      phone &&
      !/^\+?[0-9 ()-]{6,20}$/.test(phone)
    ) {
      validation.phone = 'Phone number is invalid.';
    }

    if (!/^[A-Z]{3}$/.test(currency)) {
      validation.preferredCurrency =
        'Enter a valid three-letter currency code.';
    }

    setErrors(validation);

    if (Object.keys(validation).length) return;

    setBusy(true);

    try {
      const updated = await apiFetch<Profile>(
        '/api/users/me',
        {
          method: 'PATCH',
          body: {
            name: name.trim(),
            ...(phone.trim()
              ? { phone: phone.trim() }
              : {}),
            preferredCurrency: currency,
          },
        }
      );

      setProfile(updated);
      setUser(updated);
      setName(updated.name);
      setPhone(updated.phone ?? '');
      setCurrency(updated.preferredCurrency);
      setSuccess('Your profile has been updated.');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.text);
        setErrors(err.fieldErrors());
      } else {
        setError('Could not update your profile.');
      }
    } finally {
      setBusy(false);
    }
  }

  async function deactivateAccount(
    e: React.FormEvent
  ) {
    e.preventDefault();

    setError('');
    setSuccess('');
    setErrors({});

    if (!password) {
      setErrors({
        password: 'Please enter your password.',
      });
      return;
    }

    setBusy(true);

    try {
      await apiFetch('/api/users/me', {
        method: 'DELETE',
        body: { password },
      });

      setPassword('');
      setUser(null);
      router.replace('/');
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.text);
        setErrors(err.fieldErrors());
      } else {
        setError('Could not deactivate your account.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user) {
    return <Spinner text="Loading account..." />;
  }

  if (!profile) {
    return error
      ? <Alert>{error}</Alert>
      : <Spinner text="Loading profile..." />;
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>My Account</h1>
          <p className="muted">
            Manage your personal information
            and preferences.
          </p>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {success && (
        <Alert kind="success">{success}</Alert>
      )}

      <section className="card">
        <h2>Personal Information</h2>

        <form
          className="form"
          onSubmit={saveProfile}
          noValidate
        >
          <div className="field">
            <label htmlFor="account-name">
              Full name
            </label>

            <input
              id="account-name"
              value={name}
              maxLength={100}
              required
              disabled={busy}
              onChange={(e) =>
                setName(e.target.value)
              }
            />

            <FieldError error={errors.name} />
          </div>

          <div className="field">
            <label htmlFor="account-email">
              Email address
            </label>

            <input
              id="account-email"
              type="email"
              value={profile.email}
              readOnly
            />

            <span className="small muted">
              Your email cannot be changed here.
            </span>
          </div>

          <div className="field">
            <label htmlFor="account-phone">
              Phone number
            </label>

            <input
              id="account-phone"
              type="tel"
              value={phone}
              maxLength={21}
              disabled={busy}
              onChange={(e) =>
                setPhone(e.target.value)
              }
            />

            <FieldError error={errors.phone} />
          </div>

          <div className="field">
            <label htmlFor="account-currency">
              Preferred currency
            </label>
           <select
  id="account-currency"
  value={currency}
  required
  disabled={busy || currencies.length === 0}
  onChange={(e) => setCurrency(e.target.value)}
>
  <option value="">Select currency</option>

  {currency && !currencies.includes(currency) && (
    <option value={currency}>{currency}</option>
  )}

  {currencies.map((code) => (
    <option key={code} value={code}>
      {code}
    </option>
  ))}
</select>

           <span className="small muted">
  Select your preferred currency.
  {currencies.length === 0 &&
    ' Currency options are currently unavailable.'}
</span>
            <FieldError
              error={errors.preferredCurrency}
            />
          </div>

          <button
            type="submit"
            className="btn"
            disabled={busy}
          >
            {busy ? 'Saving...' : 'Save changes'}
          </button>
        </form>
      </section>

      <section className="card">
        <h2>Account Security</h2>

        <p>Manage your account password.</p>

        <Link
          href="/account/password"
          className="btn btn-ghost"
        >
          Change password
        </Link>
      </section>

      <section className="card">
        <h2>Deactivate Account</h2>

        <p>
          Deactivating your account will disable
          access and end your active sessions.
        </p>

        <p className="muted">
          You cannot deactivate your account while
          you have upcoming confirmed bookings.
        </p>

        {!confirmDelete ? (
          <button
            type="button"
            className="btn btn-danger"
            disabled={busy}
            onClick={() => setConfirmDelete(true)}
          >
            Deactivate account
          </button>
        ) : (
          <form
            className="form"
            onSubmit={deactivateAccount}
          >
            <Alert kind="info">
              Enter your password to confirm
              account deactivation.
            </Alert>

            <div className="field">
              <label htmlFor="delete-password">
                Confirm password
              </label>

              <input
                id="delete-password"
                type="password"
                autoComplete="current-password"
                value={password}
                required
                disabled={busy}
                onChange={(e) =>
                  setPassword(e.target.value)
                }
              />

              <FieldError error={errors.password} />
            </div>

            <div className="row">
              <button
                type="submit"
                className="btn btn-danger"
                disabled={busy}
              >
                {busy
                  ? 'Processing...'
                  : 'Confirm deactivation'}
              </button>

              <button
                type="button"
                className="btn btn-ghost"
                disabled={busy}
                onClick={() => {
                  setConfirmDelete(false);
                  setPassword('');
                  setErrors({});
                  setError('');
                }}
              >
                Cancel
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
