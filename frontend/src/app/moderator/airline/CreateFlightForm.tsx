'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { cabinLabel } from '@/lib/flight-format';
import { CABIN_CLASSES, type CabinClass, type Flight } from '@/lib/flight-types';
import { PLATFORM_CURRENCY } from '@/lib/format';

interface CabinRow {
  cabinClass: CabinClass;
  totalSeats: string;
  price: string;
  freeBags: string;
  maxKgPerBag: string;
}

const newCabin = (cabinClass: CabinClass): CabinRow => ({ cabinClass, totalSeats: '', price: '', freeBags: '1', maxKgPerBag: '23' });

/**
 * FLT-03/04: create a flight. Times are typed as LOCAL time at each airport (the backend turns
 * them into UTC with the airport's time zone), so "10:00 in Cairo" is exactly what passengers see.
 */
export function CreateFlightForm({ airports, code }: { airports: { iataCode: string; cityName: string }[]; code: string }) {
  const { busy, error, fieldErrors: fe, run } = useSubmit();
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState<Flight | null>(null);
  const [f, setF] = useState({ flightNumber: code, originAirport: '', destinationAirport: '', departureLocal: '', arrivalLocal: '' });
  const [cabins, setCabins] = useState<CabinRow[]>([newCabin('ECONOMY')]);
  const [local, setLocal] = useState<Record<string, string>>({});

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const setCabin = (i: number, patch: Partial<CabinRow>) => setCabins((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  const unused = CABIN_CLASSES.filter((c) => !cabins.some((x) => x.cabinClass === c));

  function check() {
    const e: Record<string, string> = {};
    if (!/^[A-Z0-9]{2,3}\d{1,4}$/i.test(f.flightNumber)) e.flightNumber = 'Use the airline code followed by 1-4 digits, e.g. ' + code + '101';
    if (!f.originAirport) e.originAirport = 'Choose the departure airport';
    if (!f.destinationAirport) e.destinationAirport = 'Choose the arrival airport';
    else if (f.originAirport === f.destinationAirport) e.destinationAirport = 'Arrival must be a different airport';
    if (!f.departureLocal) e.departureLocal = 'Enter the departure time';
    if (!f.arrivalLocal) e.arrivalLocal = 'Enter the arrival time';
    cabins.forEach((c, i) => {
      if (!(Number(c.totalSeats) >= 1 && Number.isInteger(Number(c.totalSeats)))) e[`cabins.${i}.totalSeats`] = 'Whole number, at least 1';
      if (!(Number(c.price) > 0)) e[`cabins.${i}.price`] = 'Price must be more than 0';
    });
    setLocal(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setCreated(null);
    if (!check()) return;
    const out = await run(() =>
      apiFetch<Flight>('/api/flights', {
        method: 'POST',
        body: {
          ...f,
          flightNumber: f.flightNumber.toUpperCase(),
          cabins: cabins.map((c) => ({ cabinClass: c.cabinClass, totalSeats: Number(c.totalSeats), price: Number(c.price), freeBags: Number(c.freeBags), maxKgPerBag: Number(c.maxKgPerBag) })),
        },
      }),
    );
    if (out) {
      setCreated(out);
      setF({ flightNumber: code, originAirport: '', destinationAirport: '', departureLocal: '', arrivalLocal: '' });
      setCabins([newCabin('ECONOMY')]);
    }
  }

  const err = (k: string) => local[k] ?? fe[k];

  if (!open)
    return (
      <div className="stack">
        {created && (
          <Alert kind="success">
            Flight {created.flightNumber} created. <Link href={`/moderator/airline/flights/${created._id}`}>Manage it</Link>
          </Alert>
        )}
        <div>
          <button type="button" className="btn" onClick={() => setOpen(true)}>
            + New flight
          </button>
        </div>
      </div>
    );

  return (
    <form onSubmit={submit} className="card stack" noValidate aria-label="New flight">
      <div className="row between">
        <h2 style={{ margin: 0 }}>New flight</h2>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(false)}>
          Close
        </button>
      </div>
      {created && (
        <Alert kind="success">
          Flight {created.flightNumber} created. <Link href={`/moderator/airline/flights/${created._id}`}>Manage it</Link>
        </Alert>
      )}
      <div className="form-inline">
        <div className="field">
          <label htmlFor="flightNumber">Flight number</label>
          <input id="flightNumber" value={f.flightNumber} onChange={set('flightNumber')} maxLength={7} style={{ width: 120 }} />
          <FieldError error={err('flightNumber')} />
        </div>
        <div className="field">
          <label htmlFor="originAirport">From</label>
          <select id="originAirport" value={f.originAirport} onChange={set('originAirport')}>
            <option value="">Choose…</option>
            {airports.map((a) => (
              <option key={a.iataCode} value={a.iataCode}>
                {a.iataCode} – {a.cityName}
              </option>
            ))}
          </select>
          <FieldError error={err('originAirport')} />
        </div>
        <div className="field">
          <label htmlFor="destinationAirport">To</label>
          <select id="destinationAirport" value={f.destinationAirport} onChange={set('destinationAirport')}>
            <option value="">Choose…</option>
            {airports.map((a) => (
              <option key={a.iataCode} value={a.iataCode}>
                {a.iataCode} – {a.cityName}
              </option>
            ))}
          </select>
          <FieldError error={err('destinationAirport')} />
        </div>
        <div className="field">
          <label htmlFor="departureLocal">Departure (local time at departure airport)</label>
          <input id="departureLocal" type="datetime-local" value={f.departureLocal} onChange={set('departureLocal')} />
          <FieldError error={err('departureLocal')} />
        </div>
        <div className="field">
          <label htmlFor="arrivalLocal">Arrival (local time at arrival airport)</label>
          <input id="arrivalLocal" type="datetime-local" value={f.arrivalLocal} onChange={set('arrivalLocal')} />
          <FieldError error={err('arrivalLocal')} />
        </div>
      </div>

      <h3 style={{ margin: 0 }}>Cabins</h3>
      {cabins.map((c, i) => (
        <div key={i} className="form-inline">
          <div className="field">
            <label htmlFor={`cabin-${i}`}>Cabin</label>
            <select id={`cabin-${i}`} value={c.cabinClass} onChange={(e) => setCabin(i, { cabinClass: e.target.value as CabinClass })}>
              {[c.cabinClass, ...unused].map((x) => (
                <option key={x} value={x}>
                  {cabinLabel(x)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor={`seats-${i}`}>Seats</label>
            <input id={`seats-${i}`} type="number" min={1} value={c.totalSeats} onChange={(e) => setCabin(i, { totalSeats: e.target.value })} style={{ width: 90 }} />
            <FieldError error={err(`cabins.${i}.totalSeats`)} />
          </div>
          <div className="field">
            <label htmlFor={`price-${i}`}>Price per seat ({PLATFORM_CURRENCY})</label>
            <input id={`price-${i}`} type="number" min={0.01} step="0.01" value={c.price} onChange={(e) => setCabin(i, { price: e.target.value })} style={{ width: 120 }} />
            <FieldError error={err(`cabins.${i}.price`)} />
          </div>
          <div className="field">
            <label htmlFor={`bags-${i}`}>Free bags</label>
            <input id={`bags-${i}`} type="number" min={0} max={10} value={c.freeBags} onChange={(e) => setCabin(i, { freeBags: e.target.value })} style={{ width: 80 }} />
          </div>
          <div className="field">
            <label htmlFor={`kg-${i}`}>Max kg per bag</label>
            <input id={`kg-${i}`} type="number" min={1} max={50} value={c.maxKgPerBag} onChange={(e) => setCabin(i, { maxKgPerBag: e.target.value })} style={{ width: 80 }} />
          </div>
          {cabins.length > 1 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCabins((cs) => cs.filter((_, j) => j !== i))}>
              Remove
            </button>
          )}
        </div>
      ))}
      {unused.length > 0 && (
        <div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCabins((cs) => [...cs, newCabin(unused[0])])}>
            + Add cabin
          </button>
        </div>
      )}
      <Alert>{error}</Alert>
      <div>
        <button className="btn" disabled={busy}>
          {busy ? 'Creating…' : 'Create flight'}
        </button>
      </div>
    </form>
  );
}
