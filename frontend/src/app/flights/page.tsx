import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { FlightCard } from '@/components/flights/FlightCard';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { CABIN_CLASSES, type Flight, type FlightSearchResult, type PageOf } from '@/lib/flight-types';
import { cabinLabel } from '@/lib/flight-format';
import { date, PLATFORM_CURRENCY } from '@/lib/format';
import { getAirports } from '@/lib/reference';
import { BACKEND_URL } from '@/lib/server';

/**
 * FLT-11/12/15 flight search - dynamic SSR (results depend on the query and on live seat counts).
 * The form is a plain GET form, so every search is a shareable URL and works without JavaScript.
 * Round trip: pick the outbound flight first (?out=&outCabin=), then the return flight.
 */
export const metadata: Metadata = { title: 'Search flights' };

type SP = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ['from', 'to', 'tripType', 'departDate', 'returnDate', 'adults', 'children', 'infants', 'cabinClass', 'minPrice', 'maxPrice', 'sortBy'] as const;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function FlightsPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <div className="page-head">
        <h1 style={{ margin: 0 }}>Search flights</h1>
      </div>
      <Suspense fallback={<div className="skeleton" />}>
        <Search searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Search({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const v: Record<string, string | undefined> = {};
  for (const k of KEYS) v[k] = pick(sp[k]);
  const roundTrip = (v.tripType ?? 'ROUND_TRIP') === 'ROUND_TRIP';
  const page = Math.max(1, Number(pick(sp.page)) || 1);
  const out = pick(sp.out);
  const outCabin = pick(sp.outCabin);
  const airports = await getAirports().catch(() => []);

  const ready = v.from && v.to && v.departDate;
  const res = ready ? await searchFlights(v, roundTrip, page) : null;

  // query kept on every link (passenger counts etc.)
  const base: Record<string, string | undefined> = { ...v, tripType: roundTrip ? 'ROUND_TRIP' : 'ONE_WAY' };
  if (!roundTrip) delete base.returnDate;
  const party = { adults: v.adults ?? '1', children: v.children ?? '0', infants: v.infants ?? '0' };
  const qs = (o: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    for (const [k, val] of Object.entries(o)) if (val) q.set(k, val);
    return q.toString();
  };
  const bookHref = (o: Record<string, string | undefined>) => `/flights/book?${qs({ ...party, ...o })}`;

  return (
    <div className="stack">
      <form method="get" className="card stack" aria-label="Flight search">
        <div className="form-inline">
          <div className="field">
            <label htmlFor="tripType">Trip</label>
            <select id="tripType" name="tripType" defaultValue={roundTrip ? 'ROUND_TRIP' : 'ONE_WAY'}>
              <option value="ROUND_TRIP">Round trip</option>
              <option value="ONE_WAY">One way</option>
            </select>
          </div>
          <AirportSelect id="from" label="From" value={v.from} airports={airports} />
          <AirportSelect id="to" label="To" value={v.to} airports={airports} />
          <div className="field">
            <label htmlFor="departDate">Depart</label>
            <input id="departDate" name="departDate" type="date" defaultValue={v.departDate} required />
          </div>
          <div className="field">
            <label htmlFor="returnDate">Return (round trip)</label>
            <input id="returnDate" name="returnDate" type="date" defaultValue={v.returnDate} />
          </div>
        </div>
        <div className="form-inline">
          {(['adults', 'children', 'infants'] as const).map((k) => (
            <div className="field" key={k}>
              <label htmlFor={k}>
                {k === 'adults' ? 'Adults (12+)' : k === 'children' ? 'Children (2–11)' : 'Infants (<2)'}
              </label>
              <input id={k} name={k} type="number" min={k === 'adults' ? 1 : 0} max={9} defaultValue={party[k]} style={{ width: 90 }} />
            </div>
          ))}
          <div className="field">
            <label htmlFor="cabinClass">Cabin</label>
            <select id="cabinClass" name="cabinClass" defaultValue={v.cabinClass ?? ''}>
              <option value="">Any</option>
              {CABIN_CLASSES.map((c) => (
                <option key={c} value={c}>
                  {cabinLabel(c)}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="minPrice">Min price ({PLATFORM_CURRENCY})</label>
            <input id="minPrice" name="minPrice" type="number" min={0} defaultValue={v.minPrice} style={{ width: 110 }} />
          </div>
          <div className="field">
            <label htmlFor="maxPrice">Max price ({PLATFORM_CURRENCY})</label>
            <input id="maxPrice" name="maxPrice" type="number" min={0} defaultValue={v.maxPrice} style={{ width: 110 }} />
          </div>
          <div className="field">
            <label htmlFor="sortBy">Sort by</label>
            <select id="sortBy" name="sortBy" defaultValue={v.sortBy ?? 'price'}>
              <option value="price">Lowest price</option>
              <option value="durationMinutes">Shortest</option>
              <option value="departureTime">Earliest departure</option>
            </select>
          </div>
          <button className="btn">Search</button>
        </div>
      </form>

      {!ready ? (
        <EmptyState title="Where to?" text="Choose where you fly from and to, and your travel date." />
      ) : !res!.ok ? (
        <Alert>{res!.message}</Alert>
      ) : (
        <>
          {roundTrip && out && (
            <Alert kind="success">
              Outbound flight selected ({cabinLabel(outCabin ?? '')}). Now choose your return flight below.{' '}
              <Link href={`/flights?${qs(base)}`}>Change</Link>
            </Alert>
          )}
          <Leg
            title={`${roundTrip ? 'Outbound' : 'Flights'} · ${v.from} → ${v.to} · ${date(v.departDate)}`}
            list={res!.data.outbound}
            selected={(f) => (f._id === out ? outCabin : undefined)}
            selectHref={(f, cabin) =>
              roundTrip ? `/flights?${qs({ ...base, out: f._id, outCabin: cabin, page: String(page) })}` : bookHref({ out: f._id, outCabin: cabin })
            }
            detailsHref={(f) => `/flights/${f._id}?${qs(party)}`}
          />
          {roundTrip && res!.data.inbound && (
            <Leg
              title={`Return · ${v.to} → ${v.from} · ${date(v.returnDate)}`}
              list={res!.data.inbound}
              hint={out ? undefined : 'Choose your outbound flight first.'}
              selectHref={(f, cabin) =>
                out ? bookHref({ out, outCabin, ret: f._id, retCabin: cabin }) : `/flights?${qs({ ...base, page: String(page) })}#outbound`
              }
              detailsHref={(f) => `/flights/${f._id}?${qs(party)}`}
            />
          )}
          <Pagination
            page={page}
            totalPages={Math.max(res!.data.outbound.totalPages, res!.data.inbound?.totalPages ?? 0)}
            params={{ ...base, out, outCabin }}
          />
        </>
      )}
    </div>
  );
}

function Leg({
  title,
  list,
  hint,
  selected,
  selectHref,
  detailsHref,
}: {
  title: string;
  list: PageOf<Flight>;
  hint?: string;
  selected?: (f: Flight) => string | undefined;
  selectHref: (f: Flight, cabin: string) => string;
  detailsHref: (f: Flight) => string;
}) {
  return (
    <section className="stack" id={title.startsWith('Return') ? 'return' : 'outbound'}>
      <h2 style={{ margin: 0 }}>{title}</h2>
      {hint && <p className="muted small">{hint}</p>}
      {list.items.length === 0 ? (
        <EmptyState title="No flights found" text="Try another date, fewer passengers, another cabin or a wider price range." />
      ) : (
        list.items.map((f) => <FlightCard key={f._id} f={f} selected={selected?.(f)} selectHref={(c) => selectHref(f, c)} detailsHref={detailsHref(f)} />)
      )}
    </section>
  );
}

function AirportSelect({ id, label, value, airports }: { id: string; label: string; value?: string; airports: { iataCode: string; cityName: string; name: string }[] }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select id={id} name={id} defaultValue={value ?? ''} required>
        <option value="" disabled>
          Choose airport…
        </option>
        {airports.map((a) => (
          <option key={a.iataCode} value={a.iataCode}>
            {a.iataCode} – {a.cityName}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Calls the backend directly; returns the validation details as readable text. */
async function searchFlights(v: Record<string, string | undefined>, roundTrip: boolean, page: number) {
  const q = new URLSearchParams();
  for (const k of ['from', 'to', 'departDate', 'adults', 'children', 'infants', 'cabinClass', 'minPrice', 'maxPrice', 'sortBy'] as const) if (v[k]) q.set(k, v[k]!);
  if (roundTrip) {
    if (!v.returnDate) return { ok: false as const, message: 'Choose a return date for a round trip, or switch to one way.' };
    if (v.returnDate < v.departDate!) return { ok: false as const, message: 'The return date cannot be before the departure date.' };
    q.set('returnDate', v.returnDate);
  }
  if (v.from === v.to) return { ok: false as const, message: 'Departure and arrival airports must be different.' };
  q.set('page', String(page));
  try {
    const r = await fetch(`${BACKEND_URL}/api/flights/search?${q}`, { cache: 'no-store' });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const details = Array.isArray(data.details) ? data.details.filter((d: unknown) => typeof d === 'string' && d.includes(' ')) : [];
      return { ok: false as const, message: details.length ? details.join('. ') : (data.message ?? 'Search failed') };
    }
    return { ok: true as const, data: data as FlightSearchResult };
  } catch {
    return { ok: false as const, message: 'The server is not reachable right now. Please try again later.' };
  }
}
