'use client';

import { Alert } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Activity } from '@/lib/types';
import { useEditor } from './context';
import { CurrencySelect, Field, num, str } from './fields';
import { useAction } from './useAction';

/** ITN-10/11 add or edit an activity (name required; time HH:mm; cost needs a currency). */
export function ActivityForm({ dayId, activity, onDone }: { dayId: string; activity?: Activity; onDone: () => void }) {
  const { it, currencies, reload } = useEditor();
  const { busy, error, fields, run } = useAction();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const cost = num(f.get('cost'));
    const body: Record<string, unknown> = {
      name: str(f.get('name')),
      description: str(f.get('description')),
      ...(f.get('time') ? { time: f.get('time') } : {}),
      ...(cost !== undefined ? { cost, costCurrency: f.get('costCurrency') } : {}),
    };
    const ok = await run(() =>
      activity
        ? apiFetch(`/api/activities/${activity._id}`, { method: 'PATCH', body })
        : apiFetch(`/api/itineraries/${it._id}/days/${dayId}/activities`, { method: 'POST', body }),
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
        <Field label="Activity" error={fields.name}>
          <input name="name" required maxLength={100} defaultValue={activity?.name} aria-invalid={!!fields.name} />
        </Field>
        <Field label="Time (optional)" error={fields.time}>
          <input name="time" type="time" defaultValue={activity?.time} />
        </Field>
        <Field label="Cost (optional)" error={fields.cost}>
          <input name="cost" type="number" min={0} step="0.01" defaultValue={activity?.cost} style={{ width: 110 }} />
        </Field>
        <Field label="Currency" error={fields.costCurrency}>
          <CurrencySelect currencies={currencies} name="costCurrency" defaultValue={activity?.costCurrency ?? it.budgetCurrency} />
        </Field>
      </div>
      <Field label="Description (optional)" error={fields.description}>
        <textarea name="description" rows={2} maxLength={2000} defaultValue={activity?.description} />
      </Field>
      <div className="row">
        <button className="btn btn-sm" disabled={busy}>
          {busy ? 'Saving…' : activity ? 'Save activity' : 'Add activity'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
