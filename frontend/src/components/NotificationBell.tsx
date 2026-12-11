
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { useAuth } from './AuthProvider';

export function NotificationBell() {
  const { user, loading } = useAuth();
  const pathname = usePathname();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (loading || !user) return;

    let active = true;

    async function refreshCount() {
      try {
        const result = await apiFetch<{
          count: number;
        }>('/api/notifications/unread-count');

        if (active) setCount(result.count);
      } catch {
        if (active) setCount(0);
      }
    }

    void refreshCount();

    const timer = window.setInterval(
      refreshCount,
      30000
    );

    window.addEventListener(
      'notifications-updated',
      refreshCount
    );

    return () => {
      active = false;
      window.clearInterval(timer);

      window.removeEventListener(
        'notifications-updated',
        refreshCount
      );
    };
  }, [user, loading, pathname]);

  if (loading || !user) return null;

  return (
    <Link
      href="/notifications"
      className={
        pathname === '/notifications'
          ? 'active'
          : ''
      }
      aria-label={`Notifications: ${count} unread`}
      title="Notifications"
    >
      🔔 Notifications{' '}
      {count > 0 && (
        <span className="badge badge-yellow">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
