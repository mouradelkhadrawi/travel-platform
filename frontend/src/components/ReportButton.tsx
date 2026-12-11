
'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiFetch, ApiError } from '@/lib/api';
import { useAuth } from '@/components/AuthProvider';
import { Alert, FieldError } from '@/components/ui';
import { AdminContentActions } from '@/components/AdminContentActions';

type ReportableType =
  | 'post'
  | 'comment'
  | 'review'
  | 'itinerary';

interface ReportButtonProps {
  targetType: ReportableType;
  targetId: string;
}

export function ReportButton({
  targetType,
  targetId,
}: ReportButtonProps) {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [errors, setErrors] = useState<
    Record<string, string>
  >({});

  async function submitReport() {
    if (busy) return;

    setError('');
    setErrors({});

    if (!reason.trim()) {
      setErrors({
        reason: 'Please provide a reason.',
      });
      return;
    }

    setBusy(true);

    try {
      const result = await apiFetch<{
        message: string;
      }>('/api/reports', {
        method: 'POST',
        body: {
          targetType,
          targetId,
          reason: reason.trim(),
          ...(details.trim()
            ? { details: details.trim() }
            : {}),
        },
      });

      setSuccess(result.message);
      setOpen(false);
      setReason('');
      setDetails('');
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.text);
        setErrors(err.fieldErrors());
      } else {
        setError(
          'Could not submit the report. Please try again.'
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading) return null;

  // GEN-10: admins hide/delete directly instead of reporting
  if (user?.role === 'ADMIN') {
    return <AdminContentActions targetType={targetType} targetId={targetId} />;
  }

  if (user && user.role !== 'USER') {
    return null;
  }

  if (success) {
    return <Alert kind="success">{success}</Alert>;
  }

  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        onClick={() => setOpen(true)}
      >
        Report
      </button>
    );
  }

  return (
    <div className="card">
      <h3>Report {targetType}</h3>

      {!user ? (
        <>
          <p>
            Please <Link href={`/login?next=${encodeURIComponent(pathname)}`}>log in</Link>{' '}
            to submit a report.
          </p>

          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => setOpen(false)}
          >
            Cancel
          </button>
        </>
      ) : (
        <>
          {error && <Alert>{error}</Alert>}

          <p className="muted">
            An administrator will review your report.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submitReport();
            }}
          >
            <div className="field">
              <label>
                Reason

                <input
                  value={reason}
                  maxLength={500}
                  required
                  disabled={busy}
                  onChange={(e) =>
                    setReason(e.target.value)
                  }
                  placeholder="Spam, inappropriate content..."
                />
              </label>

              <FieldError error={errors.reason} />
            </div>

            <div className="field">
              <label>
                Additional details (optional)

                <textarea
                  value={details}
                  maxLength={1000}
                  rows={4}
                  disabled={busy}
                  onChange={(e) =>
                    setDetails(e.target.value)
                  }
                />
              </label>

              <FieldError error={errors.details} />
            </div>

            <button
              type="submit"
              className="btn btn-danger"
              disabled={busy}
            >
              {busy ? 'Submitting...' : 'Submit Report'}
            </button>{' '}

            <button
              type="button"
              className="btn btn-ghost"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                setError('');
                setErrors({});
              }}
            >
              Cancel
            </button>
          </form>
        </>
      )}
    </div>
  );
}
