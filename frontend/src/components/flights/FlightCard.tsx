import Link from 'next/link';
import { money } from '@/lib/format';
import { cabinLabel, dayShift, duration, localDay, localTime } from '@/lib/flight-format';
import type { Flight } from '@/lib/flight-types';

/**
 * One flight: airline, local departure/arrival times, duration and one "Select" button per cabin.
 * `selectHref(cabinClass)` decides where Select goes (next leg, or the booking form);
 * `selected` highlights the cabin already chosen for a round trip.
 */
export function FlightCard({
  f,
  selectHref,
  detailsHref,
  selected,
  currency,
}: {
  f: Flight;
  selectHref: (cabinClass: string) => string;
  detailsHref: string;
  selected?: string;
  currency?: string;
}) {
  return (
    <article className="card stack" style={selected ? { borderColor: 'var(--primary)', borderWidth: 2 } : undefined}>
      <div className="row between">
        <div>
          <strong>{f.airline?.name ?? 'Airline'}</strong> <span className="muted small">· {f.flightNumber}</span>
        </div>
        <Link href={detailsHref} className="small">
          Details & policies
        </Link>
      </div>
      <div className="row" style={{ gap: '1.5rem' }}>
        <div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>{localTime(f.departureLocal)}</div>
          <div className="small muted">
            {f.originAirport} · {f.origin?.cityName}
          </div>
        </div>
        <div className="small muted" style={{ textAlign: 'center' }}>
          {duration(f.durationMinutes)}
          <div aria-hidden>──────✈</div>
          {localDay(f.departureLocal)}
        </div>
        <div>
          <div style={{ fontSize: '1.35rem', fontWeight: 700 }}>
            {localTime(f.arrivalLocal)}
            {dayShift(f) && <sup className="small muted"> {dayShift(f)}</sup>}
          </div>
          <div className="small muted">
            {f.destinationAirport} · {f.destination?.cityName}
          </div>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Cabin</th>
              <th>Per seat</th>
              <th>Your party</th>
              <th>Seats left</th>
              <th>Free baggage</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {f.cabins.map((c) => (
              <tr key={c._id}>
                <td>{cabinLabel(c.cabinClass)}</td>
                <td>{money(c.price, currency)}</td>
                <td>{c.partyTotal !== undefined ? money(c.partyTotal, currency) : '—'}</td>
                <td>{c.seatsRemaining ?? c.availableSeats}</td>
                <td>
                  {c.freeBags} × {c.maxKgPerBag} kg
                </td>
                <td style={{ textAlign: 'right' }}>
                  {selected === c.cabinClass ? (
                    <span className="badge badge-green">Selected</span>
                  ) : (
                    <Link className="btn btn-sm" href={selectHref(c.cabinClass)}>
                      Select
                    </Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
