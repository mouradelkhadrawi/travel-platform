'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api';

/**
 * Runs one API action for a form: busy flag, top message and per-field errors (GEN-02).
 * Returns true on success. A 401 that could not be refreshed sends the user to log in (ACC-10).
 */
export function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});

  async function run(fn: () => Promise<unknown>): Promise<boolean> {
    setBusy(true);
    setError('');
    setFields({});
    try {
      await fn();
      return true;
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.status === 401) {
          router.push(`/login?next=${encodeURIComponent(window.location.pathname)}`);
          return false;
        }
        setError(e.text);
        setFields(e.fieldErrors());
      } else setError('Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, fields, run, setFields };
}
