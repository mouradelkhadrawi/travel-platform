import { redirect } from 'next/navigation';

/** /my/bookings -> the flights tab (hotels tab: /my/bookings/hotels). */
export default function MyBookingsPage() {
  redirect('/my/bookings/flights');
}
