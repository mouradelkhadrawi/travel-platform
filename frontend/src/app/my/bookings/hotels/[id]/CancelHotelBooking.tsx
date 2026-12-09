'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { money } from '@/lib/format';
import type { HotelCancellationPreview } from '@/lib/hotel-types';

/** HTL-21 / PAY-03: show the refund for cancelling NOW, then cancel only after a second click (GEN-03). */
export function CancelHotelBooking({ id }: { id: string }) {
  const router = useRouter();
  const [preview, setPreview] = useState<HotelCancellationPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  async function check() {
    setBusy(true);
    setError('');
    try {
      setPreview(await apiFetch<HotelCancellationPreview>(`/api/hotel-bookings/${id}/cancellation-preview`));
    } catch (e) {
      setError(e instanceof ApiError ? e.text : 'Could not calculate the refund.');
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/hotel-bookings/${id}/cancel`, { method: 'POST' });
      setDone('Your reservation was cancelled. Any refund goes back to your card.');
      router.refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.text : 'Could not cancel the reservation.');
      setPreview(null);
    } finally {
      setBusy(false);
    }
  }

  if (done) return <Alert kind="success">{done}</Alert>;
  return (
    <div className="stack">
      <Alert>{error}</Alert>
      {!preview ? (
        <div>
          <button type="button" className="btn btn-ghost" onClick={check} disabled={busy}>
            {busy ? 'Calculating…' : 'See my refund'}
          </button>
        </div>
      ) : (
        <div className="stack">
          <p style={{ margin: 0 }}>
            If you cancel now ({preview.daysBeforeCheckIn} day{preview.daysBeforeCheckIn === 1 ? '' : 's'} before check-in) you get back{' '}
            <strong>
              {money(preview.refundAmount, preview.currency)} ({preview.refundPercent}%)
            </strong>{' '}
            of the {money(preview.totalPaid, preview.currency)} you paid. All rooms of this reservation are cancelled together.
          </p>
          <div className="row">
            <button type="button" className="btn btn-danger" onClick={cancel} disabled={busy}>
              {busy ? 'Cancelling…' : 'Yes, cancel my reservation'}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setPreview(null)} disabled={busy}>
              Keep my reservation
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
