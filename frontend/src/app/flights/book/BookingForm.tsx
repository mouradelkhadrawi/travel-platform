'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert, FieldError, Spinner } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { cabinLabel, localDay, localTime, pathErrors } from '@/lib/flight-format';
import type { Flight, FlightBooking, FlightBookingSummary, PassengerType } from '@/lib/flight-types';
import { money } from '@/lib/format';

interface Leg {
  flight: Flight;
  cabinClass: string;
}
interface Row {
  type: PassengerType;
  fullName: string;
  dateOfBirth: string;
  documentNumber: string;
  extraBags: number;
  /** FLT-19: optional total weight of the extra bags (kg); empty = the maximum allowed */
  extraBaggageKg: string;
}

const TYPE_LABEL: Record<PassengerType, string> = { ADULT: 'Adult (12+)', CHILD: 'Child (2–11)', INFANT: 'Infant (under 2, on lap)' };

/**
 * FLT-19 passengers, FLT-21 extra baggage + summary, FLT-22 hold seats then pay.
 * Step 1 "Review price" asks the backend for the summary (nothing is reserved yet).
 * Step 2 "Continue to payment" reserves the seats for 10 minutes and opens the shared checkout.
 */
export function BookingForm({ legs, party, here }: { legs: Leg[]; party: { adults: number; children: number; infants: number }; here: string }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(() => [
    ...Array.from({ length: party.adults }, () => blank('ADULT')),
    ...Array.from({ length: party.children }, () => blank('CHILD')),
    ...Array.from({ length: party.infants }, () => blank('INFANT')),
  ]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [summary, setSummary] = useState<FlightBookingSummary | null>(null);
  const [busy, setBusy] = useState<'' | 'summary' | 'hold'>('');

  // FLT-08: the lowest "max extra bags" over the chosen flights (same passengers fly every leg)
  const maxExtra = useMemo(() => {
    const limits = legs.map((l) => l.flight.airline?.extraBaggage?.maxExtraBagsPerPassenger ?? 0);
    return Math.min(...limits);
  }, [legs]);

  // FLT-08: an extra bag may weigh as much as one free bag of the chosen cabin (strictest over the legs)
  const maxKgPerBag = useMemo(() => {
    const limits = legs.map((l) => l.flight.cabins.find((c) => c.cabinClass === l.cabinClass)?.maxKgPerBag ?? 0);
    return Math.min(...limits);
  }, [legs]);

  const body = () => ({
    outboundFlightId: legs[0].flight._id,
    outboundCabinClass: legs[0].cabinClass,
    ...(legs[1] ? { returnFlightId: legs[1].flight._id, returnCabinClass: legs[1].cabinClass } : {}),
    passengers: rows.map(({ extraBaggageKg, ...r }) => ({
      ...r,
      fullName: r.fullName.trim(),
      documentNumber: r.documentNumber.trim(),
      ...(r.extraBags > 0 && extraBaggageKg !== '' ? { extraBaggageKg: Number(extraBaggageKg) } : {}),
    })),
  });

  function update(i: number, patch: Partial<Row>) {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
    setSummary(null); // any change -> price must be checked again
    const key = Object.keys(patch)[0];
    setErrors((e) => {
      const next = { ...e };
      delete next[`passengers.${i}.${key}`];
      return next;
    });
  }

  function localCheck() {
    const e: Record<string, string> = {};
    rows.forEach((r, i) => {
      if (!r.fullName.trim()) e[`passengers.${i}.fullName`] = 'Enter the name as on the passport / ID';
      if (!r.dateOfBirth) e[`passengers.${i}.dateOfBirth`] = 'Enter the date of birth';
      if (!r.documentNumber.trim()) e[`passengers.${i}.documentNumber`] = 'Enter the passport / ID number';
      if (r.extraBags > 0 && r.extraBaggageKg !== '') {
        const kg = Number(r.extraBaggageKg);
        if (!(kg > 0) || kg > r.extraBags * maxKgPerBag) e[`passengers.${i}.extraBaggageKg`] = `Between 1 and ${r.extraBags * maxKgPerBag} kg for ${r.extraBags} bag${r.extraBags === 1 ? '' : 's'}`;
      }
    });
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function handle(e: unknown) {
    if (e instanceof ApiError) {
      const pe = pathErrors(e);
      setErrors(pe);
      const unmapped = Object.keys(pe).filter((k) => !/^passengers\.\d+\./.test(k));
      setFormError(Object.keys(pe).length === 0 || unmapped.length ? (unmapped.map((k) => pe[k]).join('. ') || e.text) : 'Please fix the highlighted fields.');
    } else setFormError('Something went wrong. Please try again.');
  }

  async function review(ev: React.FormEvent) {
    ev.preventDefault();
    setFormError('');
    if (!localCheck()) return setFormError('Please fix the highlighted fields.');
    setBusy('summary');
    try {
      setSummary(await apiFetch<FlightBookingSummary>('/api/flight-bookings', { method: 'POST', body: body() }));
    } catch (e) {
      handle(e);
    } finally {
      setBusy('');
    }
  }

  async function hold() {
    setBusy('hold');
    setFormError('');
    try {
      const b = await apiFetch<FlightBooking>('/api/flight-bookings/hold', { method: 'POST', body: body() });
      router.push(`/checkout/flight/${b._id}`);
    } catch (e) {
      handle(e);
      setSummary(null);
      setBusy('');
    }
  }

  if (loading) return <Spinner />;
  if (!user)
    return (
      <Alert kind="info">
        Please <Link href={`/login?next=${encodeURIComponent(here)}`}>log in</Link> or <Link href="/register">create an account</Link> to book this flight.
      </Alert>
    );
  if (user.role !== 'USER') return <Alert>Only traveller accounts can book flights. You are logged in as a {user.role.toLowerCase().replace('_', ' ')}.</Alert>;

  return (
    <div className="stack">
      <section className="card stack">
        <h2 style={{ margin: 0 }}>Your flights</h2>
        {legs.map((l, i) => (
          <div key={l.flight._id} className="row between">
            <div>
              <strong>
                {legs.length > 1 ? (i === 0 ? 'Outbound: ' : 'Return: ') : ''}
                {l.flight.originAirport} → {l.flight.destinationAirport}
              </strong>{' '}
              <span className="muted small">
                {l.flight.airline?.name} {l.flight.flightNumber} · {cabinLabel(l.cabinClass)}
              </span>
            </div>
            <div className="small">
              {localDay(l.flight.departureLocal)}, {localTime(l.flight.departureLocal)} → {localTime(l.flight.arrivalLocal)} (local times)
            </div>
          </div>
        ))}
      </section>

      <form onSubmit={review} className="stack" noValidate>
        {rows.map((r, i) => (
          <fieldset key={i} className="card stack" style={{ border: '1px solid var(--border)' }}>
            <legend style={{ fontWeight: 600, padding: '0 0.25rem' }}>
              Passenger {i + 1} · {TYPE_LABEL[r.type]}
            </legend>
            <div className="form-inline">
              <div className="field" style={{ flex: 2, minWidth: 220 }}>
                <label htmlFor={`name-${i}`}>Full name (as on passport / ID)</label>
                <input id={`name-${i}`} value={r.fullName} maxLength={100} autoComplete={i === 0 ? 'name' : 'off'} onChange={(e) => update(i, { fullName: e.target.value })} />
                <FieldError error={errors[`passengers.${i}.fullName`]} />
              </div>
              <div className="field">
                <label htmlFor={`dob-${i}`}>Date of birth</label>
                <input id={`dob-${i}`} type="date" value={r.dateOfBirth} onChange={(e) => update(i, { dateOfBirth: e.target.value })} />
                <FieldError error={errors[`passengers.${i}.dateOfBirth`] ?? errors[`passengers.${i}.type`]} />
              </div>
              <div className="field">
                <label htmlFor={`doc-${i}`}>Passport / ID number</label>
                <input id={`doc-${i}`} value={r.documentNumber} maxLength={30} onChange={(e) => update(i, { documentNumber: e.target.value })} />
                <FieldError error={errors[`passengers.${i}.documentNumber`]} />
              </div>
              <div className="field">
                <label htmlFor={`bags-${i}`}>Extra bags</label>
                <select id={`bags-${i}`} value={r.extraBags} disabled={maxExtra === 0} onChange={(e) => update(i, { extraBags: Number(e.target.value), ...(Number(e.target.value) === 0 ? { extraBaggageKg: '' } : {}) })} style={{ width: 'auto' }}>
                  {Array.from({ length: maxExtra + 1 }, (_, n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <FieldError error={errors[`passengers.${i}.extraBags`]} />
              </div>
              <div className="field">
                <label htmlFor={`kg-${i}`}>Extra bag weight (kg, total)</label>
                <input
                  id={`kg-${i}`}
                  type="number"
                  min={1}
                  max={r.extraBags * maxKgPerBag || undefined}
                  value={r.extraBaggageKg}
                  disabled={r.extraBags === 0}
                  placeholder={r.extraBags ? `up to ${r.extraBags * maxKgPerBag}` : '—'}
                  onChange={(e) => update(i, { extraBaggageKg: e.target.value })}
                  style={{ width: 120 }}
                />
                <FieldError error={errors[`passengers.${i}.extraBaggageKg`]} />
              </div>
            </div>
          </fieldset>
        ))}
        {maxExtra === 0 && <p className="small muted">Extra bags cannot be added on {legs.length > 1 ? 'one of these flights' : 'this flight'}.</p>}
        <Alert>{formError}</Alert>
        {!summary && (
          <div>
            <button className="btn" disabled={!!busy}>
              {busy === 'summary' ? 'Checking…' : 'Review price'}
            </button>
          </div>
        )}
      </form>

      {summary && (
        <section className="card stack" aria-labelledby="summary-title">
          <h2 id="summary-title" style={{ margin: 0 }}>
            Price summary
          </h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Flight</th>
                  <th>Seats</th>
                  <th>Fare</th>
                  <th>Extra baggage</th>
                </tr>
              </thead>
              <tbody>
                {summary.segments.map((s) => (
                  <tr key={s.flightId}>
                    <td>
                      {s.flightNumber} {s.originAirport} → {s.destinationAirport} ({cabinLabel(s.cabinClass)})
                    </td>
                    <td>
                      {s.seats} × {money(s.farePerSeat, summary.currency)}
                    </td>
                    <td>{money(s.fareTotal, summary.currency)}</td>
                    <td>{money(s.baggageFee, summary.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.some((r) => r.type === 'INFANT') && <p className="small muted" style={{ margin: 0 }}>Infants travel on an adult&apos;s lap and do not take a seat.</p>}
          <div className="row between">
            <div>
              <div className="card-meta">Total</div>
              <strong style={{ fontSize: '1.3rem' }}>{money(summary.totalPrice, summary.currency)}</strong>
            </div>
            <div className="row">
              <button type="button" className="btn btn-ghost" onClick={() => setSummary(null)} disabled={busy === 'hold'}>
                Edit passengers
              </button>
              <button type="button" className="btn" onClick={hold} disabled={busy === 'hold'}>
                {busy === 'hold' ? 'Reserving seats…' : 'Continue to payment'}
              </button>
            </div>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Your seats are held for 10 minutes while you pay.
          </p>
        </section>
      )}
    </div>
  );
}

function blank(type: PassengerType): Row {
  return { type, fullName: '', dateOfBirth: '', documentNumber: '', extraBags: 0, extraBaggageKg: '' };
}
