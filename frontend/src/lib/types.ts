/** Shapes returned by the NestJS backend (only the fields the UI uses). */

export type Role = 'USER' | 'ADMIN' | 'AIRLINE_MODERATOR' | 'HOTEL_MODERATOR';

export interface User {
  _id: string;
  name: string;
  email: string;
  role: Role;
  status?: string;
  preferredCurrency?: string;
  createdAt?: string;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  message?: string;
}

export type BudgetCategory = 'FOOD' | 'ACCOMMODATION' | 'IN_CITY_TRANSPORT' | 'ACTIVITIES';
export const BUDGET_CATEGORIES: BudgetCategory[] = ['FOOD', 'ACCOMMODATION', 'IN_CITY_TRANSPORT', 'ACTIVITIES'];
export const TRANSPORT_MODES = ['FLIGHT', 'TRAIN', 'BUS', 'CAR', 'FERRY', 'OTHER'] as const;

export interface Activity {
  _id: string;
  name: string;
  description?: string;
  time?: string;
  cost?: number;
  costCurrency?: string;
  images: { _id: string; url: string }[];
}

export interface BudgetEntry {
  _id: string;
  category: BudgetCategory;
  amount: number;
  currency: string;
  description?: string;
}

export interface ItineraryDay {
  _id: string;
  order: number;
  date: string;
  cityId: string;
  cityName: string;
  notes?: string;
  activities: Activity[];
  budgets: BudgetEntry[];
  dayTotal: number | null;
}

export interface TransportCost {
  _id: string;
  mode: string;
  fromCityId: string;
  toCityId: string;
  fromCityName?: string;
  toCityName?: string;
  amount: number;
  currency: string;
  dayId: string;
}

export interface CityGroup {
  groupIndex: number;
  cityId: string;
  cityName: string;
  firstDay: number;
  lastDay: number;
  startDate: string;
  endDate: string;
  dayCount: number;
  budgetSubtotal: number | null;
}

export interface Itinerary {
  _id: string;
  title: string;
  countries: string[];
  startDate: string;
  endDate: string | null;
  dayCount: number;
  visibility: 'PUBLIC' | 'PRIVATE';
  days: ItineraryDay[];
  transportCosts: TransportCost[];
  cityGroups: CityGroup[];
  budgetCurrency: string;
  budgetTotal: number | null;
  rateDate?: string;
  ratesStale?: boolean;
  budgetError?: string;
  cloneCount: number;
  clonedFrom?: { itineraryId: string; authorId: string; authorName: string; title: string; clonedAt: string };
  author?: { id: string; name: string };
  readOnly?: boolean;
  updatedAt?: string;
}

export interface ItinerarySummary {
  _id: string;
  title: string;
  countries: string[];
  startDate: string;
  endDate?: string | null;
  dayCount: number;
  visibility?: 'PUBLIC' | 'PRIVATE';
  cloneCount?: number;
  updatedAt?: string;
  cities?: string[];
  author?: { id: string; name: string };
}

export interface BudgetSummary {
  itineraryId: string;
  title: string;
  currency: string;
  rateDate?: string;
  stale?: boolean;
  total: number;
  byCategory: Record<BudgetCategory | 'INTERCITY_TRANSPORT', number>;
  byDay: { dayId: string; dayNumber: number; date: string; cityName: string; total: number; byCategory: Record<string, number> }[];
  cityGroups: CityGroup[];
  note?: string;
}

export interface City {
  cityId: string;
  name: string;
  countryCode: string;
}

export interface Country {
  code: string;
  name: string;
  currency: string;
}

/* ---------- Payments (PAY-01/02/03) - shared by flights (Mourad) and hotels (Karim) ---------- */

export type BookingType = 'flight' | 'hotel';

/** FLT-09 / HTL-10: refund % when cancelling at least `minDaysBefore` days before departure / check-in. */
export interface RefundTier {
  minDaysBefore: number;
  refundPercent: number;
}

export interface FlightPolicyLeg {
  flightNumber: string;
  route: string;
  airline?: string;
  policyVersion?: number;
  cancellationTiers?: RefundTier[];
  freeBaggage?: { bags: number; maxKgPerBag: number };
  extraBaggage?: { pricePerBag: number; maxExtraBagsPerPassenger: number } | null;
}

/** Policy snapshot of a booking: flights have `legs`, hotels have hotel / check-in / tiers. */
export interface BookingPolicySnapshot {
  legs?: FlightPolicyLeg[];
  note?: string;
  hotel?: string;
  checkInTime?: string;
  checkOutTime?: string;
  cancellationTiers?: RefundTier[];
}

/** GET /api/bookings/:type/:id/policies */
export interface BookingPolicies {
  bookingType: BookingType;
  bookingId: string;
  reference: string;
  status: string;
  totalPrice: number;
  currency: string;
  holdExpiresAt?: string;
  policies: BookingPolicySnapshot;
  accepted: { acceptedAt: string } | null;
}

/** POST /api/payments */
export interface PaymentStart {
  paymentId: string;
  status: PaymentStatus;
  amount: number;
  currency: string;
  clientSecret: string | null;
}

export type PaymentStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED' | 'CANCELLED';

/** GET /api/payments/:id */
export interface Payment {
  _id: string;
  bookingType: BookingType;
  bookingId: string;
  amount: number;
  currency: string;
  status: PaymentStatus;
  failureReason?: string;
  paidAt?: string;
}
