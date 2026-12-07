'use client';

import { useState } from 'react';
import { Alert, ConfirmButton } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { date, label, money } from '@/lib/format';
import { TRANSPORT_MODES, type TransportCost } from '@/lib/types';
import { useEditor } from './context';
import { CitySelect, CurrencySelect, Field, num } from './fields';
import { useAction } from './useAction';

/** ITN-14 intercity transport costs (mode, from/to city, amount, currency, the day it happens). */
export function TransportSection() {
  const { it, reload } = useEditor();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const del = useAction();
  const dayLabel = (dayId: string) => {
    const d = it.days.find((x) => x._id === dayId);
    return d ? `Day ${d.order} (${date(d.date)})` : '';
  };

  return (
    <section className="card stack">
      <div className="row between">
        <h2>Travel between cities</h2>
        {!adding && it.days.length > 0 && (
          <button className="btn btn-sm" onClick={() => setAdding(true)}>
            + Add transport
          </button>
        )}
      </div>
      <Alert>{del.error}</Alert>
      {it.transportCosts.length === 0 && !adding && <p className="muted small">No intercity transport added yet.</p>}
      <ul className="list-plain">
        {it.transportCosts.map((t) =>
          editing === t._id ? (
            <li key={t._id}>
              <TransportForm cost={t} onDone={() => setEditing(null)} />
            </li>
          ) : (
            <li key={t._id} className="row between">
              <span>
                <strong>{label(t.mode)}</strong> {t.fromCityName ?? t.fromCityId} → {t.toCityName ?? t.toCityId} · {money(t.amount, t.currency)}{' '}
                <span className="muted small">{dayLabel(t.dayId)}</span>
              </span>
              <span className="row">
                <button className="btn btn-ghost btn-sm" onClick={() => setEditing(t._id)}>
                  Edit
                </button>
                <ConfirmButton message="Delete this transport cost?" onConfirm={() => del.run(() => apiFetch(`/api/transport-costs/${t._id}`, { method: 'DELETE' })).then(reload)}>
                  Delete
                </ConfirmButton>
              </span>
            </li>
          ),
        )}
      </ul>
      {adding && <TransportForm onDone={() => setAdding(false)} />}
    </section>
  );
}

function TransportForm({ cost, onDone }: { cost?: TransportCost; onDone: () => void }) {
  const { it, cities, currencies, reload } = useEditor();
  const { busy, error, fields, run, setFields } = useAction();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = num(f.get('amount'));
    if (amount === undefined || amount < 0) return setFields({ amount: 'Enter an amount of 0 or more' });
    const body = {
      mode: f.get('mode'),
      fromCityId: f.get('fromCityId'),
      toCityId: f.get('toCityId'),
      amount,
      currency: f.get('currency'),
      dayId: f.get('dayId'),
    };
    const ok = await run(() =>
      cost ? apiFetch(`/api/transport-costs/${cost._id}`, { method: 'PATCH', body }) : apiFetch(`/api/itineraries/${it._id}/transport-costs`, { method: 'POST', body }),
    );
    if (ok) {
      await reload();
      onDone();
    }
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate>
      <Alert>{error}</Alert>
      <div className="form-inline">
        <Field label="Mode" error={fields.mode}>
          <select name="mode" defaultValue={cost?.mode ?? 'FLIGHT'}>
            {TRANSPORT_MODES.map((m) => (
              <option key={m} value={m}>
                {label(m)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="From" error={fields.fromCityId}>
          <CitySelect cities={cities} name="fromCityId" defaultValue={cost?.fromCityId} error={fields.fromCityId} />
        </Field>
        <Field label="To" error={fields.toCityId}>
          <CitySelect cities={cities} name="toCityId" defaultValue={cost?.toCityId} error={fields.toCityId} />
        </Field>
        <Field label="Amount" error={fields.amount}>
          <input name="amount" type="number" min={0} step="0.01" defaultValue={cost?.amount} aria-invalid={!!fields.amount} style={{ width: 110 }} />
        </Field>
        <Field label="Currency" error={fields.currency}>
          <CurrencySelect currencies={currencies} name="currency" defaultValue={cost?.currency ?? it.budgetCurrency} />
        </Field>
        <Field label="On day" error={fields.dayId}>
          <select name="dayId" defaultValue={cost?.dayId ?? it.days[0]?._id}>
            {it.days.map((d) => (
              <option key={d._id} value={d._id}>
                Day {d.order} – {d.cityName}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="row">
        <button className="btn btn-sm" disabled={busy}>
          {busy ? 'Saving…' : cost ? 'Save' : 'Add transport'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
