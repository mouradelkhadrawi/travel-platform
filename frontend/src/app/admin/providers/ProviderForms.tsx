'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, ConfirmButton, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Provider } from '@/lib/flight-types';

type Type = 'airline' | 'hotel';

/** FLT-01 / HTL-01: the admin creates the airline or hotel first, then its moderator. */
export function CreateProvider({ type, cities }: { type: Type; cities: { cityId: string; name: string; countryCode: string }[] }) {
  const { busy, error, success, fieldErrors, run } = useSubmit();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: '', code: '', address: '', cityId: '', starRating: '' });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  if (!open)
    return (
      <div className="stack">
        <Alert kind="success">{success}</Alert>
        <div>
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            + New {type}
          </button>
        </div>
      </div>
    );

  return (
    <form
      className="card stack"
      noValidate
      aria-label={`New ${type}`}
      onSubmit={async (e) => {
        e.preventDefault();
        const body =
          type === 'airline'
            ? { name: v.name.trim(), code: v.code.trim().toUpperCase() }
            : { name: v.name.trim(), address: v.address.trim(), cityId: v.cityId, ...(v.starRating ? { starRating: Number(v.starRating) } : {}) };
        const out = await run(() => apiFetch(type === 'airline' ? '/api/airlines' : '/api/hotels', { method: 'POST', body }), `${type === 'airline' ? 'Airline' : 'Hotel'} created. Now add its moderator.`);
        if (out) {
          setV({ name: '', code: '', address: '', cityId: '', starRating: '' });
          setOpen(false);
        }
      }}
    >
      <h2 style={{ margin: 0 }}>New {type}</h2>
      <div className="form-inline">
        <div className="field">
          <label htmlFor="p-name">Name</label>
          <input id="p-name" value={v.name} onChange={set('name')} maxLength={120} />
          <FieldError error={fieldErrors.name} />
        </div>
        {type === 'airline' ? (
          <div className="field">
            <label htmlFor="p-code">Code (2–3 letters/digits)</label>
            <input id="p-code" value={v.code} onChange={set('code')} maxLength={3} style={{ width: 100 }} />
            <FieldError error={fieldErrors.code} />
          </div>
        ) : (
          <>
            <div className="field">
              <label htmlFor="p-address">Address</label>
              <input id="p-address" value={v.address} onChange={set('address')} maxLength={250} />
              <FieldError error={fieldErrors.address} />
            </div>
            <div className="field">
              <label htmlFor="p-city">City</label>
              <select id="p-city" value={v.cityId} onChange={set('cityId')}>
                <option value="">Choose…</option>
                {cities.map((c) => (
                  <option key={c.cityId} value={c.cityId}>
                    {c.name}, {c.countryCode}
                  </option>
                ))}
              </select>
              <FieldError error={fieldErrors.cityId} />
            </div>
            <div className="field">
              <label htmlFor="p-stars">Stars (optional)</label>
              <select id="p-stars" value={v.starRating} onChange={set('starRating')}>
                <option value="">—</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}
      </div>
      <Alert>{error}</Alert>
      <div className="row">
        <button className="btn" disabled={busy}>
          {busy ? 'Creating…' : `Create ${type}`}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** ACC-13: moderator account linked to this provider, with a temporary password (changed at first login). */
export function AddModerator({ type, provider }: { type: Type; provider: Provider }) {
  const { busy, error, success, fieldErrors, run } = useSubmit();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ name: '', email: '', temporaryPassword: '' });
  if (success) return <span className="small" style={{ color: 'var(--success)' }}>{success}</span>;
  if (!open)
    return (
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(true)}>
        Add moderator
      </button>
    );
  return (
    <form
      className="stack"
      noValidate
      style={{ minWidth: 220 }}
      aria-label={`Moderator for ${provider.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            apiFetch('/api/admin/moderators', {
              method: 'POST',
              body: { ...v, name: v.name.trim(), email: v.email.trim(), role: type === 'airline' ? 'AIRLINE_MODERATOR' : 'HOTEL_MODERATOR', providerId: provider._id },
            }),
          'Moderator created - share the temporary password with them.',
        );
      }}
    >
      <input aria-label="Moderator name" placeholder="Name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
      <FieldError error={fieldErrors.name} />
      <input aria-label="Moderator email" type="email" placeholder="Email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
      <FieldError error={fieldErrors.email} />
      <input aria-label="Temporary password" placeholder="Temporary password" autoComplete="off" value={v.temporaryPassword} onChange={(e) => setV({ ...v, temporaryPassword: e.target.value })} />
      <FieldError error={fieldErrors.temporaryPassword} />
      {error && !Object.keys(fieldErrors).length && <p className="field-error">{error}</p>}
      <div className="row">
        <button className="btn btn-sm" disabled={busy}>
          {busy ? 'Creating…' : 'Create'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** ACC-15: a deactivated provider disappears from search; confirmed bookings stay valid. */
export function ProviderToggle({ type, provider }: { type: Type; provider: Provider }) {
  const { busy, error, run } = useSubmit();
  const url = (action: string) => `/api/admin/providers/${type}/${provider._id}/${action}`;
  return (
    <div className="stack">
      {provider.isActive ? (
        <ConfirmButton message={`Hide ${provider.name} from search?`} onConfirm={() => run(() => apiFetch(url('deactivate'), { method: 'PATCH' }))}>
          Deactivate
        </ConfirmButton>
      ) : (
        <button type="button" className="btn btn-sm" disabled={busy} onClick={() => run(() => apiFetch(url('reactivate'), { method: 'PATCH' }))}>
          Reactivate
        </button>
      )}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}
