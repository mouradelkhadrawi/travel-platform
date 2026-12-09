import type { Metadata } from 'next';
import { Suspense } from 'react';
import { getCities } from '@/lib/reference';
import { HotelHeader, loadMyHotel } from '../shared';
import { ProfileForm } from './ProfileForm';

/** HTL-01 hotel profile and photos. */
export const metadata: Metadata = { title: 'Hotel profile', robots: { index: false } };

export default function HotelProfilePage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Profile />
    </Suspense>
  );
}

async function Profile() {
  const loaded = await loadMyHotel();
  if ('fallback' in loaded) return loaded.fallback;
  const cities = [...(await getCities().catch(() => []))].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <HotelHeader hotel={loaded.hotel} active="/moderator/hotel/profile" />
      <ProfileForm hotel={loaded.hotel} cities={cities} />
    </>
  );
}
