'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Alert, ConfirmButton, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import type { HotelBooking } from '@/lib/hotel-types';

type Existing = NonNullable<HotelBooking['review']>;

/** HTL-23: rate 1-5 + optional text (max 1000) once per completed stay; the author can edit or delete it. */
export function ReviewForm({ bookingId, existing }: { bookingId: string; existing: Existing | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!existing);
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [text, setText] = useState(existing?.text ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [success, setSuccess] = useState('');

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (rating < 1 || rating > 5) errs.rating = 'Choose a rating from 1 to 5 stars.';
    if (text.length > 1000) errs.text = 'The review can be at most 1000 characters.';
    setFieldErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      if (existing) await apiFetch(`/api/reviews/${existing._id}`, { method: 'PATCH', body: { rating, text: text.trim() } });
      else await apiFetch(`/api/hotel-bookings/${bookingId}/review`, { method: 'POST', body: { rating, text: text.trim() || undefined } });
      setSuccess(existing ? 'Your review was updated.' : 'Thank you! Your review is published.');
      setEditing(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        setFieldErrors(err.fieldErrors());
        setError(err.text);
      } else setError('Could not save your review. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!existing) return;
    setError('');
    try {
      await apiFetch(`/api/reviews/${existing._id}`, { method: 'DELETE' });
      setSuccess('Your review was deleted.');
      setRating(0);
      setText('');
      setEditing(true);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.text : 'Could not delete the review.');
    }
  }

  if (existing && !editing) {
    return (
      <div className="stack">
        <Alert kind="success">{success}</Alert>
        <div>
          <strong>
            {'★'.repeat(existing.rating)}
            <span className="muted">{'☆'.repeat(5 - existing.rating)}</span>
          </strong>
          {existing.hidden && <span className="badge badge-yellow" style={{ marginLeft: 8 }}>Hidden by a moderator</span>}
          {existing.text && <p style={{ margin: '0.4rem 0 0', whiteSpace: 'pre-line' }}>{existing.text}</p>}
        </div>
        <Alert>{error}</Alert>
        <div className="row">
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(true)}>
            Edit review
          </button>
          <ConfirmButton onConfirm={remove} message="Delete your review?">
            Delete review
          </ConfirmButton>
        </div>
      </div>
    );
  }

  return (
    <form className="form" onSubmit={save} noValidate>
      <div className="field">
        <span style={{ fontWeight: 500, fontSize: '0.9rem' }}>Your rating</span>
        <div className="row" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={rating === n}
              aria-label={`${n} star${n === 1 ? '' : 's'}`}
              onClick={() => setRating(n)}
              className="btn btn-ghost btn-sm"
              style={{ fontSize: '1.3rem', padding: '0 0.3rem', border: 'none', color: n <= rating ? '#f59e0b' : 'var(--muted)' }}
            >
              {n <= rating ? '★' : '☆'}
            </button>
          ))}
        </div>
        <FieldError error={fieldErrors.rating} />
      </div>
      <div className="field">
        <label htmlFor="review-text">Your review (optional)</label>
        <textarea id="review-text" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} aria-invalid={!!fieldErrors.text} />
        <span className="small muted">{text.length}/1000</span>
        <FieldError error={fieldErrors.text} />
      </div>
      <Alert>{error}</Alert>
      <Alert kind="success">{success}</Alert>
      <div className="row">
        <button className="btn" disabled={busy}>
          {busy ? 'Saving…' : existing ? 'Save changes' : 'Publish review'}
        </button>
        {existing && (
          <button type="button" className="btn btn-ghost" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
