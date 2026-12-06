/* eslint-disable @next/next/no-img-element */
import { date, label, money } from '@/lib/format';
import type { Itinerary } from '@/lib/types';

/** Read-only day-by-day view (ITN-21) - used by the public detail page. */
export function ItineraryView({ it }: { it: Itinerary }) {
  const cur = it.budgetCurrency;
  return (
    <div className="stack">
      <div className="card">
        <div className="row between">
          <div>
            <strong>Estimated total budget:</strong> {it.budgetTotal === null ? 'not available' : money(it.budgetTotal, cur)}
            {it.rateDate && <span className="muted small"> · rates from {it.rateDate}</span>}
          </div>
        </div>
        {it.cityGroups.length > 0 && (
          <p className="small muted" style={{ marginBottom: 0 }}>
            Route: {it.cityGroups.map((g) => `${g.cityName} (${g.dayCount} day${g.dayCount === 1 ? '' : 's'})`).join(' → ')}
          </p>
        )}
      </div>
      {it.days.length === 0 && <p className="muted">This itinerary has no days yet.</p>}
      {it.days.map((d) => (
        <section key={d._id} className="card day">
          <div className="day-head">
            <h3>
              Day {d.order} · {d.cityName}
            </h3>
            <span className="muted small">
              {date(d.date)} · {money(d.dayTotal, cur)}
            </span>
          </div>
          {d.notes && <p>{d.notes}</p>}
          {d.activities.length > 0 && (
            <ul className="list-plain">
              {d.activities.map((a) => (
                <li key={a._id}>
                  <strong>
                    {a.time ? `${a.time} · ` : ''}
                    {a.name}
                  </strong>
                  {a.cost !== undefined && a.cost !== null && <span className="muted small"> · {money(a.cost, a.costCurrency)}</span>}
                  {a.description && <p className="small">{a.description}</p>}
                  {a.images.length > 0 && (
                    <div className="thumbs">
                      {a.images.map((img) => (
                        <img key={img._id} src={img.url} alt={a.name} />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {d.budgets.length > 0 && (
            <p className="small muted">
              Budget: {d.budgets.map((b) => `${label(b.category)} ${money(b.amount, b.currency)}`).join(' · ')}
            </p>
          )}
        </section>
      ))}
      {it.transportCosts.length > 0 && (
        <section className="card">
          <h3>Travel between cities</h3>
          <ul className="list-plain">
            {it.transportCosts.map((t) => (
              <li key={t._id}>
                {label(t.mode)}: {t.fromCityName ?? t.fromCityId} → {t.toCityName ?? t.toCityId} · {money(t.amount, t.currency)}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
