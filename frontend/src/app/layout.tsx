import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { NavBar } from '@/components/NavBar';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'TravelPlanner – plan and book your trips', template: '%s | TravelPlanner' },
  description: 'Plan day-by-day itineraries, book hotels and flights, and share travel stories.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>
          {/* the nav reads the current URL, so it streams in; the fallback keeps the layout steady */}
          <Suspense fallback={<header className="nav" style={{ height: 61 }} />}>
            <NavBar />
          </Suspense>
          <main className="container">{children}</main>
          <footer className="footer">
            <div className="container">© TravelPlanner – GIU Software Project I</div>
          </footer>
        </AuthProvider>
      </body>
    </html>
  );
}
