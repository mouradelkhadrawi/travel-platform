'use client';

import { useState } from 'react';
import { useSubmit } from '@/components/dashboard/useSubmit';
import { Alert, ConfirmButton, FieldError } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { date, money, PLATFORM_CURRENCY } from '@/lib/format';
import { addDaysIso, plural, todayIso } from '@/lib/hotel-format';
import type { ManagedRoom } from '@/lib/hotel-types';

type RoomFields = { roomNumber: string; roomType: string; beds: string; maxOccupancy: string; pricePerNight: string };

/** Client-side checks that mirror the backend rules (GEN-02); the backend validates again. */
function checkRoom(f: RoomFields, withNumber: boolean) {
  const e: Record<string, string> = {};
  if (withNumber && !f.roomNumber.trim()) e.roomNumber = 'Enter a room number.';
  if (!f.roomType.trim()) e.roomType = 'Enter a room type, e.g. Double.';
  const beds = Number(f.beds);
  if (!Number.isInteger(beds) || beds < 1 || beds > 20) e.beds = 'Beds must be a whole number from 1 to 20.';
  const occ = Number(f.maxOccupancy);
  if (!Number.isInteger(occ) || occ < 1 || occ > 20) e.maxOccupancy = 'Max guests must be a whole number from 1 to 20.';
  const price = Number(f.pricePerNight);
  if (!(price > 0)) e.pricePerNight = 'The price per night must be more than 0.';
  return e;
}

function RoomInputs({ f, set, errors, withNumber }: { f: RoomFields; set: (f: RoomFields) => void; errors: Record<string, string>; withNumber: boolean }) {
  const input = (key: keyof RoomFields, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="field">
      <label htmlFor={`${key}-${withNumber ? 'new' : 'edit'}-${f.roomNumber}`}>{label}</label>
      <input
        id={`${key}-${withNumber ? 'new' : 'edit'}-${f.roomNumber}`}
        value={f[key]}
        onChange={(e) => set({ ...f, [key]: e.target.value })}
        aria-invalid={!!errors[key]}
        {...props}
      />
      <FieldError error={errors[key]} />
    </div>
  );
  return (
    <div className="form-inline">
      {withNumber && input('roomNumber', 'Room number', { maxLength: 30, style: { width: 110 } })}
      {input('roomType', 'Room type', { maxLength: 50, placeholder: 'Double', style: { width: 150 } })}
      {input('beds', 'Beds', { type: 'number', min: 1, max: 20, style: { width: 80 } })}
      {input('maxOccupancy', 'Max guests', { type: 'number', min: 1, max: 20, style: { width: 90 } })}
      {input('pricePerNight', `Price / night (${PLATFORM_CURRENCY})`, { type: 'number', min: 0.01, step: 0.01, style: { width: 140 } })}
    </div>
  );
}

const toBody = (f: RoomFields) => ({ roomType: f.roomType.trim(), beds: Number(f.beds), maxOccupancy: Number(f.maxOccupancy), pricePerNight: Number(f.pricePerNight) });

/** HTL-03: add a room. */
export function AddRoomForm({ hotelId }: { hotelId: string }) {
  const s = useSubmit();
  const empty: RoomFields = { roomNumber: '', roomType: '', beds: '1', maxOccupancy: '2', pricePerNight: '' };
  const [f, setF] = useState<RoomFields>(empty);
  const [local, setLocal] = useState<Record<string, string>>({});
  const errors = { ...s.fieldErrors, ...local };

  return (
    <form
      className="card stack"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const errs = checkRoom(f, true);
        setLocal(errs);
        if (Object.keys(errs).length) return;
        const ok = await s.run(
          () => apiFetch(`/api/hotels/${hotelId}/rooms`, { method: 'POST', body: { roomNumber: f.roomNumber.trim(), ...toBody(f) } }),
          `Room ${f.roomNumber.trim()} added. Now add the dates it can be booked.`,
        );
        if (ok) setF(empty);
      }}
    >
      <h2 style={{ margin: 0 }}>Add a room</h2>
      <RoomInputs f={f} set={setF} errors={errors} withNumber />
      <Alert>{s.error}</Alert>
      <Alert kind="success">{s.success}</Alert>
      <div>
        <button className="btn" disabled={s.busy}>
          {s.busy ? 'Adding…' : 'Add room'}
        </button>
      </div>
    </form>
  );
}

/**
 * One room: details (HTL-05), bookable date ranges (HTL-04/05), blocked dates (HTL-06),
 * activate / deactivate and delete (HTL-06). Every change is checked by the backend against
 * existing reservations; its message is shown if it refuses.
 */
export function RoomManager({ hotelId, room }: { hotelId: string; room: ManagedRoom }) {
  const base = `/api/hotels/${hotelId}/rooms/${room._id}`;
  const [open, setOpen] = useState(false);
  const details = useSubmit();
  const ranges = useSubmit();
  const block = useSubmit();
  const state = useSubmit();
  const [f, setF] = useState<RoomFields>({
    roomNumber: room.roomNumber,
    roomType: room.roomType,
    beds: String(room.beds),
    maxOccupancy: String(room.maxOccupancy),
    pricePerNight: String(room.pricePerNight),
  });
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});
  const today = todayIso();
  const [range, setRange] = useState({ from: today, to: addDaysIso(today, 30) });
  const [editRange, setEditRange] = useState<{ id: string; from: string; to: string } | null>(null);
  const [blockSpan, setBlockSpan] = useState({ from: today, to: today });
  const [spanError, setSpanError] = useState('');

  const changeAvailability = (body: Record<string, unknown>) => apiFetch(`${base}/availability`, { method: 'PATCH', body });
  const spanProblem = (from: string, to: string) => (!from || !to ? 'Choose both dates.' : to < from ? 'The end date cannot be before the start date.' : '');

  return (
    <article className="card stack">
      <div className="row between">
        <div>
          <strong>
            Room {room.roomNumber} · {room.roomType}
          </strong>{' '}
          {room.isActive ? <span className="badge badge-green">Active</span> : <span className="badge badge-red">Deactivated</span>}
          <div className="small muted">
            {plural(room.beds, 'bed')} · up to {plural(room.maxOccupancy, 'guest')} · {money(room.pricePerNight, PLATFORM_CURRENCY)} / night
          </div>
          <div className="small muted">
            Bookable:{' '}
            {room.availability.length
              ? room.availability.map((a) => `${date(a.from)} – ${date(a.to)}`).join(' · ')
              : 'no dates yet (guests cannot book this room)'}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Close' : 'Manage'}
        </button>
      </div>

      {open && (
        <div className="stack">
          {/* HTL-05 details */}
          <form
            className="stack"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const errs = checkRoom(f, false);
              setLocalErrors(errs);
              if (Object.keys(errs).length) return;
              void details.run(() => apiFetch(base, { method: 'PATCH', body: toBody(f) }), 'Room saved. Existing reservations keep the price they were booked with.');
            }}
          >
            <h3 style={{ margin: 0 }}>Room details</h3>
            <RoomInputs f={f} set={setF} errors={{ ...details.fieldErrors, ...localErrors }} withNumber={false} />
            <Alert>{details.error}</Alert>
            <Alert kind="success">{details.success}</Alert>
            <div>
              <button className="btn btn-sm" disabled={details.busy}>
                {details.busy ? 'Saving…' : 'Save details'}
              </button>
            </div>
          </form>

          {/* HTL-04/05 availability ranges */}
          <div className="stack">
            <h3 style={{ margin: 0 }}>Bookable dates</h3>
            {room.availability.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>From (first night)</th>
                      <th>To (last night)</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {room.availability.map((a) =>
                      editRange?.id === a._id ? (
                        <tr key={a._id}>
                          <td>
                            <input type="date" aria-label="From" value={editRange.from} onChange={(e) => setEditRange({ ...editRange, from: e.target.value })} />
                          </td>
                          <td>
                            <input type="date" aria-label="To" value={editRange.to} onChange={(e) => setEditRange({ ...editRange, to: e.target.value })} />
                          </td>
                          <td className="row">
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={ranges.busy}
                              onClick={async () => {
                                const p = spanProblem(editRange.from, editRange.to);
                                if (p) return ranges.setError(p);
                                const ok = await ranges.run(
                                  () => changeAvailability({ action: 'UPDATE_RANGE', rangeId: a._id, from: editRange.from, to: editRange.to }),
                                  'Dates updated.',
                                );
                                if (ok) setEditRange(null);
                              }}
                            >
                              Save
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditRange(null)}>
                              Cancel
                            </button>
                          </td>
                        </tr>
                      ) : (
                        <tr key={a._id}>
                          <td>{date(a.from)}</td>
                          <td>{date(a.to)}</td>
                          <td className="row">
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditRange({ id: a._id, from: a.from, to: a.to })}>
                              Edit
                            </button>
                            <ConfirmButton
                              message="Remove these dates? Guests will not be able to book them."
                              onConfirm={() => ranges.run(() => changeAvailability({ action: 'REMOVE_RANGE', rangeId: a._id }), 'Dates removed.')}
                            >
                              Remove
                            </ConfirmButton>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
            <form
              className="form-inline"
              noValidate
              onSubmit={async (e) => {
                e.preventDefault();
                const p = spanProblem(range.from, range.to);
                if (p) return ranges.setError(p);
                await ranges.run(() => apiFetch(`${base}/availability`, { method: 'POST', body: range }), 'Bookable dates added.');
              }}
            >
              <div className="field">
                <label htmlFor={`from-${room._id}`}>First bookable night</label>
                <input id={`from-${room._id}`} type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`to-${room._id}`}>Last bookable night</label>
                <input id={`to-${room._id}`} type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} />
              </div>
              <button className="btn btn-sm" disabled={ranges.busy}>
                {ranges.busy ? 'Saving…' : 'Add dates'}
              </button>
            </form>
            <Alert>{ranges.error}</Alert>
            <Alert kind="success">{ranges.success}</Alert>
          </div>

          {/* HTL-06 block / unblock */}
          <div className="stack">
            <h3 style={{ margin: 0 }}>Block dates (maintenance, private use)</h3>
            <div className="form-inline">
              <div className="field">
                <label htmlFor={`bfrom-${room._id}`}>From</label>
                <input id={`bfrom-${room._id}`} type="date" value={blockSpan.from} onChange={(e) => setBlockSpan({ ...blockSpan, from: e.target.value })} />
              </div>
              <div className="field">
                <label htmlFor={`bto-${room._id}`}>To (inclusive)</label>
                <input id={`bto-${room._id}`} type="date" value={blockSpan.to} onChange={(e) => setBlockSpan({ ...blockSpan, to: e.target.value })} />
              </div>
              <button
                type="button"
                className="btn btn-sm"
                disabled={block.busy}
                onClick={() => {
                  const p = spanProblem(blockSpan.from, blockSpan.to);
                  setSpanError(p);
                  if (!p) void block.run(() => changeAvailability({ action: 'BLOCK', ...blockSpan }), 'Dates blocked.');
                }}
              >
                Block
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={block.busy}
                onClick={() => {
                  const p = spanProblem(blockSpan.from, blockSpan.to);
                  setSpanError(p);
                  if (!p) void block.run(() => changeAvailability({ action: 'UNBLOCK', ...blockSpan }), 'Dates unblocked.');
                }}
              >
                Unblock
              </button>
            </div>
            <FieldError error={spanError} />
            <Alert>{block.error}</Alert>
            <Alert kind="success">{block.success}</Alert>
          </div>

          {/* HTL-06 activate / deactivate / delete */}
          <div className="stack">
            <h3 style={{ margin: 0 }}>Room status</h3>
            <div className="row">
              {room.isActive ? (
                <ConfirmButton
                  className="btn btn-ghost btn-sm"
                  message="Deactivate this room? It will no longer appear in search."
                  onConfirm={() => state.run(() => changeAvailability({ action: 'DEACTIVATE' }), 'Room deactivated.')}
                >
                  Deactivate room
                </ConfirmButton>
              ) : (
                <button type="button" className="btn btn-sm" disabled={state.busy} onClick={() => void state.run(() => changeAvailability({ action: 'ACTIVATE' }), 'Room activated.')}>
                  Activate room
                </button>
              )}
              {room.everReserved ? (
                <span className="small muted">This room has reservations, so it cannot be deleted (you can deactivate it).</span>
              ) : (
                <ConfirmButton
                  message={`Delete room ${room.roomNumber}? This cannot be undone.`}
                  onConfirm={() => state.run(() => apiFetch(base, { method: 'DELETE' }), 'Room deleted.')}
                >
                  Delete room
                </ConfirmButton>
              )}
            </div>
            <Alert>{state.error}</Alert>
            <Alert kind="success">{state.success}</Alert>
          </div>
        </div>
      )}
    </article>
  );
}
