import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItineraryCard } from '@/components/itineraries/ItineraryCard';
import { Pagination } from '@/components/Pagination';
import { Alert, EmptyState } from '@/components/ui';
import { getCities, getCountries } from '@/lib/reference';
import { publicFetch } from '@/lib/server';
import type { ItinerarySummary, Paginated } from '@/lib/types';

/** ITN-20 public itinerary search - dynamic SSR (results depend on the query string). */
export const metadata: Metadata = {
  title: 'Public itineraries',
  description: 'Search travel itineraries shared by other travellers by destination, country, city and trip length.',
};

type SP = Promise<Record<string, string | string[] | undefined>>;
const KEYS = ['q', 'country', 'cityId', 'minDays', 'maxDays', 'sortBy'] as const;

export default function PublicItinerariesPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Public itineraries</h1>
          <p className="muted">Find a trip someone already planned and copy it into your own account.</p>
        </div>
      </div>
      <Suspense fallback={<div className="skeleton" />}>
        <Results searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function Results({ searchParams }: { searchParams: SP }) {
  const raw = await searchParams;
  const params: Record<string, string | undefined> = {};
  for (const k of KEYS) params[k] = typeof raw[k] === 'string' ? (raw[k] as string) : undefined;
  const page = Math.max(1, Number(raw.page) || 1);
  const query = new URLSearchParams({ page: String(page), limit: '10' });
  for (const [k, v] of Object.entries(params)) if (v) query.set(k, v);
  if (params.sortBy === 'cloneCount') query.set('order', 'desc');

  const [res, countries, cities] = await Promise.all([
    publicFetch<Paginated<ItinerarySummary>>(`/api/itineraries/public/search?${query}`),
    getCountries().catch(() => []),
    getCities().catch(() => []),
  ]);

  return (
    <>
      <form className="form-inline card" method="get" role="search">
        <div className="field">
          <label htmlFor="q">Destination or title</label>
          <input id="q" name="q" defaultValue={params.q} placeholder="e.g. Paris" />
        </div>
        <div className="field">
          <label htmlFor="country">Country</label>
          <select id="country" name="country" defaultValue={params.country ?? ''}>
            <option value="">Any</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cityId">City</label>
          <select id="cityId" name="cityId" defaultValue={params.cityId ?? ''}>
            <option value="">Any</option>
            {cities.map((c) => (
              <option key={c.cityId} value={c.cityId}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="minDays">Min days</label>
          <input id="minDays" name="minDays" type="number" min={0} max={60} defaultValue={params.minDays} style={{ width: 90 }} />
        </div>
        <div className="field">
          <label htmlFor="maxDays">Max days</label>
          <input id="maxDays" name="maxDays" type="number" min={0} max={60} defaultValue={params.maxDays} style={{ width: 90 }} />
        </div>
        <div className="field">
          <label htmlFor="sortBy">Sort by</label>
          <select id="sortBy" name="sortBy" defaultValue={params.sortBy ?? 'updatedAt'}>
            <option value="updatedAt">Recently updated</option>
            <option value="cloneCount">Most copied</option>
            <option value="startDate">Start date</option>
            <option value="title">Title</option>
          </select>
        </div>
        <button className="btn">Search</button>
      </form>

      <div style={{ marginTop: '1.25rem' }}>
        {!res.ok ? (
          <Alert>{res.message}</Alert>
        ) : res.data.items.length === 0 ? (
          <EmptyState title="No itineraries found" text="Try another destination or remove some filters." />
        ) : (
          <>
            <p className="muted small">{res.data.total} itinerar{res.data.total === 1 ? 'y' : 'ies'} found</p>
            <div className="grid">
              {res.data.items.map((it) => (
                <ItineraryCard key={it._id} it={it} href={`/itineraries/${it._id}`} />
              ))}
            </div>
            <Pagination page={res.data.page} totalPages={res.data.totalPages} params={params} />
          </>
        )}
      </div>
    </>
  );
}
