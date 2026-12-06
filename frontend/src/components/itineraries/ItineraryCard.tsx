import Link from 'next/link';
import { date } from '@/lib/format';
import type { ItinerarySummary } from '@/lib/types';

export function ItineraryCard({ it, href }: { it: ItinerarySummary; href: string }) {
  return (
    <article className="card stack">
      <div>
        <h3>
          <Link href={href}>{it.title}</Link>
        </h3>
        <p className="card-meta">
          {date(it.startDate)}
          {it.endDate ? ` – ${date(it.endDate)}` : ''} · {it.dayCount} day{it.dayCount === 1 ? '' : 's'}
        </p>
      </div>
      <div className="row small">
        {it.countries.map((c) => (
          <span key={c} className="badge badge-gray">
            {c}
          </span>
        ))}
        {it.visibility && <span className={`badge ${it.visibility === 'PUBLIC' ? 'badge-green' : ''}`}>{it.visibility.toLowerCase()}</span>}
      </div>
      {it.cities && it.cities.length > 0 && <p className="small muted">Cities: {it.cities.join(', ')}</p>}
      {it.author && (
        <p className="small muted">
          by <Link href={`/authors/${it.author.id}`}>{it.author.name}</Link>
          {it.cloneCount ? ` · copied ${it.cloneCount}×` : ''}
        </p>
      )}
    </article>
  );
}
