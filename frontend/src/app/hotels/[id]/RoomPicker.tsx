'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { useAuth } from '@/components/AuthProvider';
import { TiersText } from '@/components/payment/PolicySummary';
import { Alert, FieldError } from '@/components/ui';
import { ApiError, apiFetch } from '@/lib/api';
import { money, PLATFORM_CURRENCY } from '@/lib/format';
import { plural } from '@/lib/hotel-format';
import type { AvailableRoom, HotelBooking } from '@/lib/hotel-types';
import type { RefundTier } from '@/lib/types';

type Guests = { adults: number; childAges: number[] };
const children = (n: number) => `${n} ${n === 1 ? 'child' : 'children'}`;

/**
 * HTL-15..18: pick one or more free rooms of this hotel, assign guests per room, review the summary
 * (rooms, nights, total, check-in/out times, cancellation tiers) and "proceed to payment".
 * Proceeding = POST /api/hotel-bookings, which holds ALL chosen rooms together for 10 minutes;
 * then the shared checkout (Mourad's PaymentFlow) handles policy acceptance and the Stripe payment.
 */
export function RoomPicker({
  hotelId,
  rooms,
  checkIn,
  checkOut,
  nights,
  wantedGuests,
  wantedRooms,
  checkInTime,
  checkOutTime,
  tiers,
  selfHref,
}: {
  hotelId: string;
  rooms: AvailableRoom[];
  checkIn: string;
  checkOut: string;
  nights: number;
  wantedGuests: number;
  wantedRooms: number;
  checkInTime: string;
  checkOutTime: string;
  tiers: RefundTier[];
  selfHref: string;
}) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [picked, setPicked] = useState<Record<string, Guests>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [roomErrors, setRoomErrors] = useState<Record<string, string>>({});

  const chosen = useMemo(() => rooms.filter((r) => picked[r.roomId]), [rooms, picked]);
  const total = chosen.reduce((s, r) => s + r.totalPrice, 0);
  const guestCount = chosen.reduce((s, r) => s + picked[r.roomId].adults + picked[r.roomId].childAges.length, 0);

  function toggle(room: AvailableRoom) {
    setError('');
    setPicked((prev) => {
      const next = { ...prev };
      if (next[room.roomId]) delete next[room.roomId];
      else {
        const already = Object.values(prev).reduce((s, g) => s + g.adults + g.childAges.length, 0);
        const adults = Math.max(1, Math.min(room.maxOccupancy, wantedGuests - already));
        next[room.roomId] = { adults, childAges: [] };
      }
      return next;
    });
  }

  function update(roomId: string, g: Guests) {
    setPicked((prev) => ({ ...prev, [roomId]: g }));
  }

  /** GEN-02: the same rules as the backend, shown next to each room. */
  function validate() {
    const errs: Record<string, string> = {};
    for (const r of chosen) {
      const g = picked[r.roomId];
      const people = g.adults + g.childAges.length;
      if (people < 1) errs[r.roomId] = 'A room needs at least one guest.';
      else if (people > r.maxOccupancy) errs[r.roomId] = `Room ${r.roomNumber} holds at most ${plural(r.maxOccupancy, 'guest')}.`;
      else if (g.childAges.some((a) => !Number.isInteger(a) || a < 0 || a > 17)) errs[r.roomId] = 'Child ages must be between 0 and 17.';
    }
    setRoomErrors(errs);
    if (chosen.length === 0) return 'Choose at least one room.';
    if (chosen.reduce((s, r) => s + picked[r.roomId].adults, 0) < 1) return 'A reservation needs at least one adult.';
    return Object.keys(errs).length ? 'Please fix the guest numbers below.' : '';
  }

  async function proceed() {
    const problem = validate();
    if (problem) return setError(problem);
    if (!user) {
      router.push(`/login?next=${encodeURIComponent(selfHref)}`);
      return;
    }
    if (user.role !== 'USER') return setError('Only traveller accounts can book hotels.');
    setBusy(true);
    setError('');
    try {
      const booking = await apiFetch<HotelBooking>('/api/hotel-bookings', {
        method: 'POST',
        body: {
          hotelId,
          checkIn,
          checkOut,
          rooms: chosen.map((r) => ({ roomId: r.roomId, adults: picked[r.roomId].adults, childAges: picked[r.roomId].childAges })),
        },
      });
      router.push(`/checkout/hotel/${booking._id}`);
    } catch (e) {
      setError(e instanceof ApiError ? e.text : 'Could not hold the rooms. Please try again.');
      if (e instanceof ApiError && e.status === 409) router.refresh(); // someone else took a room: reload the free rooms
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th />
              <th>Room</th>
              <th>Beds</th>
              <th>Sleeps</th>
              <th>Price / night</th>
              <th>Total for {plural(nights, 'night')}</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => {
              const g = picked[r.roomId];
              return (
                <tr key={r.roomId} style={g ? { background: '#eef3ff' } : undefined}>
                  <td>
                    <input type="checkbox" aria-label={`Choose room ${r.roomNumber}`} checked={!!g} onChange={() => toggle(r)} style={{ width: 'auto' }} />
                  </td>
                  <td>
                    <strong>{r.roomType}</strong>
                    <div className="small muted">Room {r.roomNumber}</div>
                    {g && <GuestFields room={r} value={g} onChange={(v) => update(r.roomId, v)} error={roomErrors[r.roomId]} />}
                  </td>
                  <td>{r.beds}</td>
                  <td>{plural(r.maxOccupancy, 'guest')}</td>
                  <td>{money(r.pricePerNight, PLATFORM_CURRENCY)}</td>
                  <td>
                    <strong>{money(r.totalPrice, PLATFORM_CURRENCY)}</strong>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section className="card stack" aria-label="Booking summary">
        <h2 style={{ margin: 0 }}>Your booking summary</h2>
        {chosen.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            Tick the room{wantedRooms > 1 ? 's' : ''} you want above
            {wantedRooms > 1 ? ` (you searched for ${wantedRooms} rooms)` : ''}.
          </p>
        ) : (
          <>
            {chosen.map((r) => (
              <div key={r.roomId} className="row between small">
                <span>
                  {r.roomType} (room {r.roomNumber}) · {plural(picked[r.roomId].adults, 'adult')}
                  {picked[r.roomId].childAges.length ? `, ${children(picked[r.roomId].childAges.length)}` : ''} ·{' '}
                  {money(r.pricePerNight, PLATFORM_CURRENCY)} × {nights}
                </span>
                <span>{money(r.totalPrice, PLATFORM_CURRENCY)}</span>
              </div>
            ))}
            <div className="row between">
              <strong>Total ({plural(nights, 'night')})</strong>
              <strong>{money(total, PLATFORM_CURRENCY)}</strong>
            </div>
            {guestCount !== wantedGuests && (
              <p className="small muted" style={{ margin: 0 }}>
                You searched for {plural(wantedGuests, 'guest')}; these rooms are set for {plural(guestCount, 'guest')}.
              </p>
            )}
          </>
        )}
        <ul className="small" style={{ margin: 0, paddingLeft: '1.2rem' }}>
          <li>
            Check-in {checkIn} from {checkInTime}, check-out {checkOut} until {checkOutTime} (hotel local time)
          </li>
          <li>
            Cancellation: <TiersText tiers={tiers} before="check-in" />
          </li>
          <li>The rooms are held for you for 10 minutes while you pay. You accept the policies on the next step.</li>
        </ul>
        <Alert>{error}</Alert>
        <div>
          <button type="button" className="btn" onClick={proceed} disabled={busy || loading || chosen.length === 0}>
            {busy ? 'Holding your rooms…' : user ? 'Continue to payment' : 'Log in to book'}
          </button>
        </div>
      </section>
    </div>
  );
}

function GuestFields({ room, value, onChange, error }: { room: AvailableRoom; value: Guests; onChange: (g: Guests) => void; error?: string }) {
  const id = room.roomId;
  const setChildren = (n: number) => {
    const count = Math.max(0, Math.min(room.maxOccupancy, n || 0));
    const ages = value.childAges.slice(0, count);
    while (ages.length < count) ages.push(8);
    onChange({ ...value, childAges: ages });
  };
  return (
    <div className="stack" style={{ marginTop: '0.5rem' }}>
      <div className="row small">
        <label htmlFor={`adults-${id}`}>Adults</label>
        <input
          id={`adults-${id}`}
          type="number"
          min={0}
          max={room.maxOccupancy}
          value={value.adults}
          onChange={(e) => onChange({ ...value, adults: Math.max(0, Number(e.target.value) || 0) })}
          style={{ width: 70 }}
          aria-invalid={!!error}
        />
        <label htmlFor={`children-${id}`}>Children</label>
        <input
          id={`children-${id}`}
          type="number"
          min={0}
          max={room.maxOccupancy}
          value={value.childAges.length}
          onChange={(e) => setChildren(Number(e.target.value))}
          style={{ width: 70 }}
        />
      </div>
      {value.childAges.length > 0 && (
        <div className="row small">
          <span>Ages:</span>
          {value.childAges.map((age, i) => (
            <input
              key={i}
              type="number"
              min={0}
              max={17}
              value={age}
              aria-label={`Age of child ${i + 1}`}
              onChange={(e) => {
                const ages = [...value.childAges];
                ages[i] = Number(e.target.value);
                onChange({ ...value, childAges: ages });
              }}
              style={{ width: 64 }}
            />
          ))}
        </div>
      )}
      <FieldError error={error} />
    </div>
  );
}
