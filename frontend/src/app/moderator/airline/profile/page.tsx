import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AirlineHeader, loadMyAirline } from '../shared';
import { ProfileForm } from './ProfileForm';

/** FLT-01 airline profile: name, code, logo. */
export const metadata: Metadata = { title: 'Airline profile', robots: { index: false } };

export default function AirlineProfilePage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const loaded = await loadMyAirline();
  if ('fallback' in loaded) return loaded.fallback;
  return (
    <>
      <AirlineHeader airline={loaded.airline} active="/moderator/airline/profile" />
      <ProfileForm airline={loaded.airline} />
    </>
  );
}
