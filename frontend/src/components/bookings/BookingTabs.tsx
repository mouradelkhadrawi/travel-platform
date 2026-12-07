import Link from 'next/link';

/**
 * Top tabs of "My bookings": Flights (Mourad) | Hotels (Karim). Each tab is its own page,
 * so nobody edits the other's files: /my/bookings/flights and /my/bookings/hotels.
 */
export function BookingTabs({ active }: { active: 'flights' | 'hotels' }) {
  return (
    <>
      <h1>My bookings</h1>
      <nav className="tabs" aria-label="Booking type">
        <Link href="/my/bookings/flights" className={active === 'flights' ? 'active' : ''} aria-current={active === 'flights' ? 'page' : undefined}>
          Flights
        </Link>
        <Link href="/my/bookings/hotels" className={active === 'hotels' ? 'active' : ''} aria-current={active === 'hotels' ? 'page' : undefined}>
          Hotels
        </Link>
      </nav>
    </>
  );
}

/** Second row of tabs: Upcoming / Past / Cancelled (FLT-25, HTL-20). */
export function GroupTabs({ base, active }: { base: string; active: string }) {
  const groups = [
    ['UPCOMING', 'Upcoming'],
    ['PAST', 'Past'],
    ['CANCELLED', 'Cancelled'],
  ] as const;
  return (
    <nav className="row small" aria-label="Booking group" style={{ marginBottom: '1rem' }}>
      {groups.map(([g, label]) => (
        <Link key={g} href={`${base}?group=${g}`} className={`btn btn-sm ${active === g ? '' : 'btn-ghost'}`} aria-current={active === g ? 'page' : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
