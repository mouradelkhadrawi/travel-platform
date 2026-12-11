import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ItineraryTabs } from '@/components/itineraries/ItineraryTabs';
import { ServerError } from '@/components/ServerError';
import { Alert } from '@/components/ui';
import { date, label, money } from '@/lib/format';
import { getCurrencies } from '@/lib/reference';
import { serverFetch } from '@/lib/server';
import type { BudgetSummary } from '@/lib/types';

/** ITN-15..19 budget summary - dynamic SSR, converted to the chosen currency. */
export const metadata: Metadata = { title: 'Budget summary', robots: { index: false } };

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };
const CATS = ['FOOD', 'ACCOMMODATION', 'IN_CITY_TRANSPORT', 'ACTIVITIES', 'INTERCITY_TRANSPORT'] as const;

export default function BudgetPage(props: Props) {
  return (
    <Suspense fallback={<div className="skeleton" />}>
      <Summary {...props} />
    </Suspense>
  );
}

async function Summary({ params, searchParams }: Props) {
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const currency = typeof sp.currency === 'string' && /^[A-Za-z]{3}$/.test(sp.currency) ? sp.currency.toUpperCase() : undefined;
  const [res, currencies] = await Promise.all([
    serverFetch<BudgetSummary>(`/api/itineraries/${encodeURIComponent(id)}/budget-summary${currency ? `?currency=${currency}` : ''}`),
    getCurrencies().catch(() => []),
  ]);
  // 400 with a chosen currency = unsupported currency -> show the message next to the picker; 503 = no rates at all
  if (!res.ok && res.status !== 503 && !(res.status === 400 && currency))
    return <ServerError status={res.status === 400 ? 404 : res.status} message={res.message} />;

  const s = res.ok ? res.data : null;
  return (
    <>
      <ItineraryTabs id={id} title={s ? `${s.title} – budget` : 'Budget summary'} active="/budget" />
      <form method="get" className="row" style={{ marginBottom: '1rem' }}>
        <label htmlFor="currency">Show in</label>
        <select id="currency" name="currency" defaultValue={s?.currency ?? currency} style={{ width: 'auto' }}>
          {currencies.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button className="btn btn-sm">Convert</button>
      </form>
      {!s ? (
        <Alert>{!res.ok && res.message}</Alert>
      ) : (
        <div className="stack">
          {s.stale && <Alert kind="info">{s.note ?? 'Live exchange rates are unavailable, so the last saved rates were used.'}</Alert>}
          <div className="card">
            <h2 style={{ margin: 0 }}>Total: {money(s.total, s.currency)}</h2>
            {s.rateDate && <p className="muted small">Exchange rates from {s.rateDate}</p>}
          </div>
          <section className="card">
            <h3>By category</h3>
            <div className="table-wrap">
              <table>
                <tbody>
                  {CATS.map((c) => (
                    <tr key={c}>
                      <td>{label(c)}</td>
                      <td>{money(s.byCategory[c] ?? 0, s.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
          {s.cityGroups.length > 0 && (
            <section className="card">
              <h3>By city</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>City</th>
                      <th>Days</th>
                      <th>Dates</th>
                      <th>Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.cityGroups.map((g) => (
                      <tr key={g.groupIndex}>
                        <td>{g.cityName}</td>
                        <td>
                          {g.firstDay}
                          {g.lastDay > g.firstDay ? `–${g.lastDay}` : ''}
                        </td>
                        <td>
                          {date(g.startDate)} – {date(g.endDate)}
                        </td>
                        <td>{money(g.budgetSubtotal, s.currency)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <section className="card">
            <h3>By day</h3>
            {s.byDay.length === 0 ? (
              <p className="muted">No days yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th>Date</th>
                      <th>City</th>
                      {CATS.map((c) => (
                        <th key={c}>{label(c)}</th>
                      ))}
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.byDay.map((d) => (
                      <tr key={d.dayId}>
                        <td>{d.dayNumber}</td>
                        <td>{date(d.date)}</td>
                        <td>{d.cityName}</td>
                        {CATS.map((c) => (
                          <td key={c}>{money(d.byCategory[c] ?? 0, s.currency)}</td>
                        ))}
                        <td>
                          <strong>{money(d.total, s.currency)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </>
  );
}
