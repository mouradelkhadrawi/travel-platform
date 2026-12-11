# Travel Planning & Booking Platform

Software Project I — Winter 2026, German International University.
NestJS + MongoDB Atlas backend (Milestone 1), Next.js frontend (Milestone 2).

| Milestone | Scope | Deadline |
|---|---|---|
| 1 | Backend & REST API, evaluated through Swagger | **20 Nov 2026** |
| 2 | Next.js frontend + integration | **11 Dec 2026** |

## Team

TA: **Amr**

| Name | GIU ID | Responsibilities | Requirements |
|---|---|---|---|
| Mourad Elkhadrawi (team leader) | 16002563 | **M1:** project setup and architecture; accounts, authentication and admin; reference data; airlines and flights (search, booking, seat holds, e-tickets); Stripe payments and refunds; code reviews and merging. **M2:** shared Stripe payment page (flights and hotels); flight search, details and booking; my flight bookings (e-ticket, cancel with refund); airline moderator dashboard; admin dashboard; final review, integration and README | ACC-01..19, FLT-01..30, PAY-01..04, GEN-01, GEN-05..08, GEN-11..13 |
| Karim Mahmoud | 16009517 | **M1:** hotels and rooms (profile, availability, search); hotel reservations (holds, cancellation and refunds); reviews and ratings. **M2:** hotel search and hotel pages; hotel booking and payment; my hotel bookings (cancel, review); hotel moderator dashboard | HTL-01..24 |
| Mina Andrawes | 16003514 | **M1:** itineraries (days, activities, budgets with currency conversion, public search, cloning, hotel and flight search); blog and community backend (posts, comments, likes, search, author pages); content reports; whole-repository review fixes. **M2:** frontend foundation (layout, login and register, shared components, API helpers); itinerary pages; Milestone 2 plan | ITN-01..26, BLG-01..12, GEN-09, GEN-10 |
| Nada Adel Shawky | 16007138 | **M2:** blog listing and search; blog post pages (ISR); post editor with image uploads and tags; My Posts; author profiles. Committed the shared blog / profile / notifications work (PR #19) | BLG-01..12 (frontend) |
| Hamza Amin | 16008885 | **M2:** likes and comments; report button; notifications and unread count; account management and deactivation (worked on PR #19 together with Nada) | BLG (likes, comments), GEN-01, GEN-09, ACC-09, ACC-11, ACC-12 (frontend) |

## Repository layout

```
backend/            NestJS API (MVC: schemas = Model, controllers = Controller)
  data/             official reference CSVs (Countries, Cities, Airports, Attractions)
  src/
    common/         enums, guards, decorators, pipes, error filter, helpers
    database/       registers every Mongoose model (global)
    auth/ users/ admin/ audit/ notifications/ reference/
    airlines/ flights/ flight-bookings/
    hotels/ hotel-bookings/ payments/ itineraries/ blog/
    seed/           reference-data seeding script
frontend/           Next.js app (Milestone 2) - see frontend/README.md for every page and its rendering
docs/               TEAM_PLAN.md, MILESTONE2_PLAN.md, api/, requirements/ (official workbook, mock data)
AI_PROMPTS.txt      mandatory AI usage log
```

## Setup (every team member)

Requirements: Node.js 20 or newer, Git, access to the team's MongoDB Atlas cluster.

```bash
git clone <repo-url>
cd <repo>/backend
npm install
cp ../.env.example .env        # then fill in MONGODB_URI, JWT_SECRET, ADMIN_* (ask the team leader)
```

`backend/data/` already contains the **mock** CSVs from `Mock_Data.xlsx`; replace them with the official files when released (same columns). Then seed (re-running is safe):

```bash
npm run seed
npm run start:dev
```

* API: http://localhost:3000/api
* **Swagger UI: http://localhost:3000/api/docs**

### Frontend (second terminal, keep the backend running)

```bash
cd <repo>/frontend
npm install
cp .env.example .env.local     # BACKEND_URL=http://localhost:3000 and your Stripe pk_test_... key
npm run dev
```

* **Website: http://localhost:3001** (the frontend forwards `/api/*` and `/uploads/*` to the backend, so the
  browser only ever talks to one origin and the httpOnly cookies just work).
* Log in with the admin from `backend/.env`; you land on `/admin`. Create an airline or hotel there, then
  "Add moderator" with a temporary password. Moderators land on their dashboard after changing the password.
* Production build: `npm run build && npm start`.
* If the site says "The server is not reachable", the backend is not running (or `backend/.env` is missing).

### Using Swagger
1. `POST /api/auth/login` with the admin from `.env`, or register a user first (`acceptTerms: true`).
2. The server sets httpOnly **access** (15 min) and **refresh** cookies; the browser sends them automatically.
   On `401 Access token expired` call `POST /api/auth/refresh`. 30 minutes without requests ends the session.
3. Moderator: as admin `POST /api/airlines` → `POST /api/admin/moderators` with that `providerId` and a temporary
   password → log in as the moderator → `PATCH /api/auth/change-password` (required first).

### Payments (Stripe TEST mode)
Put your sandbox `sk_test_...` key in `STRIPE_SECRET_KEY`. In Swagger: hold a flight → `GET /bookings/flight/{id}/policies`
→ `POST .../accept-policies` → `POST /payments` (returns `clientSecret`). To complete a test payment without a frontend,
install the Stripe CLI (`brew install stripe/stripe-cli/stripe`, `stripe login`) and run
`stripe payment_intents confirm <pi_id> --payment-method pm_card_visa`, then `GET /payments/{paymentId}` → booking CONFIRMED.
Frontend (Milestone 2): put the matching **publishable** key (`pk_test_...`, same Stripe account) in
`frontend/.env.local` as `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`. Test cards: `4242 4242 4242 4242` succeeds,
`4000 0000 0000 0002` is declined (any future date, any CVC). The secret key never goes in the frontend.
Webhooks locally: `stripe listen --forward-to localhost:3000/api/payments/webhook` and copy the `whsec_...` into `.env`.

### Tests
`node test/smoke.mjs` runs 119 end-to-end checks against the running API. **Only use a local test database**
(it creates accounts and edits data). Needs `ADMIN_EMAIL=admin@travel.local` / `ADMIN_PASSWORD=Admin2345` and
`STRIPE_SECRET_KEY=sk_test_fake` (offline stand-in for Stripe).

## Architecture decisions (be ready to explain these in the evaluation)

| Topic | Decision | Why |
|---|---|---|
| Auth | Short access JWT + refresh token, both **httpOnly cookies** (ACC-19) | JS can't steal them via XSS |
| Sessions | One `Session` doc per login: hashed refresh token, `lastActivityAt`, `revokedAt` | Logout revokes server-side, 30-min idle timeout (ACC-06), suspension takes effect **immediately** |
| Temporary passwords | `mustChangePassword` checked by the global guard | ACC-07a/13: nothing else works until it's changed |
| Authorization | Global `JwtAuthGuard` + `RolesGuard`; routes opt **out** with `@Public()` | Forgetting a decorator locks a route instead of exposing it |
| Ownership | `assertOwner()` / `assertOwnsProvider()` in services | Backend enforces it, never just the frontend |
| Flight seats | Cabins **embedded** in Flight; hold = one atomic `findOneAndUpdate` with `availableSeats >= n` + `$inc` | Single-document atomicity: tested with 20 parallel requests for 5 seats → exactly 5 succeed |
| Booking lifecycle | Only GEN-11 transitions; every change is `findOneAndUpdate({_id, status: expected})` | Expiry job and payment webhook can never both win |
| Hold expiry | `@Cron` every minute: `PENDING_PAYMENT` past 10 min → `EXPIRED`, seats returned | FLT-22 |
| Duplicate flights | Unique index `{airline, flightNumber, departureLocalDate}` | FLT-03 enforced by the DB |
| Reference data | Seeded with the CSV keys (`iata_code`, `city_id`, `code`) as our keys | Evaluators use the same identifiers (spec 5.1) |
| Currency | One platform currency for bookings (PAY-04); FX conversion only for itinerary budgets | ITN-18 |
| Payments | Booking confirmed only after the **backend** sees `succeeded` from Stripe (webhook or re-check); all status changes conditional | PAY-01; duplicate webhooks, double clicks and late payments are all safe |
| Refunds | Percent from the tiers **snapshotted at booking time**; airline cancellation = 100% | PAY-03, FLT-09 |
| Uploads | File **bytes** checked (JPG/PNG signature), 5 MB, served from `/uploads` | GEN-08; the file extension and Content-Type are client-controlled |
| Hotel rooms | One `RoomNight` doc per (room, night) with a **unique index**, inserted inside a transaction | Overlapping bookings become impossible at DB level; multi-room = all-or-nothing |
| Time zones | DB stores **UTC only**; convert with each airport's IANA zone at input/output (luxon) | Spec 6.7 |
| Itineraries | Days/activities/budgets **embedded**; day dates **computed** from `startDate + order` | Reordering can never leave dates inconsistent |
| Prices in bookings | **Snapshots** (fare, policy) stored on the booking | Later price/policy edits don't change existing bookings |
| Likes | Unique index on `{postId, userId}` | "Like at most once" is guaranteed by the DB |
| Errors | One global filter → `{statusCode, error, message, details, path, timestamp}` | Consistent error responses |
| Validation | Global `ValidationPipe` with `whitelist` + `forbidNonWhitelisted` | e.g. a user can't send `role: "ADMIN"` on register |

## Rendering decisions (spec section 9 - be ready to justify these)

Next.js 16 App Router with **Cache Components**: anything that reads cookies or search parameters runs inside
`<Suspense>` and is rendered per request (dynamic SSR); public pages use `'use cache'` + `cacheLife('minutes')` (ISR).

| Pages | Strategy | Why |
|---|---|---|
| Published blog post, public author page, public itinerary | ISR (`'use cache'`, refreshed every few minutes) | Same for every visitor, read often, changes rarely |
| Blog list/search, itinerary search, flight search, hotel search, flight and hotel details | Dynamic SSR | Depend on the query and on live data (seats left, free rooms for the chosen dates) |
| My bookings, private itineraries, checkout | Dynamic SSR | Private, per user (cookies), must be fresh |
| Itinerary editor, blog editor, booking forms | Dynamic SSR + Client Components | Need browser interactivity |
| Likes, comments, report, notifications bell | Client Components | Interactive parts inside server-rendered pages |
| Admin and moderator dashboards | Dynamic SSR (+ client forms) | Private and always up to date |

## Implementation status (Milestone 2)

All mandatory requirements of the official workbook are implemented in the backend and the frontend.
The only endpoint still answering **501** is `HTL-26` (hotel moderator replies to reviews), which is a
**bonus** requirement. Known issue: in a production build, dynamic `[id]` pages sometimes log React error #418
in the browser console; it also happens on an empty test page, so it comes from Next.js itself and the pages work normally.

## Git workflow

`main` (releases) ← `develop` (integration) ← `feature/<REQ-ID>-<desc>` branches. Pull requests into `develop`, reviewed by the team leader. Conventional commits: `feat(flights): add round-trip search (FLT-11)`.
