'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { refreshSession } from '@/lib/api';
import { Spinner } from './ui';

/**
 * Rendered by a private Server Component page when the backend said 401.
 * The access cookie may simply have expired: try a refresh, then re-render the page.
 * If that fails the user is not logged in -> go to /login?next=<this page> (ACC-10).
 */
export function RefreshAndRetry() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const tried = useRef(false);

  useEffect(() => {
    if (tried.current) return;
    tried.current = true;
    const here = pathname + (search.size ? `?${search.toString()}` : '');
    void refreshSession().then((ok) => {
      if (ok) router.refresh();
      else router.replace(`/login?next=${encodeURIComponent(here)}`);
    });
  }, [pathname, search, router]);

  return <Spinner text="Checking your session…" />;
}
