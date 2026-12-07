import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItineraryCard } from '@/components/itineraries/ItineraryCard';
import { Pagination } from '@/components/Pagination';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import { getCountries } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import type { ItinerarySummary, Paginated } from '@/lib/types';
import { CreateItineraryForm } from './CreateItineraryForm';

/** ITN-02 my itineraries - private, dynamic SSR. */
export const metadata: Metadata = { title: 'My itineraries', robots: { index: false } };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function MyItinerariesPage({ searchParams }: { searchParams: SP }) {
  return (
    <>
      <h1>My itineraries</h1>
      <Suspense fallback={<div className="skeleton" />}>
        <List searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function List({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const sortBy = typeof sp.sortBy === 'string' ? sp.sortBy : 'updatedAt';
  const [res, countries] = await Promise.all([
    serverFetch<Paginated<ItinerarySummary>>(`/api/itineraries?page=${page}&limit=10&sortBy=${encodeURIComponent(sortBy)}`),
    getCountries().catch(() => []),
  ]);
  if (!res.ok) return <ServerError status={res.status} message={res.message} />;
  const { items, totalPages } = res.data;

  return (
    <div className="stack">
      <div className="row between">
        <CreateItineraryForm countries={countries} />
        <form method="get" className="row small">
          <label htmlFor="sortBy">Sort</label>
          <select id="sortBy" name="sortBy" defaultValue={sortBy} style={{ width: 'auto' }}>
            <option value="updatedAt">Last updated</option>
            <option value="createdAt">Created</option>
            <option value="startDate">Start date</option>
            <option value="title">Title</option>
          </select>
          <button className="btn btn-ghost btn-sm">Apply</button>
        </form>
      </div>
      {items.length === 0 ? (
        <EmptyState
          title="No itineraries yet"
          text="Create your first trip, or copy one from the public itineraries."
          action={{ href: '/itineraries', label: 'Browse public itineraries' }}
        />
      ) : (
        <div className="grid">
          {items.map((it) => (
            <ItineraryCard key={it._id} it={it} href={`/my/itineraries/${it._id}`} />
          ))}
        </div>
      )}
      <Pagination page={page} totalPages={totalPages} params={{ sortBy }} />
    </div>
  );
}
