'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { Alert, ConfirmButton, EmptyState, PrintButton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { date, money } from '@/lib/format';
import type { City, Country, Itinerary } from '@/lib/types';
import { EditorContext, useEditor } from './context';
import { DayCard } from './DayCard';
import { CitySelect, Field, num } from './fields';
import { TransportSection } from './TransportSection';
import { useAction } from './useAction';

/**
 * ITN-01..14 itinerary editor (SSR gives the first data, this client component handles edits).
 * After every change we re-read the itinerary, because dates, day totals, city groups and the
 * converted budget total are all computed by the backend.
 */
export function ItineraryEditor({
  initial,
  cities,
  countries,
  currencies,
  cloned,
}: {
  initial: Itinerary;
  cities: City[];
  countries: Country[];
  currencies: string[];
  cloned?: boolean;
}) {
  const [it, setIt] = useState(initial);
  const reload = useCallback(async () => {
    setIt(await apiFetch<Itinerary>(`/api/itineraries/${initial._id}`));
  }, [initial._id]);

  return (
    <EditorContext.Provider value={{ it, cities, currencies, reload }}>
      <div className="stack">
        {cloned && <Alert kind="success">Copied! This is your own private copy – change anything you like.</Alert>}
        <Header countries={countries} />
        <Totals />
        {it.days.length === 0 ? (
          <EmptyState title="No days yet" text="Add the first day of your trip below." />
        ) : (
          it.days.map((d) => <DayCard key={d._id} day={d} last={d.order === it.days.length} />)
        )}
        <AddDayForm />
        <TransportSection />
      </div>
    </EditorContext.Provider>
  );
}

function Header({ countries }: { countries: Country[] }) {
  const router = useRouter();
  const { it, reload } = useEditor();
  const [editing, setEditing] = useState(false);
  const { busy, error, fields, run } = useAction();

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await run(() =>
      apiFetch(`/api/itineraries/${it._id}`, {
        method: 'PATCH',
        body: { title: f.get('title'), countries: f.getAll('countries'), startDate: f.get('startDate') },
      }),
    );
    if (ok) {
      await reload();
      setEditing(false);
    }
  }

  const toggleVisibility = () =>
    run(() => apiFetch(`/api/itineraries/${it._id}`, { method: 'PATCH', body: { visibility: it.visibility === 'PUBLIC' ? 'PRIVATE' : 'PUBLIC' } })).then(
      async (ok) => {
        if (ok) await reload();
      },
    );

  return (
    <div className="stack">
      <p className="small">
        <Link href="/my/itineraries">← My itineraries</Link>
      </p>
      <Alert>{error}</Alert>
      {editing ? (
        <form className="form card" onSubmit={save} noValidate style={{ maxWidth: '100%' }}>
          <Field label="Title" error={fields.title}>
            <input name="title" defaultValue={it.title} maxLength={100} aria-invalid={!!fields.title} />
          </Field>
          <Field label="Countries" error={fields.countries}>
            <div className="row">
              {countries.map((c) => (
                <label key={c.code} className="checkbox">
                  <input type="checkbox" name="countries" value={c.code} defaultChecked={it.countries.includes(c.code)} /> {c.name}
                </label>
              ))}
            </div>
          </Field>
          <Field label="Start date" error={fields.startDate} width={220}>
            <input name="startDate" type="date" defaultValue={it.startDate.slice(0, 10)} />
          </Field>
          <div className="row">
            <button className="btn" disabled={busy}>
              Save
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <div className="page-head">
          <div>
            <h1>{it.title}</h1>
            <p className="muted" style={{ margin: 0 }}>
              {date(it.startDate)}
              {it.endDate ? ` – ${date(it.endDate)}` : ''} · {it.dayCount} day{it.dayCount === 1 ? '' : 's'} · {it.countries.join(', ')} ·{' '}
              <span className={`badge ${it.visibility === 'PUBLIC' ? 'badge-green' : ''}`}>{it.visibility.toLowerCase()}</span>
            </p>
            {it.clonedFrom && (
              <p className="small muted">
                Copied from “{it.clonedFrom.title}” by{' '}
                <Link href={`/authors/${it.clonedFrom.authorId}`}>{it.clonedFrom.authorName}</Link>
              </p>
            )}
          </div>
          <div className="row">
            <PrintButton />
            <button className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
              Edit details
            </button>
            <button className="btn btn-ghost btn-sm" onClick={toggleVisibility} disabled={busy}>
              Make {it.visibility === 'PUBLIC' ? 'private' : 'public'}
            </button>
            {it.visibility === 'PUBLIC' && (
              <Link className="btn btn-ghost btn-sm" href={`/itineraries/${it._id}`}>
                Public page
              </Link>
            )}
            <ConfirmButton
              message="Delete this whole itinerary?"
              onConfirm={() =>
                run(() => apiFetch(`/api/itineraries/${it._id}`, { method: 'DELETE' })).then((ok) => {
                  if (ok) router.replace('/my/itineraries');
                })
              }
            >
              Delete itinerary
            </ConfirmButton>
          </div>
        </div>
      )}
      <nav className="tabs">
        <Link className="active" href={`/my/itineraries/${it._id}`}>
          Plan
        </Link>
        <Link href={`/my/itineraries/${it._id}/budget`}>Budget summary</Link>
        <Link href={`/my/itineraries/${it._id}/hotels`}>Find hotels</Link>
        <Link href={`/my/itineraries/${it._id}/flights`}>Find flights</Link>
      </nav>
    </div>
  );
}

function Totals() {
  const { it } = useEditor();
  return (
    <div className="card row between">
      <div>
        Estimated total: <strong>{it.budgetTotal === null ? 'not available' : money(it.budgetTotal, it.budgetCurrency)}</strong>
        {it.rateDate && <span className="muted small"> · exchange rates from {it.rateDate}</span>}
      </div>
      {it.ratesStale && <span className="badge badge-yellow">Live rates unavailable – using last saved rates</span>}
      {it.budgetError && <span className="badge badge-red">{it.budgetError}</span>}
      {it.cityGroups.length > 0 && (
        <p className="small muted" style={{ width: '100%', margin: 0 }}>
          {it.cityGroups.map((g) => `${g.cityName}: day ${g.firstDay}${g.lastDay > g.firstDay ? `–${g.lastDay}` : ''}`).join(' → ')}
        </p>
      )}
    </div>
  );
}

function AddDayForm() {
  const { it, cities, reload } = useEditor();
  const { busy, error, fields, run } = useAction();
  const [key, setKey] = useState(0);
  const allowed = cities.filter((c) => it.countries.includes(c.countryCode));

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const position = num(f.get('position'));
    const ok = await run(() =>
      apiFetch(`/api/itineraries/${it._id}/days`, {
        method: 'POST',
        body: { cityId: f.get('cityId'), notes: f.get('notes') || undefined, ...(position ? { position } : {}) },
      }),
    );
    if (ok) {
      await reload();
      setKey(key + 1); // clears the form
    }
  }

  if (it.days.length >= 60) return <Alert kind="info">An itinerary can have at most 60 days.</Alert>;
  return (
    <form key={key} className="card stack" onSubmit={submit} noValidate>
      <h2>Add a day</h2>
      <Alert>{error}</Alert>
      <div className="form-inline">
        <Field label="City" error={fields.cityId}>
          <CitySelect cities={allowed.length ? allowed : cities} name="cityId" error={fields.cityId} />
        </Field>
        <Field label="Notes (optional)" error={fields.notes}>
          <input name="notes" maxLength={2000} style={{ minWidth: 240 }} />
        </Field>
        <Field label="Insert at day (optional)" error={fields.position}>
          <input name="position" type="number" min={1} max={it.days.length + 1} placeholder={`${it.days.length + 1}`} style={{ width: 110 }} />
        </Field>
        <button className="btn" disabled={busy}>
          {busy ? 'Adding…' : 'Add day'}
        </button>
      </div>
    </form>
  );
}

