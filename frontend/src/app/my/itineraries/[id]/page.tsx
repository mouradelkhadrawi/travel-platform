import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItineraryEditor } from '@/components/itineraries/editor/ItineraryEditor';
import { ServerError } from '@/components/ServerError';
import { getCities, getCountries, getCurrencies } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import type { Itinerary } from '@/lib/types';

/** Itinerary editor - SSR (first data, private) + client editing. */
export const metadata: Metadata = { title: 'Edit itinerary', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default function EditItineraryPage(props: Props) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Editor {...props} />
    </Suspense>
  );
}

async function Editor({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [res, cities, countries, currencies] = await Promise.all([
    serverFetch<Itinerary>(`/api/itineraries/${encodeURIComponent(id)}`),
    getCities().catch(() => []),
    getCountries().catch(() => []),
    getCurrencies().catch(() => ['USD']),
  ]);
  if (!res.ok) return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;
  return <ItineraryEditor key={res.data._id} initial={res.data} cities={cities} countries={countries} currencies={currencies} cloned={sp.cloned === '1'} />;
}
