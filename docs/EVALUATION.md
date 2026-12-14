# Final evaluation: seed data

The evaluation seed creates every row of the **Seed List** sheet in
`SP1_Final_Evaluation_Student_Pack.xlsx`. Dates are relative to the evaluation day **D**.

Only **one** person runs it, on the team's shared database. Every laptop then sees the same data.

## Before you start (backend/.env)

| Setting | Value |
| --- | --- |
| `MONGODB_URI` | the team's Atlas database |
| `STRIPE_SECRET_KEY` | the team's real `sk_test_...` key (bookings are paid with real Stripe **test** payments) |
| `PLATFORM_CURRENCY` | `EGP` |
| `FXRATES_API_KEY` | the real key, so the exchange rates get cached |

**Every laptop** also needs `NEXT_PUBLIC_PLATFORM_CURRENCY=EGP` in `frontend/.env.local` (then restart the
frontend). Without it, prices stored in EGP are shown with a $ sign and "(USD)" labels.

`backend/data/` holds the official reference data (from `docs/requirements/Mock_Data.xlsx`).

## Commands (run inside `backend/`)

| When | Command | What it does |
| --- | --- | --- |
| Once | `npm run seed` | Loads countries, cities, airports and attractions with their original IDs |
| The day before | `npm run seed:eval -- --date 2026-12-15 --yes` | **Wipes** users, bookings, flights, hotels, itineraries, posts and reports, then creates all the evaluation data. Takes about 1–2 minutes with real Stripe. |
| About 10 min before the slot | `npm run seed:eval:reapply -- --date 2026-12-15` | Re-creates the time-sensitive rows: U4 locked for 15 minutes, the S1 idle session (30 minutes) and the HOLD-F5 10-minute hold |
| On every other laptop | `npm run seed:eval:files` | Copies the seed images into that laptop's `uploads/` folder, so the pictures show |
| To reset after the evaluation | run `seed:eval` again | Restores the data exactly as it was |

Replace `2026-12-15` with the real evaluation date.

## Output

- `backend/eval/output/EVAL_INFO.md` lists every account email and password (for the evaluator), booking references, IDs and flight times.
- `backend/eval/output/S1_COOKIES.txt` holds the cookies of the S1 idle session.
- `backend/eval/ta-files/` holds the test files (valid.jpg, valid.png, doc.pdf, big.jpg > 5 MB, image-1..6.jpg, airline-logo.png, hotel-photo.jpg).

All seeded accounts use the password `Eval2026!`. The admin uses `ADMIN_EMAIL` / `ADMIN_PASSWORD` from `.env`.

## On the day

- Keep `stripe listen --forward-to localhost:3000/api/payments/webhook` running.
- Keep the Stripe test dashboard open.
- Never cancel FB1 or HB2.
