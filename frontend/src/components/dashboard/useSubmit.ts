'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { pathErrors } from '@/lib/flight-format';

/**
 * Small helper for dashboard forms: runs an API call, keeps busy / error / success state,
 * turns backend validation details into per-field errors (GEN-02) and refreshes the
 * server-rendered page afterwards so lists show the new data.
 */
export function useSubmit() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  async function run<T>(fn: () => Promise<T>, okMessage?: string, opts: { refresh?: boolean } = {}): Promise<T | undefined> {
    setBusy(true);
    setError('');
    setSuccess('');
    setFieldErrors({});
    try {
      const out = await fn();
      if (okMessage) setSuccess(okMessage);
      if (opts.refresh !== false) router.refresh();
      return out;
    } catch (e) {
      if (e instanceof ApiError) {
        setFieldErrors(pathErrors(e));
        setError(e.text);
      } else setError('Something went wrong. Please try again.');
      return undefined;
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, success, fieldErrors, run, setError, setSuccess };
}
