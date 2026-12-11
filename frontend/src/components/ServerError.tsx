import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { RefreshAndRetry } from './RefreshAndRetry';
import { Alert } from './ui';

/** What a private SSR page shows when serverFetch failed: 401 -> refresh/login, 404 -> not-found page, else a message. */
export function ServerError({ status, message }: { status: number; message: string }) {
  if (status === 401)
    return (
      <Suspense>
        <RefreshAndRetry />
      </Suspense>
    );
  if (status === 404) notFound();
  if (status === 403) return <Alert>You do not have access to this page.</Alert>;
  return <Alert>{message}</Alert>;
}
