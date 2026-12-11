
'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import {
  Alert,
  EmptyState,
  Spinner,
} from '@/components/ui';

interface Notification {
  _id: string;
  type: string;
  title: string;
  message: string;
  link?: string;
  read: boolean;
  createdAt: string;
}

interface NotificationsPageData {
  items: Notification[];
  totalPages: number;
}

export default function NotificationsPage() {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();

  const [items, setItems] = useState<Notification[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.replace('/login?next=%2Fnotifications');
      return;
    }

    let active = true;

    apiFetch<NotificationsPageData>(
      `/api/notifications?page=${page}&limit=10`
    )
      .then((result) => {
        if (active) {
          setItems(result.items);
          setTotalPages(result.totalPages);
          setError('');
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof ApiError
              ? err.text
              : 'Could not load notifications.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user, authLoading, page, router]);

  function updateBell() {
    window.dispatchEvent(
      new Event('notifications-updated')
    );
  }

  async function markRead(id: string) {
    setBusy(true);
    setError('');
    setSuccess('');

    try {
      await apiFetch(
        `/api/notifications/${id}/read`,
        { method: 'PATCH' }
      );

      setItems((previous) =>
        previous.map((item) =>
          item._id === id
            ? { ...item, read: true }
            : item
        )
      );

      updateBell();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.text
          : 'Could not update notification.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function markAllRead() {
    setBusy(true);
    setError('');
    setSuccess('');

    try {
      await apiFetch('/api/notifications/read-all', {
        method: 'PATCH',
      });

      setItems((previous) =>
        previous.map((item) => ({
          ...item,
          read: true,
        }))
      );

      setSuccess('All notifications marked as read.');
      updateBell();
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.text
          : 'Could not update notifications.'
      );
    } finally {
      setBusy(false);
    }
  }

  function changePage(nextPage: number) {
    setLoading(true);
    setPage(nextPage);
  }

  if (authLoading || !user) {
    return <Spinner text="Loading..." />;
  }

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>Notifications</h1>
          <p className="muted">
            Stay updated with your latest activity.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-ghost"
          disabled={busy || loading}
          onClick={markAllRead}
        >
          Mark all as read
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      {success && (
        <Alert kind="success">{success}</Alert>
      )}

      {loading ? (
        <Spinner text="Loading notifications..." />
      ) : (
        <>
          {!error && items.length === 0 && (
            <EmptyState
              title="No notifications yet"
              text="Your latest updates will appear here."
            />
          )}

          {items.map((item) => (
            <article className="card" key={item._id}>
              <div className="row between">
                <strong>{item.title}</strong>

                {!item.read && (
                  <span className="badge badge-yellow">
                    Unread
                  </span>
                )}
              </div>

              <p>{item.message}</p>

              <p className="small muted">
                {new Date(
                  item.createdAt
                ).toLocaleString()}
              </p>

              <div className="row">
                {item.link &&
                  item.link.startsWith('/') &&
                  !item.link.startsWith('//') && (
                    <Link
                      href={item.link}
                      className="btn btn-ghost btn-sm"
                    >
                      View details
                    </Link>
                  )}

                {!item.read && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={busy}
                    onClick={() => markRead(item._id)}
                  >
                    Mark as read
                  </button>
                )}
              </div>
            </article>
          ))}

          {totalPages > 1 && (
            <div className="row">
              <button
                className="btn btn-sm"
                disabled={page <= 1 || busy}
                onClick={() => changePage(page - 1)}
              >
                Previous
              </button>

              <span>
                Page {page} of {totalPages}
              </span>

              <button
                className="btn btn-sm"
                disabled={page >= totalPages || busy}
                onClick={() => changePage(page + 1)}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
