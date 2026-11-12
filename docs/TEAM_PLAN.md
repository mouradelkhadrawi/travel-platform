# Milestone 1 plan — backend due 20 Nov 2026

Source of truth: `docs/requirements/SP1_Requirements.xlsx` (Mandatory + Bonus sheets).
Run `node test/smoke.mjs` (backend/) against a **local test DB** after big changes — 69 checks.

## Done and tested (10 Nov)

| Area | Requirements |
|---|---|
| Register with consent, password rule (8+, letter + digit), unique email | ACC-01 |
| Login with generic error, "account suspended" message, 5 failures → 15 min lockout | ACC-04, ACC-05 |
| httpOnly access + refresh cookies, refresh rotation, logout revokes server-side, 30-min idle timeout, `/auth/me` | ACC-06, ACC-19 |
| Change password; temporary passwords force a change before anything else | ACC-07a, ACC-08 |
| Profile: name, phone, preferred currency (validated against supported list) | ACC-09 |
| Self-deactivation, blocked while upcoming confirmed bookings exist | ACC-12 (hiding posts/itineraries: see F, E) |
| Admin: seeded admin, create airline, create moderator linked to exactly one provider, list/search/filter accounts, suspend/reactivate (immediate logout + notification), admin password reset | ACC-13–16, ACC-18 |
| Admin: deactivate/reactivate provider (hidden from search, notifications), all bookings filtered by type/status/date range, reports, delete content, audit log | ACC-15, ACC-17, GEN-07, GEN-09/10 (admin side) |
| Reference data seed (official CSV format, validated), airports/cities/countries/currencies endpoints | FLT-02, GEN-12 |
| Airline profile edit, logo upload, extra-baggage policy, cancellation tiers (days, unique) | FLT-01, FLT-08, FLT-09 |
| Image upload rule: JPG/PNG checked by file bytes, 5 MB, served by URL (`common/uploads.ts`) | GEN-08 |
| Create flight: local → UTC, all FLT-03 rejections, cabins (fixed set, seats, price, baggage) | FLT-03, FLT-04 |
| Flight details: local times, seats remaining, baggage, cancellation policy | FLT-17, GEN-06 |
| Search: one-way/round-trip, passenger types, optional cabin, price range, sort, "no flights found" | FLT-11, FLT-12, FLT-15 |
| Booking summary: passenger types checked against DOB, ≥1 adult, infants ≤ adults, infant 10% no seat, extra baggage | FLT-19, FLT-21 |
| Hold: atomic seats (race-tested 20→5), Pending Payment 10 min, auto-expiry + notification | FLT-22, GEN-11 |
| Scheduled → Departed cron; Confirmed → Completed cron | FLT-30, GEN-11 |
| My bookings grouped Upcoming/Past/Cancelled; details for owner/admin/that airline's moderator | FLT-25, ACC-11 |
| In-app notifications (list, unread count, mark read) | GEN-01 |
| Validation + consistent errors (`details` lists the fields), page size 10 | GEN-02, GEN-05, GEN-13 |
| FX rates: daily DB cache, last-cached fallback, rate date | ITN-18 (service only) |
| **All** schemas updated to the workbook rules | §5 |
| **Payments (12 Nov):** policies + acceptance with timestamp, Stripe PaymentIntent, webhook + server-side verification, retry after failure, confirmation, ticket numbers, PaymentIntent cancelled on expiry, late payment auto-refunded | PAY-01, PAY-02, FLT-23 (tickets) |
| **Refunds (12 Nov):** refund service with statuses, user cancellation with preview + tier refund, airline flight cancellation with 100% refunds and notifications | PAY-03, FLT-26, FLT-06, FLT-09 |

## Remaining — suggested split

Each person: `feature/<REQ-ID>-...` branches, PRs into `develop`. Every stub answers 501 and has hints in the code.

### A. Flights completion — `flights.service.ts`, `flight-bookings.service.ts`
FLT-05 (edit times/prices/seats + notify), FLT-23 (PDF e-ticket only — ticket numbers already issued), FLT-29 (bookings per flight + CSV).

### B. Hotels — `hotels/hotels.module.ts`
HTL-01–06, 08–12, 15, 24. Copy the airline pattern (admin creates, moderator edits).

### C. Hotel reservations + reviews — `hotel-bookings/hotel-bookings.module.ts`
HTL-16, 17, 18 (transaction recipe in the file), 20, 21, 22, 23 + expiry/complete crons.
Payment confirmation already works for hotel bookings; copy `FlightBookingsService.cancel()` for HTL-21.

### D. Payments — ✅ DONE
Hotel reservations (C) plug in as described at the top of `hotel-bookings.module.ts`. Whoever had D can take FLT-05/29 from A or help B/C.

### E. Itineraries — `itineraries/itineraries.module.ts`
ITN-01, 03, 05, 07, 08, 09, 10, 12, 14, 16, 18, 20, 21, 25, 26. Hide itineraries of deactivated users (ACC-12).

### F. Blog & community — `blog/blog.module.ts`
BLG-01–10, 12; GEN-09 report endpoint; "Deleted user" for deactivated authors (ACC-12).

### Frontend-only (Milestone 2)
ACC-10, GEN-02/03/04, GEN-14–17 and the Next.js rendering table in the project PDF.

## Decisions we made where the workbook is silent (be ready to justify)
- **Extra baggage fee is charged per flight leg** (round trip = twice). FLT-19 doesn't say; per-leg matches how airlines price bags.
- **Round trips may combine two airlines**; cancellation uses the outbound segment's tiers (FLT-12a).
- **Passenger type is checked against age on the outbound departure date.**
- **Logout ends only the current device's session**; password change ends the *other* sessions; suspension, deactivation and admin reset end all.
- Expired holds don't appear in the Upcoming/Past/Cancelled groups.

## Day-by-day
| Date | Goal |
|---|---|
| 10–11 Nov | Everyone runs the backend against Atlas, seeds, reads their module's notes |
| 12–15 Nov | Core endpoints per workstream; PRs into `develop` daily |
| 16–17 Nov | Payments wired into flight + hotel bookings; cancellations/refunds |
| 18 Nov | Walk through every role in Swagger; fix bugs |
| 19 Nov | Freeze; README + AI_PROMPTS.txt updated; merge `develop → main` |
| 20 Nov | Submit |
