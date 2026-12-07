'use client';
/* eslint-disable @next/next/no-img-element */

import { useState } from 'react';
import { Alert, ConfirmButton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { date, label, money } from '@/lib/format';
import type { ItineraryDay } from '@/lib/types';
import { ActivityForm } from './ActivityForm';
import { BudgetForm } from './BudgetForm';
import { useEditor } from './context';
import { CitySelect, Field } from './fields';
import { useAction } from './useAction';

/** One day: city & notes (ITN-04/09), move/delete (ITN-05/06), activities + photos (ITN-10/11), budget (ITN-13). */
export function DayCard({ day, last }: { day: ItineraryDay; last: boolean }) {
  const { it, cities, reload } = useEditor();
  const [mode, setMode] = useState<'view' | 'edit' | 'activity' | 'budget'>('view');
  const [editActivity, setEditActivity] = useState<string | null>(null);
  const [editBudget, setEditBudget] = useState<string | null>(null);
  const act = useAction();
  const base = `/api/itineraries/${it._id}/days/${day._id}`;

  const call = (fn: () => Promise<unknown>) => act.run(fn).then((ok) => (ok ? reload() : undefined));
  const move = (position: number) => call(() => apiFetch(`/api/itineraries/${it._id}/days/reorder`, { method: 'PATCH', body: { dayId: day._id, position } }));

  async function saveDay(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const ok = await act.run(() => apiFetch(base, { method: 'PATCH', body: { cityId: f.get('cityId'), notes: f.get('notes') } }));
    if (ok) {
      await reload();
      setMode('view');
    }
  }

  async function upload(activityId: string, file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) return act.setFields({ image: 'Only JPG or PNG images are allowed' });
    if (file.size > 5 * 1024 * 1024) return act.setFields({ image: 'The image must be 5 MB or smaller' });
    const body = new FormData();
    body.append('file', file);
    await call(() => apiFetch(`/api/activities/${activityId}/images`, { method: 'POST', body }));
  }

  return (
    <section className="card day stack" id={`day-${day.order}`}>
      <div className="day-head">
        <h3>
          Day {day.order} · {day.cityName} <span className="muted small">{date(day.date)}</span>
        </h3>
        <div className="row">
          <span className="small">
            Day total: <strong>{money(day.dayTotal, it.budgetCurrency)}</strong>
          </span>
          <button className="btn btn-ghost btn-sm" disabled={day.order === 1 || act.busy} onClick={() => move(day.order - 1)} aria-label="Move day up">
            ↑
          </button>
          <button className="btn btn-ghost btn-sm" disabled={last || act.busy} onClick={() => move(day.order + 1)} aria-label="Move day down">
            ↓
          </button>
          <button className="btn btn-ghost btn-sm" onClick={() => setMode(mode === 'edit' ? 'view' : 'edit')}>
            Edit day
          </button>
          <ConfirmButton message="Delete this day with its activities and budget?" onConfirm={() => call(() => apiFetch(base, { method: 'DELETE' }))}>
            Delete
          </ConfirmButton>
        </div>
      </div>
      <Alert>{act.error}</Alert>
      {act.fields.image && <Alert>{act.fields.image}</Alert>}

      {mode === 'edit' ? (
        <form className="form-inline" onSubmit={saveDay}>
          <Field label="City" error={act.fields.cityId}>
            <CitySelect cities={cities} name="cityId" defaultValue={day.cityId} error={act.fields.cityId} />
          </Field>
          <Field label="Notes" error={act.fields.notes}>
            <input name="notes" maxLength={2000} defaultValue={day.notes} style={{ minWidth: 260 }} />
          </Field>
          <button className="btn btn-sm" disabled={act.busy}>
            Save
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMode('view')}>
            Cancel
          </button>
        </form>
      ) : (
        day.notes && <p style={{ margin: 0 }}>{day.notes}</p>
      )}

      <div>
        <h4 style={{ margin: '0.25rem 0' }}>Activities</h4>
        {day.activities.length === 0 && <p className="muted small">No activities yet.</p>}
        <ul className="list-plain">
          {day.activities.map((a) =>
            editActivity === a._id ? (
              <li key={a._id}>
                <ActivityForm dayId={day._id} activity={a} onDone={() => setEditActivity(null)} />
              </li>
            ) : (
              <li key={a._id} className="stack">
                <div className="row between">
                  <span>
                    <strong>
                      {a.time ? `${a.time} · ` : ''}
                      {a.name}
                    </strong>
                    {a.cost !== undefined && a.cost !== null && <span className="muted small"> · {money(a.cost, a.costCurrency)}</span>}
                  </span>
                  <span className="row">
                    <button className="btn btn-ghost btn-sm" onClick={() => setEditActivity(a._id)}>
                      Edit
                    </button>
                    <ConfirmButton message="Delete this activity?" onConfirm={() => call(() => apiFetch(`/api/activities/${a._id}`, { method: 'DELETE' }))}>
                      Delete
                    </ConfirmButton>
                  </span>
                </div>
                {a.description && <p className="small" style={{ margin: 0 }}>{a.description}</p>}
                <div className="thumbs">
                  {a.images.map((img) => (
                    <span key={img._id} className="stack" style={{ textAlign: 'center' }}>
                      <img src={img.url} alt={a.name} />
                      <ConfirmButton
                        className="btn btn-ghost btn-sm"
                        message="Remove photo?"
                        onConfirm={() => call(() => apiFetch(`/api/activities/${a._id}/images/${img._id}`, { method: 'DELETE' }))}
                      >
                        Remove
                      </ConfirmButton>
                    </span>
                  ))}
                </div>
                {a.images.length < 5 && (
                  <label className="small muted">
                    Add photo (JPG/PNG, max 5 MB):{' '}
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      style={{ width: 'auto', border: 'none' }}
                      onChange={(e) => {
                        void upload(a._id, e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </li>
            ),
          )}
        </ul>
        {mode === 'activity' ? (
          <ActivityForm dayId={day._id} onDone={() => setMode('view')} />
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={() => setMode('activity')}>
            + Add activity
          </button>
        )}
      </div>

      <div>
        <h4 style={{ margin: '0.25rem 0' }}>Budget</h4>
        {day.budgets.length === 0 && <p className="muted small">No budget entries yet.</p>}
        <ul className="list-plain">
          {day.budgets.map((b) =>
            editBudget === b._id ? (
              <li key={b._id}>
                <BudgetForm dayId={day._id} entry={b} onDone={() => setEditBudget(null)} />
              </li>
            ) : (
              <li key={b._id} className="row between">
                <span>
                  {label(b.category)}: <strong>{money(b.amount, b.currency)}</strong>
                  {b.description && <span className="muted small"> · {b.description}</span>}
                </span>
                <span className="row">
                  <button className="btn btn-ghost btn-sm" onClick={() => setEditBudget(b._id)}>
                    Edit
                  </button>
                  <ConfirmButton message="Delete this budget entry?" onConfirm={() => call(() => apiFetch(`/api/budgets/${b._id}`, { method: 'DELETE' }))}>
                    Delete
                  </ConfirmButton>
                </span>
              </li>
            ),
          )}
        </ul>
        {mode === 'budget' ? (
          <BudgetForm dayId={day._id} onDone={() => setMode('view')} />
        ) : (
          <button className="btn btn-ghost btn-sm" onClick={() => setMode('budget')}>
            + Add budget entry
          </button>
        )}
      </div>
    </section>
  );
}
