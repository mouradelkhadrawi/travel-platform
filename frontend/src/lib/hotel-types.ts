/**
 * Shapes returned by the hotel endpoints (Karim). Kept apart from lib/types.ts to avoid merge conflicts,
 * like lib/flight-types.ts. Only the fields the UI uses.
 */
import type { RefundTier } from './types';

export interface HotelImage {
  _id: string;
  url: string;
}

/** GET /api/hotels/:id (HTL-02). `availableRooms` is present when checkIn + checkOut are sent (HTL-15). */
export interface Hotel {
  _id: string;
  name: string;
  address: string;
  cityId: string;
  cityName: string;
  countryCode: string;
  description?: string;
  images: HotelImage[];
  starRating?: number;
  amenities: string[];
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: RefundTier[];
  policyVersion?: number;
  isActive: boolean;
  averageRating: number;
  ratingCount: number;
  availableRooms?: AvailableRoom[];
}

/** HTL-15 one free room for the chosen stay. */
export interface AvailableRoom {
  roomId: string;
  roomNumber: string;
  roomType: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  totalPrice: number;
}

/** GET /api/hotels/search item (HTL-11/12). */
export interface HotelSearchItem {
  hotelId: string;
  name: string;
  cityName: string;
  countryCode: string;
  starRating?: number;
  averageRating: number;
  ratingCount: number;
  image?: string;
  amenities: string[];
  startingPricePerNight: number;
  nights: number;
  startingStayTotal: number;
  freeRooms: number;
}

/** GET /api/hotels/:id/reviews (HTL-24). */
export interface HotelReview {
  id: string;
  rating: number;
  text?: string;
  hidden?: boolean;
  author: { id: string | null; name: string };
  createdAt: string;
  updatedAt?: string;
}

export interface HotelReviewsPage {
  hotelId: string;
  averageRating: number;
  ratingCount: number;
  items: HotelReview[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type HotelBookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';

export interface BookedRoom {
  roomId: string;
  roomNumber: string;
  roomType: string;
  adults: number;
  childAges: number[];
  pricePerNight: number;
  subtotal: number;
}

/** GET /api/hotel-bookings and /api/hotel-bookings/:id (HTL-20). */
export interface HotelBooking {
  _id: string;
  reference: string;
  hotelId: string;
  hotelName: string;
  rooms: BookedRoom[];
  checkIn: string;
  checkOut: string;
  nights: number;
  totalPrice: number;
  currency: string;
  status: HotelBookingStatus;
  holdExpiresAt?: string;
  createdAt?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  refundId?: string;
  policySnapshot?: { hotel?: string; checkInTime?: string; checkOutTime?: string; cancellationTiers?: RefundTier[] };
  policyAcceptance?: { acceptedAt: string };
  canCancel?: boolean;
  canReview?: boolean;
  review?: { _id: string; rating: number; text?: string; hidden?: boolean; createdAt?: string } | null;
}

/** GET /api/hotel-bookings/:id/cancellation-preview (HTL-21). */
export interface HotelCancellationPreview {
  reference: string;
  totalPaid: number;
  currency: string;
  refundPercent: number;
  refundAmount: number;
  daysBeforeCheckIn: number;
  tierApplied: RefundTier | null;
}

/** GET /api/hotels/:id/rooms (moderator dashboard). */
export interface ManagedRoom {
  _id: string;
  roomNumber: string;
  roomType: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  isActive: boolean;
  everReserved: boolean;
  availability: { _id: string; from: string; to: string }[];
}

/** GET /api/hotels/:id/availability (HTL-08). */
export interface CalendarNight {
  date: string;
  status: 'Available' | 'Booked' | 'Blocked' | 'Not offered';
  reference?: string;
  pendingPayment?: boolean;
}

export interface CalendarRoom {
  roomId: string;
  roomNumber: string;
  roomType: string;
  isActive: boolean;
  nights: CalendarNight[];
}

/** GET /api/hotels/:id/reservations (HTL-22). */
export interface HotelReservation {
  bookingId: string;
  reference: string;
  guest: { id: string; name: string; email: string } | null;
  rooms: { roomNumber: string; roomType: string; adults: number; children: number }[];
  checkIn: string;
  checkOut: string;
  nights: number;
  status: HotelBookingStatus;
  totalPrice: number;
  currency: string;
  createdAt?: string;
}
