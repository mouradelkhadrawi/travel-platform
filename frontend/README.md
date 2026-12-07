# Frontend – Next.js 16 (Milestone 2)

## Run it

1. Start the backend first (see `../backend/README.md`) – it runs on http://localhost:3000.
2. Then:

```bash
cd frontend
npm install
cp .env.example .env.local   # only needed if the backend is NOT on http://localhost:3000
npm run dev                  # http://localhost:3001
```

Production check: `npm run build && npm start`. Lint: `npm run lint`.

> Next.js 16 is newer than most tutorials. Read `AGENTS.md` and the docs in
> `node_modules/next/dist/docs/` before using an API you are not sure about.

## How it talks to the backend (please keep this)

- The browser only calls **`/api/...`** on the frontend's own address. `next.config.ts` forwards
  `/api/*` and `/uploads/*` to the backend. So the backend's **httpOnly cookies just work**, and we
  never store tokens in JavaScript (ACC-19).
- **Client components**: `apiFetch()` from `src/lib/api.ts`. It sends cookies, refreshes the session
  once on a 401, and throws `ApiError` (`err.text` for the alert, `err.fieldErrors()` for field errors).
- **Server components**: `serverFetch()` (logged-in, forwards cookies) or `publicFetch()` (anonymous,
  safe inside `'use cache'`) from `src/lib/server.ts`. They return `{ ok, data }` or `{ ok:false, status, message }`.
  For private pages render `<ServerError status message />` when `ok` is false: a 401 refreshes the
  session or sends the user to `/login?next=<page>` (ACC-10), a 404 shows the not-found page.
- Who is logged in (client side): `const { user } = useAuth()` (`src/components/AuthProvider.tsx`).
- Seeded lists (countries, cities, airports, currencies): `src/lib/reference.ts` (cached for hours).

## Rendering rules (spec section 9) with Cache Components

`cacheComponents` is on, so:

- Anything that reads `cookies()`, `searchParams` or `params` must be **inside `<Suspense>`** –
  that makes it **dynamic SSR** (see `src/app/my/itineraries/page.tsx`).
- **ISR** = fetch anonymously in a function with `'use cache'` + `cacheLife('minutes')`
  (see `src/app/itineraries/[id]/page.tsx`). Never call `cookies()` inside `'use cache'`.
- Likes, comments, editors, buttons = **client components** (`'use client'`).
- Public pages export `metadata` / `generateMetadata` for SEO.

## Shared building blocks

| What | Where |
| --- | --- |
| Styles (buttons, cards, forms, tables, badges, alerts, tabs) | `src/app/globals.css` – reuse the classes, don't add new colours |
| Empty state, field error, alert, confirm button (GEN-03), spinner, print button | `src/components/ui.tsx` |
| Pagination (keeps the other query params) | `src/components/Pagination.tsx` |
| Navigation links per role | `src/components/NavBar.tsx` – add your pages here |
| Backend response types | `src/lib/types.ts` – add yours |
| Money / date formatting | `src/lib/format.ts` |

## Pages

| URL | What | Rendering | Owner |
| --- | --- | --- | --- |
| `/login`, `/register`, `/account/password` | auth, ACC-10 redirect back | static + client | Mina |
| `/itineraries` | public itinerary search | dynamic SSR | Mina |
| `/itineraries/[id]` | public itinerary + copy + print | ISR | Mina |
| `/my/itineraries` | my itineraries + create | dynamic SSR | Mina |
| `/my/itineraries/[id]` | itinerary editor (days, activities, photos, budget, transport) | SSR + client | Mina |
| `/my/itineraries/[id]/budget` | budget summary in any currency | dynamic SSR | Mina |
| `/my/itineraries/[id]/hotels`, `/flights` | search from the itinerary | dynamic SSR | Mina |
| `/blog`, `/blog/[id]`, `/blog/mine`, `/blog/new`, `/tags/[tag]`, `/authors/[id]`, `/account`, notifications | blog, profile, notifications | see `docs/MILESTONE2_PLAN.md` | Hamza |
| `/hotels/...`, `/my/bookings` (hotels), `/moderator/hotel/...` | hotels | see plan | Karim |
| `/flights` | flight search, one way / round trip (pick outbound, then return) | dynamic SSR | Mourad |
| `/flights/[id]` | flight details: local times, cabins, seats left, policies | dynamic SSR | Mourad |
| `/flights/book` | passengers + extra bags -> price summary -> hold seats | SSR + client | Mourad |
| `/checkout/[flight\|hotel]/[id]` | **shared payment step**: policies + accept, 10-min hold timer, Stripe card form | SSR + client | Mourad |
| `/my/bookings` | redirects to `/my/bookings/flights` | static | Mourad |
| `/my/bookings/flights`, `/my/bookings/flights/[id]` | Upcoming / Past / Cancelled, e-ticket PDF, cancel with refund preview | dynamic SSR + client | Mourad |
| `/my/bookings/hotels`, `/my/bookings/hotels/[id]` | hotel tab (use `<BookingTabs active="hotels" />`) | dynamic SSR | Karim |
| `/moderator/airline` (+ `/policies`, `/profile`, `/flights/[id]`) | flights, create flight, cabins, cancel flight, bookings + CSV, policies, logo | SSR + client | Mourad |
| `/admin` (+ `/providers`, `/bookings`, `/reports`, `/audit`) | accounts, airlines & hotels + their moderators, all bookings, reports, audit log | SSR + client | Mourad |

## Payments, flights and admin – notes for teammates (Mourad)

- **Paying for a hotel booking (Karim):** after `POST /api/hotel-bookings/hold` succeeds, just
  `router.push(\`/checkout/hotel/${booking._id}\`)`. After a verified payment the user lands on
  `/my/bookings/hotels/<id>?paid=1` - show a "booking confirmed" message there when `paid` is set.
- **Showing policies:** `components/payment/PolicySummary.tsx` (`PolicySummary`, `TiersText`) renders a
  booking's policy snapshot / refund tiers in plain words.
- **My bookings tabs:** `components/bookings/BookingTabs.tsx` has `BookingTabs` (Flights | Hotels) and
  `GroupTabs` (Upcoming / Past / Cancelled).
- **Dashboard forms:** `components/dashboard/useSubmit.ts` (busy / error / success / field errors + refresh)
  and `DashTabs.tsx`.
- **Types** for flights and admin live in `lib/flight-types.ts` (separate from `lib/types.ts` to avoid
  merge conflicts). Flight times are shown with `localTime()` / `localDay()` from `lib/flight-format.ts`,
  which read the airport's wall-clock time straight from the backend string (no browser time zones).
- **Stripe:** put the test **publishable** key in `frontend/.env.local` as
  `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_test_...`. Test card 4242 4242 4242 4242 (any future date,
  any CVC); 4000 0000 0000 0002 is declined. The secret key only goes in `backend/.env`.
- **Known warning:** in a production build, pages with a dynamic `[id]` segment sometimes log React
  error #418 (hydration) in the browser console. It also happens on an empty test page that only
  prints its id, on Next.js 16.5.0 and 16.5.1, so it comes from Next.js with Cache Components, not our
  code. React recovers by itself and the pages work normally.
