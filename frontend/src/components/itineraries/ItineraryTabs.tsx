import Link from 'next/link';

const TABS = [
  { path: '', label: 'Plan' },
  { path: '/budget', label: 'Budget summary' },
  { path: '/hotels', label: 'Find hotels' },
  { path: '/flights', label: 'Find flights' },
];

/** Tabs for the private itinerary sub pages (server component). */
export function ItineraryTabs({ id, title, active }: { id: string; title: string; active: string }) {
  return (
    <>
      <p className="small">
        <Link href="/my/itineraries">← My itineraries</Link>
      </p>
      <h1>{title}</h1>
      <nav className="tabs">
        {TABS.map((t) => (
          <Link key={t.path} href={`/my/itineraries/${id}${t.path}`} className={t.path === active ? 'active' : ''}>
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
