// Shared enums used across modules.
// Values are stored as strings in MongoDB so they stay readable in Atlas.

export enum Role {
  USER = 'USER',
  ADMIN = 'ADMIN',
  AIRLINE_MODERATOR = 'AIRLINE_MODERATOR',
  HOTEL_MODERATOR = 'HOTEL_MODERATOR',
}

export enum AccountStatus {
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED', // set by admin (ACC-15/16)
  DEACTIVATED = 'DEACTIVATED', // user deactivated own account (ACC-12)
}

export enum ProviderType {
  AIRLINE = 'airline',
  HOTEL = 'hotel',
}

/** FLT-04: fixed set, each at most once per flight. */
export enum CabinClass {
  ECONOMY = 'ECONOMY',
  PREMIUM_ECONOMY = 'PREMIUM_ECONOMY',
  BUSINESS = 'BUSINESS',
  FIRST = 'FIRST',
}

/** FLT-12: adult 12+, child 2-11 (both pay the fare and take a seat), infant <2 (10% of fare, no seat). */
export enum PassengerType {
  ADULT = 'ADULT',
  CHILD = 'CHILD',
  INFANT = 'INFANT',
}

/** FLT-30: only SCHEDULED flights are searchable, editable or bookable. A cron job sets DEPARTED. */
export enum FlightStatus {
  SCHEDULED = 'SCHEDULED',
  CANCELLED = 'CANCELLED',
  DEPARTED = 'DEPARTED',
}

/**
 * GEN-11 lifecycle - these are the ONLY allowed transitions:
 *   PENDING_PAYMENT -> CONFIRMED -> COMPLETED
 *   PENDING_PAYMENT -> EXPIRED          (10-minute hold ran out, inventory released)
 *   CONFIRMED       -> CANCELLED        (user or provider cancellation)
 * Always change status with findOneAndUpdate({ _id, status: <expected> }, ...) so two
 * processes can never both make a transition.
 */
export enum BookingStatus {
  PENDING_PAYMENT = 'PENDING_PAYMENT',
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  EXPIRED = 'EXPIRED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentStatus {
  PENDING = 'PENDING',
  SUCCEEDED = 'SUCCEEDED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED', // PAY-01: PaymentIntent cancelled when the hold expires
}

/** PAY-03 statuses shown on the booking details. */
export enum RefundStatus {
  PENDING = 'PENDING',
  REFUNDED = 'REFUNDED',
  FAILED = 'FAILED',
}

/** ITN-14 */
export enum BudgetCategory {
  FOOD = 'FOOD',
  ACCOMMODATION = 'ACCOMMODATION',
  IN_CITY_TRANSPORT = 'IN_CITY_TRANSPORT',
  ACTIVITIES = 'ACTIVITIES',
}

export enum Visibility {
  PUBLIC = 'PUBLIC',
  PRIVATE = 'PRIVATE',
}

export enum PostStatus {
  DRAFT = 'DRAFT',
  PUBLISHED = 'PUBLISHED',
}

export enum ReportStatus {
  OPEN = 'OPEN',
  DISMISSED = 'DISMISSED',
  CONTENT_HIDDEN = 'CONTENT_HIDDEN',
  CONTENT_DELETED = 'CONTENT_DELETED',
}

export enum ReportableType {
  POST = 'post',
  COMMENT = 'comment',
  REVIEW = 'review',
  ITINERARY = 'itinerary',
}
