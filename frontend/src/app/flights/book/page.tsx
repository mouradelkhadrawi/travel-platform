import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import type { Flight } from '@/lib/flight-types';
import { publicFetch } from '@/lib/server';
import { BookingForm } from './BookingForm';

/** FLT-19..22: passengers + extra bags -> summary -> hold seats -> /checkout/flight/<id>. */
export const metadata: Metadata = { title: 'Book a flight', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;
const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const count = (v: string | undefined, min: number) => Math.min(9, Math.max(min, Math.floor(Number(v)) || min));

export default function BookFlightPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <h1>Book your flight</h1>
      <Suspense fallback={<div className="skeleton" />}>
        <Book searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Book({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const out = pick(sp.out);
  const outCabin = pick(sp.outCabin);
  const ret = pick(sp.ret);
  const retCabin = pick(sp.retCabin);
  if (!out || !outCabin || (ret && !retCabin)) {
    return (
      <Alert>
        No flight selected. <Link href="/flights">Search flights</Link>
      </Alert>
    );
  }
  const [o, r] = await Promise.all([publicFetch<Flight>(`/api/flights/${encodeURIComponent(out)}`), ret ? publicFetch<Flight>(`/api/flights/${encodeURIComponent(ret)}`) : null]);
  if (!o.ok) return <ServerError status={o.status === 400 ? 404 : o.status} message={o.message} />;
  if (r && !r.ok) return <ServerError status={r.status === 400 ? 404 : r.status} message={r.message} />;

  const adults = count(pick(sp.adults), 1);
  const children = count(pick(sp.children), 0);
  const infants = count(pick(sp.infants), 0);
  const here = `/flights/book?${new URLSearchParams(Object.entries({ out, outCabin, ret, retCabin, adults: String(adults), children: String(children), infants: String(infants) }).filter((e): e is [string, string] => !!e[1]))}`;

  return (
    <BookingForm
      legs={[
        { flight: o.data, cabinClass: outCabin },
        ...(r && r.ok ? [{ flight: r.data, cabinClass: retCabin! }] : []),
      ]}
      party={{ adults, children, infants }}
      here={here}
    />
  );
}
