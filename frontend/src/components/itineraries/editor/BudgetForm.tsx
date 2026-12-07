'use client';

import { Alert } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { label } from '@/lib/format';
import { BUDGET_CATEGORIES, type BudgetEntry } from '@/lib/types';
import { useEditor } from './context';
import { CurrencySelect, Field, num, str } from './fields';
import { useAction } from './useAction';

/** ITN-13 add or edit a day budget entry (category, amount >= 0, currency). */
export function BudgetForm({ dayId, entry, onDone }: { dayId: string; entry?: BudgetEntry; onDone: () => void }) {
  const { it, currencies, reload } = useEditor();
  const { busy, error, fields, run, setFields } = useAction();

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const amount = num(f.get('amount'));
    if (amount === undefined || amount < 0) return setFields({ amount: 'Enter an amount of 0 or more' });
    const body = { category: f.get('category'), amount, currency: f.get('currency'), description: str(f.get('description')) };
    const ok = await run(() =>
      entry
        ? apiFetch(`/api/budgets/${entry._id}`, { method: 'PATCH', body })
        : apiFetch(`/api/itineraries/${it._id}/days/${dayId}/budgets`, { method: 'POST', body }),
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
        <Field label="Category" error={fields.category}>
          <select name="category" defaultValue={entry?.category ?? 'FOOD'}>
            {BUDGET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {label(c)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Amount" error={fields.amount}>
          <input name="amount" type="number" min={0} step="0.01" required defaultValue={entry?.amount} aria-invalid={!!fields.amount} style={{ width: 120 }} />
        </Field>
        <Field label="Currency" error={fields.currency}>
          <CurrencySelect currencies={currencies} name="currency" defaultValue={entry?.currency ?? it.budgetCurrency} />
        </Field>
        <Field label="Note (optional)" error={fields.description}>
          <input name="description" maxLength={300} defaultValue={entry?.description} />
        </Field>
      </div>
      <div className="row">
        <button className="btn btn-sm" disabled={busy}>
          {busy ? 'Saving…' : entry ? 'Save' : 'Add budget'}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          Cancel
        </button>
      </div>
    </form>
  );
}
