'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { TiersText } from '@/components/payment/PolicySummary';
import { Alert, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Airline } from '@/lib/flight-types';
import { PLATFORM_CURRENCY } from '@/lib/format';

/**
 * FLT-08 extra baggage price + max bags; FLT-09 cancellation tiers (days before departure -> refund %).
 * Changes apply to NEW bookings only - existing bookings keep the policy they accepted (snapshot).
 */
export function PoliciesForm({ airline }: { airline: Airline }) {
  const bag = useSubmit();
  const tiersSubmit = useSubmit();
  const [price, setPrice] = useState(String(airline.extraBaggage?.pricePerBag ?? ''));
  const [maxBags, setMaxBags] = useState(String(airline.extraBaggage?.maxExtraBagsPerPassenger ?? '2'));
  const [tiers, setTiers] = useState(
    (airline.cancellationTiers?.length ? airline.cancellationTiers : [{ minDaysBefore: 7, refundPercent: 100 }]).map((t) => ({
      minDaysBefore: String(t.minDaysBefore),
      refundPercent: String(t.refundPercent),
    })),
  );
  const [tierError, setTierError] = useState('');

  const parsed = tiers.map((t) => ({ minDaysBefore: Number(t.minDaysBefore), refundPercent: Number(t.refundPercent) }));

  function saveTiers(e: React.FormEvent) {
    e.preventDefault();
    setTierError('');
    if (parsed.some((t) => !Number.isInteger(t.minDaysBefore) || t.minDaysBefore < 0 || t.refundPercent < 0 || t.refundPercent > 100 || tiersEmpty(tiers)))
      return setTierError('Days must be whole numbers (0 or more) and refunds between 0 and 100%.');
    if (new Set(parsed.map((t) => t.minDaysBefore)).size !== parsed.length) return setTierError('Each "days before" value can only be used once.');
    void tiersSubmit.run(() => apiFetch(`/api/airlines/${airline._id}/cancellation-policy`, { method: 'PUT', body: { tiers: parsed } }), 'Cancellation policy saved. It applies to new bookings.');
  }

  return (
    <div className="stack">
      <form
        className="card form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void bag.run(
            () => apiFetch(`/api/airlines/${airline._id}/baggage-policy`, { method: 'PUT', body: { pricePerBag: Number(price), maxExtraBagsPerPassenger: Number(maxBags) } }),
            'Baggage policy saved. It applies to new bookings.',
          );
        }}
      >
        <h2 style={{ margin: 0 }}>Extra baggage</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Free baggage is set per cabin on each flight. Here you set the price of EXTRA bags.
        </p>
        <div className="form-inline">
          <div className="field">
            <label htmlFor="pricePerBag">Price per extra bag ({PLATFORM_CURRENCY})</label>
            <input id="pricePerBag" type="number" min={0.01} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} />
            <FieldError error={bag.fieldErrors.pricePerBag} />
          </div>
          <div className="field">
            <label htmlFor="maxExtra">Max extra bags per passenger</label>
            <input id="maxExtra" type="number" min={0} max={10} value={maxBags} onChange={(e) => setMaxBags(e.target.value)} />
            <FieldError error={bag.fieldErrors.maxExtraBagsPerPassenger} />
          </div>
        </div>
        <Alert>{bag.error}</Alert>
        <Alert kind="success">{bag.success}</Alert>
        <div>
          <button className="btn" disabled={bag.busy}>
            {bag.busy ? 'Saving…' : 'Save baggage policy'}
          </button>
        </div>
      </form>

      <form className="card stack" noValidate onSubmit={saveTiers}>
        <h2 style={{ margin: 0 }}>Cancellation policy</h2>
        <p className="small muted" style={{ margin: 0 }}>
          Refund depends on how many days before departure the passenger cancels. Add a 0-day tier to refund something right up to departure.
        </p>
        {tiers.map((t, i) => (
          <div key={i} className="form-inline">
            <div className="field">
              <label htmlFor={`days-${i}`}>At least … days before</label>
              <input id={`days-${i}`} type="number" min={0} value={t.minDaysBefore} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, minDaysBefore: e.target.value } : x)))} style={{ width: 110 }} />
            </div>
            <div className="field">
              <label htmlFor={`pct-${i}`}>Refund %</label>
              <input id={`pct-${i}`} type="number" min={0} max={100} value={t.refundPercent} onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, refundPercent: e.target.value } : x)))} style={{ width: 100 }} />
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
        ))}
        <div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTiers([...tiers, { minDaysBefore: '', refundPercent: '' }])} disabled={tiers.length >= 10}>
            + Add tier
          </button>
        </div>
        {!tiersEmpty(tiers) && (
          <p className="small" style={{ margin: 0 }}>
            Passengers will see: <TiersText tiers={parsed} before="departure" />
          </p>
        )}
        <FieldError error={tierError} />
        <Alert>{tiersSubmit.error}</Alert>
        <Alert kind="success">{tiersSubmit.success}</Alert>
        <div>
          <button className="btn" disabled={tiersSubmit.busy}>
            {tiersSubmit.busy ? 'Saving…' : 'Save cancellation policy'}
          </button>
        </div>
      </form>
    </div>
  );
}

function tiersEmpty(tiers: { minDaysBefore: string; refundPercent: string }[]) {
  return tiers.some((t) => t.minDaysBefore === '' || t.refundPercent === '');
}
