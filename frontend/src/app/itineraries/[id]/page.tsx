import { ReportButton } from '@/components/ReportButton';
import type { Metadata } from 'next';
import { cacheLife, cacheTag } from 'next/cache';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PrintButton } from '@/components/ui';
import { ItineraryView } from '@/components/itineraries/ItineraryView';
import { date } from '@/lib/format';
import { publicFetch } from '@/lib/server';
import type { Itinerary } from '@/lib/types';
import { CloneButton } from './CloneButton';

/**
 * ITN-21 public itinerary detail - ISR: the data is fetched anonymously and cached ('use cache'
 * + cacheLife('minutes')), so most visitors get a cached page and it refreshes in the background.
 */
type Params = Promise<{ id: string }>;

async function getPublicItinerary(id: string): Promise<Itinerary | null> {
  'use cache';
  cacheLife('minutes');
  cacheTag(`itinerary-${id}`);
  if (!/^[a-f0-9]{24}$/i.test(id)) return null;
  const res = await publicFetch<Itinerary>(`/api/itineraries/public/${id}`);
  if (res.ok) return res.data;
  if (res.status === 404 || res.status === 400) return null;
  throw new Error(res.message); // thrown errors are not cached
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const it = await getPublicItinerary((await params).id).catch(() => null);
  if (!it) return { title: 'Itinerary not found' };
  const cities = it.cityGroups.map((g) => g.cityName).join(', ');
  const description = `${it.dayCount}-day trip${cities ? ` to ${cities}` : ''} by ${it.author?.name ?? 'a traveller'}.`;
  return { title: it.title, description, openGraph: { title: it.title, description, type: 'article' } };
}

export default function PublicItineraryPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Detail params={params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: Params }) {
  const { id } = await params;
  const it = await getPublicItinerary(id);
  if (!it) notFound();
  return (
    <>
      <div className="page-head">
        <div>
          <p className="small">
            <Link href="/itineraries">← Public itineraries</Link>
          </p>
          <h1>{it.title}</h1>
          <p className="muted">
            {date(it.startDate)}
            {it.endDate ? ` – ${date(it.endDate)}` : ''} · {it.dayCount} days · {it.countries.join(', ')}
            {it.author && (
              <>
                {' '}
                · by <Link href={`/authors/${it.author.id}`}>{it.author.name}</Link>
              </>
            )}
          </p>
          {it.clonedFrom && (
            <p className="small muted">
              Based on “{it.clonedFrom.title}” by {it.clonedFrom.authorName}
            </p>
          )}
        </div>
        <div className="row">
          <PrintButton />
          <CloneButton id={it._id} />
      <ReportButton targetType="itinerary" targetId={id} />
        </div>
      </div>
      <ItineraryView it={it} />
    </>
  );
}
