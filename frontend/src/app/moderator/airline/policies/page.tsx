import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AirlineHeader, loadMyAirline } from '../shared';
import { PoliciesForm } from './PoliciesForm';

/** FLT-08/09 baggage and cancellation policy. */
export const metadata: Metadata = { title: 'Airline policies', robots: { index: false } };

export default function AirlinePoliciesPage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Policies />
    </Suspense>
  );
}

async function Policies() {
  const loaded = await loadMyAirline();
  if ('fallback' in loaded) return loaded.fallback;
  return (
    <>
      <AirlineHeader airline={loaded.airline} active="/moderator/airline/policies" />
      <PoliciesForm airline={loaded.airline} />
    </>
  );
}
