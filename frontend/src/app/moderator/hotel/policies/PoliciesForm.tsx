'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { TiersText } from '@/components/payment/PolicySummary';
import { Alert, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import type { Hotel } from '@/lib/hotel-types';

type TierRow = { minDaysBefore: string; refundPercent: string };
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * HTL-09 check-in / check-out times + HTL-10 cancellation tiers (refund % by days before check-in).
 * Saving creates a new policy version; existing reservations keep the policy they accepted (snapshot).
 */
export function PoliciesForm({ hotel }: { hotel: Hotel }) {
  const s = useSubmit();
  const [checkInTime, setCheckIn] = useState(hotel.checkInTime);
  const [checkOutTime, setCheckOut] = useState(hotel.checkOutTime);
  const [tiers, setTiers] = useState<TierRow[]>(
    (hotel.cancellationTiers ?? []).map((t) => ({ minDaysBefore: String(t.minDaysBefore), refundPercent: String(t.refundPercent) })),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const parsed = tiers.map((t) => ({ minDaysBefore: Number(t.minDaysBefore), refundPercent: Number(t.refundPercent) }));

  function validate() {
    const e: Record<string, string> = {};
    if (!TIME_RE.test(checkInTime)) e.checkInTime = 'Use the 24h format HH:mm, e.g. 14:00.';
    if (!TIME_RE.test(checkOutTime)) e.checkOutTime = 'Use the 24h format HH:mm, e.g. 12:00.';
    const seen = new Set<number>();
    parsed.forEach((t, i) => {
      if (!Number.isInteger(t.minDaysBefore) || t.minDaysBefore < 0 || tiers[i].minDaysBefore === '') e[`tier${i}`] = 'Days must be a whole number, 0 or more.';
      else if (!Number.isFinite(t.refundPercent) || t.refundPercent < 0 || t.refundPercent > 100 || tiers[i].refundPercent === '')
        e[`tier${i}`] = 'Refund must be between 0 and 100 %.';
      else if (seen.has(t.minDaysBefore)) e[`tier${i}`] = 'Each number of days can be used only once.';
      seen.add(t.minDaysBefore);
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  return (
    <form
      className="card form"
      style={{ maxWidth: 640 }}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!validate()) return;
        void s.run(() => apiFetch(`/api/hotels/${hotel._id}/policies`, { method: 'PUT', body: { checkInTime, checkOutTime, tiers: parsed } }), 'Policies saved. New bookings use them; existing bookings keep the policy they accepted.');
      }}
    >
      <h2 style={{ margin: 0 }}>Check-in and check-out</h2>
      <div className="form-inline">
        <div className="field">
          <label htmlFor="checkInTime">Check-in from</label>
          <input id="checkInTime" type="time" value={checkInTime} onChange={(e) => setCheckIn(e.target.value)} aria-invalid={!!errors.checkInTime} />
          <FieldError error={errors.checkInTime ?? s.fieldErrors.checkInTime} />
        </div>
        <div className="field">
          <label htmlFor="checkOutTime">Check-out until</label>
          <input id="checkOutTime" type="time" value={checkOutTime} onChange={(e) => setCheckOut(e.target.value)} aria-invalid={!!errors.checkOutTime} />
          <FieldError error={errors.checkOutTime ?? s.fieldErrors.checkOutTime} />
        </div>
      </div>

      <h2 style={{ margin: 0 }}>Cancellation refunds</h2>
      <p className="small muted" style={{ margin: 0 }}>
        Each rule: if the guest cancels at least this many days before check-in, they get this % back. Use 0 days for &quot;any time before check-in&quot;.
        With no rules, cancellations get no refund.
      </p>
      {tiers.map((t, i) => (
        <div key={i} className="stack" style={{ gap: 0 }}>
          <div className="form-inline">
            <div className="field">
              <label htmlFor={`days-${i}`}>Days before check-in</label>
              <input
                id={`days-${i}`}
                type="number"
                min={0}
                value={t.minDaysBefore}
                onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, minDaysBefore: e.target.value } : x)))}
                style={{ width: 110 }}
              />
            </div>
            <div className="field">
              <label htmlFor={`pct-${i}`}>Refund %</label>
              <input
                id={`pct-${i}`}
                type="number"
                min={0}
                max={100}
                value={t.refundPercent}
                onChange={(e) => setTiers(tiers.map((x, j) => (j === i ? { ...x, refundPercent: e.target.value } : x)))}
                style={{ width: 100 }}
              />
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTiers(tiers.filter((_, j) => j !== i))}>
              Remove
            </button>
          </div>
          <FieldError error={errors[`tier${i}`]} />
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setTiers([...tiers, { minDaysBefore: '', refundPercent: '' }])} disabled={tiers.length >= 20}>
          + Add a refund rule
        </button>
      </div>
      {parsed.every((t) => Number.isFinite(t.minDaysBefore) && Number.isFinite(t.refundPercent)) && (
        <p className="small" style={{ margin: 0 }}>
          Guests will read: <TiersText tiers={parsed} before="check-in" />
        </p>
      )}
      <Alert>{s.error}</Alert>
      <Alert kind="success">{s.success}</Alert>
      <div>
        <button className="btn" disabled={s.busy}>
          {s.busy ? 'Saving…' : 'Save policies'}
        </button>
      </div>
    </form>
  );
}
