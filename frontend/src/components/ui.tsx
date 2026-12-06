'use client';

import Link from 'next/link';
import { useState } from 'react';

/** GEN-04: friendly empty state with an optional call to action. */
export function EmptyState({ title, text, action }: { title: string; text?: string; action?: { href: string; label: string } }) {
  return (
    <div className="empty">
      <h3>{title}</h3>
      {text && <p className="muted">{text}</p>}
      {action && (
        <Link className="btn" href={action.href}>
          {action.label}
        </Link>
      )}
    </div>
  );
}

/** GEN-02: error under a form field. */
export function FieldError({ error }: { error?: string }) {
  return error ? <p className="field-error">{error}</p> : null;
}

/** A whole-form / page level message. */
export function Alert({ kind = 'error', children }: { kind?: 'error' | 'success' | 'info'; children: React.ReactNode }) {
  if (!children) return null;
  return (
    <div className={`alert alert-${kind}`} role={kind === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** GEN-03: a button that asks "are you sure?" before running a destructive action. */
export function ConfirmButton({
  onConfirm,
  children,
  message = 'Are you sure? This cannot be undone.',
  className = 'btn btn-danger btn-sm',
}: {
  onConfirm: () => Promise<unknown> | void;
  children: React.ReactNode;
  message?: string;
  className?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking)
    return (
      <button type="button" className={className} onClick={() => setAsking(true)}>
        {children}
      </button>
    );
  return (
    <span className="confirm">
      <span>{message}</span>
      <button
        type="button"
        className="btn btn-danger btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            await onConfirm();
          } finally {
            setBusy(false);
            setAsking(false);
          }
        }}
      >
        {busy ? 'Working…' : 'Yes'}
      </button>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAsking(false)}>
        No
      </button>
    </span>
  );
}

export function Spinner({ text = 'Loading…' }: { text?: string }) {
  return (
    <div className="loading" aria-busy="true">
      <span className="spinner" /> {text}
    </div>
  );
}

/** ITN-28 (bonus): print or "Save as PDF" through the browser's print dialog (print CSS hides the nav and buttons). */
export function PrintButton({ label = 'Print / save as PDF' }: { label?: string }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm no-print" onClick={() => window.print()}>
      {label}
    </button>
  );
}
