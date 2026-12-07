# Milestone 2 plan – Frontend (due 11 Dec 2026)

The backend from Milestone 1 already does all the work. **Milestone 2 = the Next.js pages for it**,
following the rendering table in spec section 9, plus the frontend-only rules (ACC-10, ACC-19,
GEN-01..04, GEN-14..17). The API is documented at http://localhost:3000/api/docs (Swagger).

## Order of work

1. **Mina first** – frontend foundation + itineraries (PR `feature/M2-frontend-foundation-itineraries`).
   Everyone else **starts from `develop` after that PR is merged**, so we all share the same
   setup, styles, API helpers and login.
2. Hamza, Karim and Mourad then work **in parallel**, each on their own branch.
3. Mourad builds the **payment component first** (day 1) because Karim needs it for hotel bookings.
4. Last day: Mourad merges everything, runs the full flow, updates the root README, `develop` → `main`.

## Rules for everyone

- Branch from `develop`: `feature/M2-<your-part>`; open the PR **into `develop`**; Mourad reviews.
- Read `frontend/README.md` first (10 minutes). Use `apiFetch` / `serverFetch` / `publicFetch`,
  `useAuth()`, `<ServerError/>`, and the shared classes/components – no new styling systems, no tokens in
  `localStorage` (ACC-19).
- Rendering per spec section 9 – dynamic SSR = inside `<Suspense>`; ISR = `'use cache'` + `cacheLife`.
- Every form: field errors (GEN-02). Every delete/cancel: `<ConfirmButton>` (GEN-03). Every list:
  `<EmptyState>` (GEN-04) and `<Pagination>` with 10 per page (GEN-05). Loading/success/error
  feedback (GEN-16). Works on a phone width (GEN-16/17).
- Private pages: on a 401 send the user to `/login?next=<page>` (`<ServerError>` does this).
- Before the PR: `npm run lint && npm run build` must pass.
- Add your own entry at the end of `AI_PROMPTS.txt` (don't edit anyone else's).

## Mina – foundation + itineraries ✅ (done first)

- Next.js 16 app, `/api` proxy to the backend, API helpers, auth context, nav per role, design system,
  shared components (empty state, field errors, confirm, pagination, spinner, print).
- Login / register / logout / change password (incl. forced change after a temporary password),
  redirect back after login (ACC-10).
- Itineraries: public search (dynamic SSR), public detail (ISR, SEO, copy, print – ITN-20/21/28),
  my list + create, editor (days, reorder, activities, photos, budgets, transport – ITN-01..14),
  budget summary with currency conversion (ITN-15..19), hotels and flights from an itinerary (ITN-25/26).

## Hamza – blog, community, notifications, profile

| Page | Rendering | Requirements |
| --- | --- | --- |
| `/blog` list + search (title/tags/author) + tag filter | dynamic SSR | BLG-02, BLG-09 |
| `/blog/[id]` post page (title, author, date, body, tags, images) + SEO | **ISR** | BLG-02 |
| Likes and comments on the post (add/edit/delete own comment) | client | BLG-05, BLG-06, BLG-07 |
| `/blog/new`, `/blog/[id]/edit` editor (draft/publish, up to 5 tags, up to 5 images) | SSR + client | BLG-01, BLG-04, BLG-08, BLG-10 |
| `/blog/mine` my posts incl. drafts | dynamic SSR | BLG-03 |
| `/tags/[tag]` | dynamic SSR | BLG-08 |
| `/authors/[id]` author page (posts + public itineraries) | **ISR** | BLG-12 |
| Report button (post, comment, review, itinerary) – reusable component | client | GEN-09 |
| Notification bell in the nav (unread count) + `/notifications` list + mark as read | client / dynamic SSR | GEN-01 |
| `/account` profile: name, phone, preferred currency; deactivate account with confirmation | dynamic SSR + client | ACC-09, ACC-12 |

APIs: `/api/posts`, `/api/posts/mine`, `/api/posts/:id`, `/api/posts/:id/comments`, `/api/comments/:id`,
`/api/posts/:id/like`, `/api/posts/:id/images`, `/api/tags/:tag/posts`, `/api/authors/:id`, `/api/reports`,
`/api/notifications`, `/api/users/me`.

## Karim – hotels (user side + hotel moderator)

| Page | Rendering | Requirements |
| --- | --- | --- |
| `/hotels` search (city, dates, guests, rooms, price/rating filters, sort) | dynamic SSR | HTL-11, HTL-12 |
| `/hotels/[id]` details, photos, amenities, policies, available rooms for the dates, reviews | dynamic SSR | HTL-12, HTL-15, HTL-24 |
| Book rooms → summary → pay (Mourad's payment component) | SSR + client | HTL-15..18, PAY-01, PAY-02 |
| `/my/bookings` hotel tab: Upcoming / Past / Cancelled | dynamic SSR | HTL-20 |
| Cancel reservation with refund preview + confirm | client | HTL-21, PAY-03, GEN-03 |
| Rate & review a completed stay | client | HTL-23 |
| `/moderator/hotel` dashboard: profile, photos, policies, rooms, availability / block dates, calendar | dynamic SSR + client | HTL-01..10 |
| `/moderator/hotel/reservations` | dynamic SSR | HTL-22 |

The itinerary "Find hotels" page already links to `/hotels/[id]?checkIn=&checkOut=&guests=&rooms=` – please read those query params.

## Mourad (team leader) – flights, payments, admin, final integration

| Page | Rendering | Requirements |
| --- | --- | --- |
| **Shared payment component** (Stripe Elements, test mode) + policy acceptance – build first | client | PAY-01, PAY-02, PAY-04 |
| `/flights` search (one-way/round trip, passengers, cabin, filters, sort; local times) | dynamic SSR | FLT-11, FLT-12, GEN-06 |
| `/flights/[id]` details (cabins, baggage, policies) | dynamic SSR | FLT-17 |
| Booking: passengers, extra bags, summary, hold, pay | SSR + client | FLT-19, FLT-21..23 |
| `/my/bookings` flight tab: Upcoming / Past / Cancelled, e-ticket, cancel with refund preview | dynamic SSR + client | FLT-25, FLT-26, PAY-03 |
| `/moderator/airline` dashboard: airline profile/logo, policies, flights, cabins, cancel flight, bookings per flight | dynamic SSR + client | FLT-01..09, FLT-29, FLT-30 |
| `/admin`: accounts (search, suspend/reactivate), create moderators, reset password, providers, all bookings, reports/moderation, audit log | dynamic SSR + client | ACC-07a, ACC-13..17, GEN-07, GEN-10 |
| Final: merge all PRs, run the full flow, update root README, `develop` → `main` | – | – |

The itinerary "Find flights" page already links to `/flights/[id]?adults=&children=&infants=` – please read those query params.

## Submission checklist (11 Dec)

- [ ] All PRs merged into `develop`; `npm run build` passes in `backend/` and `frontend/`
- [ ] Full flow tested: register → plan trip → book hotel → book flight → pay (Stripe test card 4242 4242 4242 4242) → cancel → refund notification
- [ ] Each member has an `AI_PROMPTS.txt` entry for their Milestone 2 work
- [ ] Root README explains how to run backend + frontend
- [ ] `develop` merged into `main`
