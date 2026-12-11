import type { Metadata } from 'next';
import { Suspense } from 'react';
import { HotelHeader, loadMyHotel } from '../shared';
import { PoliciesForm } from './PoliciesForm';

/** HTL-09/10 hotel policies. */
export const metadata: Metadata = { title: 'Hotel policies', robots: { index: false } };

export default function HotelPoliciesPage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Policies />
    </Suspense>
  );
}

async function Policies() {
  const loaded = await loadMyHotel();
  if ('fallback' in loaded) return loaded.fallback;
  return (
    <>
      <HotelHeader hotel={loaded.hotel} active="/moderator/hotel/policies" />
      <PoliciesForm hotel={loaded.hotel} />
    </>
  );
}
