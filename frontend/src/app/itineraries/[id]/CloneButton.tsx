'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { Alert } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';

/** ITN-21 clone. Guests are sent to log in and come back here afterwards (ACC-10). */
export function CloneButton({ id }: { id: string }) {
  const { user } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function clone() {
    if (!user) return router.push(`/login?next=${encodeURIComponent(`/itineraries/${id}`)}`);
    setBusy(true);
    setError('');
    try {
      const copy = await apiFetch<{ _id: string }>(`/api/itineraries/${id}/clone`, { method: 'POST' });
      router.push(`/my/itineraries/${copy._id}?cloned=1`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return router.push(`/login?next=${encodeURIComponent(`/itineraries/${id}`)}`);
      setError(e instanceof ApiError ? e.text : 'Could not copy the itinerary.');
      setBusy(false);
    }
  }

  if (user && user.role !== 'USER') return null;
  return (
    <div>
      <button className="btn" onClick={clone} disabled={busy}>
        {busy ? 'Copying…' : 'Copy to my trips'}
      </button>
      {error && <Alert>{error}</Alert>}
    </div>
  );
}
