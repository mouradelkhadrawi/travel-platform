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
| `/flights/...`, `/my/bookings` (flights), payment, `/moderator/airline/...`, `/admin/...` | flights, payments, admin | see plan | Mourad |
