/**
 * Flight, airline and admin types (Mourad). Kept apart from lib/types.ts so teammates editing
 * that file never get merge conflicts with this one.
 */
import type { RefundTier } from './types';

export type CabinClass = 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';
export const CABIN_CLASSES: CabinClass[] = ['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST'];
export type PassengerType = 'ADULT' | 'CHILD' | 'INFANT';
export type FlightStatus = 'SCHEDULED' | 'CANCELLED' | 'DEPARTED';
export type BookingStatus = 'PENDING_PAYMENT' | 'CONFIRMED' | 'COMPLETED' | 'EXPIRED' | 'CANCELLED';

export interface AirportInfo {
  iataCode: string;
  name: string;
  cityName: string;
  timeZone: string;
}

export interface ExtraBaggagePolicy {
  pricePerBag: number;
  maxExtraBagsPerPassenger: number;
}

export interface Cabin {
  _id: string;
  cabinClass: CabinClass;
  totalSeats: number;
  availableSeats: number;
  seatsRemaining?: number;
  price: number;
  freeBags: number;
  maxKgPerBag: number;
  /** search only: fare for the whole party */
  partyTotal?: number;
}

export interface Airline {
  _id: string;
  name: string;
  code: string;
  logoUrl?: string;
  isActive?: boolean;
  policyVersion?: number;
  cancellationTiers?: RefundTier[];
  extraBaggage?: ExtraBaggagePolicy | null;
  moderatorId?: string;
}

/** GET /api/flights/:id, items of /api/flights/search and /api/flights/mine */
export interface Flight {
  _id: string;
  airlineId?: string;
  airline?: Airline;
  flightNumber: string;
  originAirport: string;
  destinationAirport: string;
  departureTime: string;
  arrivalTime: string;
  /** "2027-01-06T10:00:00+02:00" - wall-clock time at the airport */
  departureLocal?: string;
  arrivalLocal?: string;
  durationMinutes: number;
  cabins: Cabin[];
  status: FlightStatus;
  origin?: AirportInfo;
  destination?: AirportInfo;
  /** search only: cheapest matching fare per seat */
  price?: number;
}

export interface PageOf<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  message?: string;
}

export interface FlightSearchResult {
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  outbound: PageOf<Flight>;
  inbound?: PageOf<Flight>;
}

export interface SegmentPolicySnapshot {
  airline: string;
  policyVersion?: number;
  cancellationTiers?: RefundTier[];
  extraBaggage?: ExtraBaggagePolicy | null;
  freeBaggage?: { bags: number; maxKgPerBag: number };
}

export interface BookingSegment {
  flightId: string;
  airlineId: string;
  cabinClass: CabinClass;
  flightNumber: string;
  originAirport: string;
  destinationAirport: string;
  departureTime: string;
  arrivalTime: string;
  seats: number;
  farePerSeat: number;
  fareTotal: number;
  baggageFee: number;
  policySnapshot: SegmentPolicySnapshot;
}

export interface Passenger {
  type: PassengerType;
  fullName: string;
  dateOfBirth: string;
  documentNumber: string;
  extraBags: number;
  extraBaggageKg?: number;
  ticketNumber?: string | null;
}

/** POST /api/flight-bookings (summary, nothing reserved) */
export interface FlightBookingSummary {
  tripType: 'ONE_WAY' | 'ROUND_TRIP';
  segments: BookingSegment[];
  passengers: Passenger[];
  seats: number;
  fareTotal: number;
  baggageFee: number;
  totalPrice: number;
  currency: string;
}

export interface FlightBooking extends FlightBookingSummary {
  _id: string;
  userId: string;
  reference: string;
  status: BookingStatus;
  holdExpiresAt?: string;
  confirmedAt?: string;
  cancelledAt?: string;
  cancelledBy?: 'USER' | 'AIRLINE';
  refundId?: string;
  createdAt: string;
}

/** GET /api/flight-bookings/:id/cancellation-preview */
export interface CancellationPreview {
  reference: string;
  totalPaid: number;
  currency: string;
  refundPercent: number;
  refundAmount: number;
  daysBeforeDeparture: number;
  tierApplied?: RefundTier | null;
}

/** GET /api/flights/:id/bookings */
export interface FlightBookingsForFlight extends PageOf<{
  bookingId: string;
  reference: string;
  status: 'CONFIRMED' | 'CANCELLED';
  cabinClass: CabinClass;
  seats: number;
  passengers: { fullName: string; type: PassengerType; ticketNumber: string | null; extraBags: number }[];
}> {
  flight: { id: string; flightNumber: string; status: FlightStatus; departureTime: string };
  seatsRemaining: { cabinClass: CabinClass; totalSeats: number; seatsRemaining: number }[];
}

/* ---------------- admin ---------------- */

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'DEACTIVATED';

export interface Account {
  _id: string;
  email: string;
  name: string;
  role: 'USER' | 'ADMIN' | 'AIRLINE_MODERATOR' | 'HOTEL_MODERATOR';
  status: AccountStatus;
  createdAt: string;
  assignment?: { providerType: 'airline' | 'hotel'; providerId: string };
}

export interface Provider {
  _id: string;
  name: string;
  code?: string;
  cityName?: string;
  countryCode?: string;
  starRating?: number;
  isActive: boolean;
  moderatorId?: string;
  createdAt: string;
}

export interface AdminHotelBooking {
  _id: string;
  userId: string;
  reference: string;
  status: BookingStatus;
  totalPrice: number;
  currency: string;
  checkIn?: string;
  checkOut?: string;
  policySnapshot?: { hotel?: string };
  createdAt: string;
}

export interface ContentReport {
  _id: string;
  reporterId: string;
  targetType: 'post' | 'comment' | 'review' | 'itinerary';
  targetId: string;
  reason: string;
  details?: string;
  status: 'OPEN' | 'DISMISSED' | 'CONTENT_HIDDEN' | 'CONTENT_DELETED';
  resolvedAt?: string;
  createdAt: string;
}

export interface AuditEntry {
  _id: string;
  actorId: string;
  actorRole: string;
  action: string;
  targetType?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  ip?: string;
  createdAt: string;
}
