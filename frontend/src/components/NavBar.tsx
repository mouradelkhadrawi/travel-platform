'use client';
import { NotificationBell } from './NotificationBell';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from './AuthProvider';
import type { Role } from '@/lib/types';

/** Links shown to everyone, then extra links per role. Teammates: add your pages here. */
const PUBLIC_LINKS = [
  { href: '/hotels', label: 'Hotels' },
  { href: '/flights', label: 'Flights' },
  { href: '/itineraries', label: 'Itineraries' },
  { href: '/blog', label: 'Blog' },
];

const ROLE_LINKS: Record<Role, { href: string; label: string }[]> = {
  USER: [
    { href: '/my/itineraries', label: 'My trips' },
    { href: '/my/bookings', label: 'My bookings' },
    { href: '/blog/mine', label: 'My posts' },
  ],
  HOTEL_MODERATOR: [{ href: '/moderator/hotel', label: 'My hotel' }],
  AIRLINE_MODERATOR: [{ href: '/moderator/airline', label: 'My airline' }],
  ADMIN: [{ href: '/admin', label: 'Admin' }],
};

export function NavBar() {
  const { user, loading, logout } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const links = [...PUBLIC_LINKS, ...(user ? ROLE_LINKS[user.role] : [])];
  const loginHref = `/login?next=${encodeURIComponent(pathname)}`;

  return (
    <header className="nav">
      <div className="nav-inner container">
        <Link href="/" className="brand">
          ✈ TravelPlanner
        </Link>
        <button className="nav-toggle" aria-label="Menu" aria-expanded={open} onClick={() => setOpen(!open)}>
          ☰
        </button>
        <nav className={`nav-links ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          {links.map((l) => (
            <Link key={l.href} href={l.href} className={pathname.startsWith(l.href) ? 'active' : ''}>
              {l.label}
            </Link>
          ))}
          <span className="nav-spacer" />
          {loading ? null : user ? (
            <>
             <NotificationBell />
              <Link href="/account" className="muted">
                {user.name}
              </Link>
              <button className="btn btn-ghost btn-sm" onClick={logout}>
                Log out
              </button>
            </>
          ) : (
            <>
              <Link href={loginHref}>Log in</Link>
              <Link href="/register" className="btn btn-sm">
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
