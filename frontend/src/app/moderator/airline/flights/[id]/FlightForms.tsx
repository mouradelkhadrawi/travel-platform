'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, ConfirmButton, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { cabinLabel } from '@/lib/flight-format';
import { CABIN_CLASSES, type CabinClass, type Flight } from '@/lib/flight-types';
import { money, PLATFORM_CURRENCY } from '@/lib/format';

/** FLT-05: change times (local) and - only while there are no bookings - the airports. */
export function EditFlightForm({ flight, airports }: { flight: Flight; airports: { iataCode: string; cityName: string }[] }) {
  const { busy, error, success, fieldErrors, run } = useSubmit();
  const [v, setV] = useState({
    originAirport: flight.originAirport,
    destinationAirport: flight.destinationAirport,
    departureLocal: flight.departureLocal?.slice(0, 16) ?? '',
    arrivalLocal: flight.arrivalLocal?.slice(0, 16) ?? '',
  });
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value });

  function submit(e: React.FormEvent) {
    e.preventDefault();
    // only send what changed: the backend rejects airport changes once a flight has bookings
    const body: Record<string, string> = {};
    if (v.originAirport !== flight.originAirport) body.originAirport = v.originAirport;
    if (v.destinationAirport !== flight.destinationAirport) body.destinationAirport = v.destinationAirport;
    if (v.departureLocal !== flight.departureLocal?.slice(0, 16)) body.departureLocal = v.departureLocal;
    if (v.arrivalLocal !== flight.arrivalLocal?.slice(0, 16)) body.arrivalLocal = v.arrivalLocal;
    if (Object.keys(body).length === 0) return;
    void run(() => apiFetch(`/api/flights/${flight._id}`, { method: 'PATCH', body }), 'Flight updated. Passengers with confirmed bookings were notified.');
  }

  return (
    <form className="card stack" onSubmit={submit} noValidate aria-label="Edit flight">
      <h2 style={{ margin: 0 }}>Schedule</h2>
      <div className="form-inline">
        {(['originAirport', 'destinationAirport'] as const).map((k) => (
          <div className="field" key={k}>
            <label htmlFor={`e-${k}`}>{k === 'originAirport' ? 'From' : 'To'}</label>
            <select id={`e-${k}`} value={v[k]} onChange={set(k)}>
              {airports.map((a) => (
                <option key={a.iataCode} value={a.iataCode}>
                  {a.iataCode} – {a.cityName}
                </option>
              ))}
            </select>
            <FieldError error={fieldErrors[k]} />
          </div>
        ))}
        <div className="field">
          <label htmlFor="e-dep">Departure (local)</label>
          <input id="e-dep" type="datetime-local" value={v.departureLocal} onChange={set('departureLocal')} />
          <FieldError error={fieldErrors.departureLocal} />
        </div>
        <div className="field">
          <label htmlFor="e-arr">Arrival (local)</label>
          <input id="e-arr" type="datetime-local" value={v.arrivalLocal} onChange={set('arrivalLocal')} />
          <FieldError error={fieldErrors.arrivalLocal} />
        </div>
        <button className="btn" disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        Airports can only be changed while the flight has no bookings.
      </p>
      <Alert>{error}</Alert>
      <Alert kind="success">{success}</Alert>
    </form>
  );
}

/** FLT-04/05: edit price / seats of each cabin (never below booked + held seats) and add a cabin. */
export function CabinsEditor({ flight, editable }: { flight: Flight; editable: boolean }) {
  const unused = CABIN_CLASSES.filter((c) => !flight.cabins.some((x) => x.cabinClass === c));
  return (
    <div className="stack">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cabin</th>
              <th>Price per seat</th>
              <th>Total seats</th>
              <th>Seats left</th>
              <th>Free baggage</th>
              {editable && <th />}
            </tr>
          </thead>
          <tbody>
            {flight.cabins.map((c) => (editable ? <CabinRow key={c._id} flightId={flight._id} cabin={c} /> : (
              <tr key={c._id}>
                <td>{cabinLabel(c.cabinClass)}</td>
                <td>{money(c.price)}</td>
                <td>{c.totalSeats}</td>
                <td>{c.availableSeats}</td>
                <td>
                  {c.freeBags} × {c.maxKgPerBag} kg
                </td>
              </tr>
            )))}
          </tbody>
        </table>
      </div>
      <p className="small muted" style={{ margin: 0 }}>
        A new price applies to new bookings only; existing bookings keep the price they paid.
      </p>
      {editable && unused.length > 0 && <AddCabin flightId={flight._id} options={unused} />}
    </div>
  );
}

function CabinRow({ flightId, cabin }: { flightId: string; cabin: Flight['cabins'][number] }) {
  const { busy, error, success, run } = useSubmit();
  const [price, setPrice] = useState(String(cabin.price));
  const [seats, setSeats] = useState(String(cabin.totalSeats));
  const changed = Number(price) !== cabin.price || Number(seats) !== cabin.totalSeats;
  return (
    <tr>
      <td>{cabinLabel(cabin.cabinClass)}</td>
      <td>
        <input aria-label={`${cabinLabel(cabin.cabinClass)} price`} type="number" min={0.01} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} style={{ width: 110 }} />
      </td>
      <td>
        <input aria-label={`${cabinLabel(cabin.cabinClass)} total seats`} type="number" min={1} value={seats} onChange={(e) => setSeats(e.target.value)} style={{ width: 90 }} />
      </td>
      <td>{cabin.availableSeats}</td>
      <td>
        {cabin.freeBags} × {cabin.maxKgPerBag} kg
      </td>
      <td>
        <button
          type="button"
          className="btn btn-sm"
          disabled={busy || !changed}
          onClick={() => {
            const body: Record<string, number> = {};
            if (Number(price) !== cabin.price) body.price = Number(price);
            if (Number(seats) !== cabin.totalSeats) body.totalSeats = Number(seats);
            void run(() => apiFetch(`/api/flights/${flightId}/cabins/${cabin._id}`, { method: 'PATCH', body }), 'Saved');
          }}
        >
          {busy ? 'Saving…' : 'Save'}
        </button>
        {error && <div className="field-error">{error}</div>}
        {success && <div className="small" style={{ color: 'var(--success)' }}>{success}</div>}
      </td>
    </tr>
  );
}

function AddCabin({ flightId, options }: { flightId: string; options: CabinClass[] }) {
  const { busy, error, success, fieldErrors, run } = useSubmit();
  const [v, setV] = useState({ cabinClass: options[0], totalSeats: '', price: '', freeBags: '1', maxKgPerBag: '23' });
  return (
    <form
      className="form-inline"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () =>
            apiFetch(`/api/flights/${flightId}/cabins`, {
              method: 'POST',
              body: { cabinClass: v.cabinClass, totalSeats: Number(v.totalSeats), price: Number(v.price), freeBags: Number(v.freeBags), maxKgPerBag: Number(v.maxKgPerBag) },
            }),
          'Cabin added.',
        );
      }}
    >
      <div className="field">
        <label htmlFor="n-cabin">Add cabin</label>
        <select id="n-cabin" value={v.cabinClass} onChange={(e) => setV({ ...v, cabinClass: e.target.value as CabinClass })}>
          {options.map((o) => (
            <option key={o} value={o}>
              {cabinLabel(o)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="n-seats">Seats</label>
        <input id="n-seats" type="number" min={1} value={v.totalSeats} onChange={(e) => setV({ ...v, totalSeats: e.target.value })} style={{ width: 90 }} />
        <FieldError error={fieldErrors.totalSeats} />
      </div>
      <div className="field">
        <label htmlFor="n-price">Price ({PLATFORM_CURRENCY})</label>
        <input id="n-price" type="number" min={0.01} step="0.01" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value })} style={{ width: 110 }} />
        <FieldError error={fieldErrors.price} />
      </div>
      <div className="field">
        <label htmlFor="n-bags">Free bags</label>
        <input id="n-bags" type="number" min={0} max={10} value={v.freeBags} onChange={(e) => setV({ ...v, freeBags: e.target.value })} style={{ width: 80 }} />
      </div>
      <div className="field">
        <label htmlFor="n-kg">Max kg per bag</label>
        <input id="n-kg" type="number" min={1} max={50} value={v.maxKgPerBag} onChange={(e) => setV({ ...v, maxKgPerBag: e.target.value })} style={{ width: 80 }} />
      </div>
      <button className="btn btn-ghost" disabled={busy}>
        {busy ? 'Adding…' : 'Add cabin'}
      </button>
      {error && <p className="field-error">{error}</p>}
      {success && <p className="small" style={{ color: 'var(--success)', margin: 0 }}>{success}</p>}
    </form>
  );
}

/** FLT-06: cancel the whole flight after an explicit confirmation (GEN-03). */
export function CancelFlight({ id }: { id: string }) {
  const { error, success, run } = useSubmit();
  return (
    <div className="stack">
      <Alert>{error}</Alert>
      <Alert kind="success">{success}</Alert>
      <div>
        <ConfirmButton
          message="Cancel this flight and refund every passenger 100%?"
          className="btn btn-danger"
          onConfirm={() => run(() => apiFetch(`/api/flights/${id}/cancel`, { method: 'POST' }), 'Flight cancelled. Passengers were refunded and notified.')}
        >
          Cancel flight
        </ConfirmButton>
      </div>
    </div>
  );
}
