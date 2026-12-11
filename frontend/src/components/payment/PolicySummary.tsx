import { money } from '@/lib/format';
import type { BookingPolicySnapshot, RefundTier } from '@/lib/types';

/**
 * PAY-02: shows the policies that apply to a booking - the SNAPSHOT stored on the booking, so the
 * user sees exactly what they accept, even if the airline/hotel changes its policy later.
 * Reusable: payment page (Mourad), booking details pages (Mourad for flights, Karim for hotels).
 */
export function PolicySummary({ policies, currency }: { policies: BookingPolicySnapshot; currency: string }) {
  if (policies.legs?.length) {
    return (
      <div className="stack">
        {policies.legs.map((leg, i) => (
          <div key={`${leg.flightNumber}-${i}`}>
            <h4 style={{ margin: 0 }}>
              {policies.legs!.length > 1 ? (i === 0 ? 'Outbound: ' : 'Return: ') : ''}
              {leg.flightNumber} · {leg.route}
              {leg.airline ? ` · ${leg.airline}` : ''}
            </h4>
            <ul className="small" style={{ margin: '0.4rem 0 0', paddingLeft: '1.2rem' }}>
              {leg.freeBaggage && (
                <li>
                  Free baggage per passenger: {leg.freeBaggage.bags} bag{leg.freeBaggage.bags === 1 ? '' : 's'}, up to {leg.freeBaggage.maxKgPerBag} kg each
                </li>
              )}
              {leg.extraBaggage ? (
                <li>
                  Extra bags: {money(leg.extraBaggage.pricePerBag, currency)} each, at most {leg.extraBaggage.maxExtraBagsPerPassenger} per passenger
                </li>
              ) : (
                <li>No extra baggage can be added on this flight.</li>
              )}
              <li>
                Cancellation: <TiersText tiers={leg.cancellationTiers} before="departure" />
              </li>
            </ul>
          </div>
        ))}
        {policies.note && <p className="small muted" style={{ margin: 0 }}>{policies.note}</p>}
      </div>
    );
  }

  return (
    <ul className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>
      {policies.hotel && <li>Hotel: {policies.hotel}</li>}
      {(policies.checkInTime || policies.checkOutTime) && (
        <li>
          Check-in from {policies.checkInTime ?? '—'}, check-out until {policies.checkOutTime ?? '—'} (hotel local time)
        </li>
      )}
      <li>
        Cancellation: <TiersText tiers={policies.cancellationTiers} before="check-in" />
      </li>
    </ul>
  );
}

/** "100% refund if cancelled 7+ days before departure, 50% if 2+ days before, otherwise no refund." */
export function TiersText({ tiers, before }: { tiers?: RefundTier[]; before: string }) {
  const sorted = [...(tiers ?? [])].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  if (sorted.length === 0) return <>no refund if you cancel.</>;
  const parts = sorted.map((t) =>
    t.minDaysBefore === 0
      ? `${t.refundPercent}% refund if cancelled any time before ${before}`
      : `${t.refundPercent}% refund if cancelled ${t.minDaysBefore}+ day${t.minDaysBefore === 1 ? '' : 's'} before ${before}`,
  );
  const coversAll = sorted[sorted.length - 1].minDaysBefore === 0;
  return <>{parts.join(', ') + (coversAll ? '.' : ', otherwise no refund.')}</>;
}
