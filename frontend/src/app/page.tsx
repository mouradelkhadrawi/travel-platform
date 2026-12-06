import Link from 'next/link';

export default function Home() {
  return (
    <section className="hero">
      <h1>Plan your whole trip in one place</h1>
      <p className="muted">Build a day-by-day itinerary with a budget, then book hotels and flights for it.</p>
      <div className="row" style={{ marginTop: '1rem' }}>
        <Link className="btn" href="/my/itineraries">
          Start planning
        </Link>
        <Link className="btn btn-ghost" href="/itineraries">
          Browse public itineraries
        </Link>
      </div>
      <div className="grid" style={{ marginTop: '2.5rem' }}>
        {[
          { href: '/hotels', t: 'Hotels', d: 'Search hotels by city and dates and book a room.' },
          { href: '/flights', t: 'Flights', d: 'Find one-way or round-trip flights and pay securely.' },
          { href: '/itineraries', t: 'Itineraries', d: 'Copy a public itinerary and make it your own.' },
          { href: '/blog', t: 'Travel blog', d: 'Read and write travel stories and tips.' },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="card">
            <h3>{c.t}</h3>
            <p className="muted">{c.d}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
