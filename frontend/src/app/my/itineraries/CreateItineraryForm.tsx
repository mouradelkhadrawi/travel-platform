'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import type { Country } from '@/lib/types';

/** ITN-01 create itinerary: title, one or more countries, start date. */
export function CreateItineraryForm({ countries }: { countries: Country[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const picked = f.getAll('countries').map(String);
    const errs: Record<string, string> = {};
    if (!String(f.get('title')).trim()) errs.title = 'Title is required';
    if (!picked.length) errs.countries = 'Pick at least one country';
    if (!f.get('startDate')) errs.startDate = 'Start date is required';
    setFields(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError('');
    try {
      const it = await apiFetch<{ _id: string }>('/api/itineraries', {
        method: 'POST',
        body: { title: f.get('title'), countries: picked, startDate: f.get('startDate') },
      });
      router.push(`/my/itineraries/${it._id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) return router.push('/login?next=/my/itineraries');
        setError(err.text);
        setFields(err.fieldErrors());
      }
      setBusy(false);
    }
  }

  if (!open)
    return (
      <button className="btn" onClick={() => setOpen(true)}>
        + New itinerary
      </button>
    );

  return (
    <form className="form card" onSubmit={submit} noValidate style={{ maxWidth: '100%' }}>
      <h2>New itinerary</h2>
      <Alert>{error}</Alert>
      <div className="field">
        <label htmlFor="title">Title</label>
        <input id="title" name="title" maxLength={100} placeholder="Summer in Europe" aria-invalid={!!fields.title} />
        <FieldError error={fields.title} />
      </div>
      <fieldset className="field" style={{ border: 'none', padding: 0, margin: 0 }}>
        <legend style={{ fontWeight: 500, fontSize: '0.9rem', marginBottom: '0.3rem' }}>Countries</legend>
        <div className="row">
          {countries.map((c) => (
            <label key={c.code} className="checkbox">
              <input type="checkbox" name="countries" value={c.code} /> {c.name}
            </label>
          ))}
        </div>
        <FieldError error={fields.countries} />
      </fieldset>
      <div className="field" style={{ maxWidth: 220 }}>
        <label htmlFor="startDate">Start date</label>
        <input id="startDate" name="startDate" type="date" aria-invalid={!!fields.startDate} />
        <FieldError error={fields.startDate} />
      </div>
      <div className="row">
        <button className="btn" disabled={busy}>
          {busy ? 'Creating…' : 'Create'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}
