import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ServerError } from '@/components/ServerError';
import { EmptyState } from '@/components/ui';
import type { ManagedRoom } from '@/lib/hotel-types';
import { serverFetch } from '@/lib/server';
import { AddRoomForm, RoomManager } from './RoomForms';
import { HotelHeader, loadMyHotel } from './shared';

/** HTL-03..06 hotel moderator: rooms, bookable dates, blocked dates. Private -> dynamic SSR. */
export const metadata: Metadata = { title: 'My hotel', robots: { index: false } };

export default function HotelDashboardPage() {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const loaded = await loadMyHotel();
  if ('fallback' in loaded) return loaded.fallback;
  const { hotel } = loaded;
  const res = await serverFetch<ManagedRoom[]>(`/api/hotels/${hotel._id}/rooms`);

  return (
    <>
      <HotelHeader hotel={hotel} active="/moderator/hotel" />
      <div className="stack">
        <AddRoomForm hotelId={hotel._id} />
        <h2 style={{ margin: 0 }}>Rooms</h2>
        {!res.ok ? (
          <ServerError status={res.status} message={res.message} />
        ) : res.data.length === 0 ? (
          <EmptyState title="No rooms yet" text="Add your first room with the form above, then add the dates it can be booked." />
        ) : (
          res.data.map((room) => <RoomManager key={room._id} hotelId={hotel._id} room={room} />)
        )}
      </div>
    </>
  );
}
