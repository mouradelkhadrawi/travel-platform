'use client';

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="empty">
      <h3>Something went wrong</h3>
      <p className="muted">{error.message || 'Please try again.'}</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
