// End-to-end smoke test of the REAL HTTP API.
// ⚠ Run ONLY against a fresh LOCAL test database - it creates ~30 accounts and edits data directly.
// Needs: API running on :3000, seeded reference data (mock CSVs), and in .env
//   ADMIN_EMAIL=admin@travel.local  ADMIN_PASSWORD=Admin2345  STRIPE_SECRET_KEY=sk_test_fake (offline FakeStripe)
// Usage (from backend/):  node test/smoke.mjs
import 'dotenv/config';
import mongoose from 'mongoose';

const B = process.env.SMOKE_URL ?? 'http://localhost:3000/api';
let pass = 0, fail = 0;
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${cond ? '' : '  -> ' + extra}`); };

/** Tiny cookie jar per "browser". */
class Client {
  jar = {};
  async call(method, path, body, { form } = {}) {
    const headers = { cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; ') };
    if (!form) headers['content-type'] = 'application/json';
    const r = await fetch(B + path, { method, headers, body: form ?? (body ? JSON.stringify(body) : undefined) });
    for (const c of r.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(';');
      const [k, v] = kv.split('=');
      if (!v || attrs.some((a) => /expires=Thu, 01 Jan 1970/i.test(a))) delete this.jar[k]; else this.jar[k] = v;
    }
    let j = null; try { j = await r.json(); } catch {}
    return { s: r.status, j };
  }
  login(email, password) { return this.call('POST', '/auth/login', { email, password }); }
}
const guest = new Client();
const db = mongoose.createConnection(process.env.MONGODB_URI);
await db.asPromise();
const nextYear = new Date().getUTCFullYear() + 1;
const D = (md) => `${nextYear}-${md}`;

// ================= ACC =================
let r = await guest.call('POST', '/auth/register', { name: 'A', email: 'a@x.com', password: 'travel2026', acceptTerms: false });
ok(r.s === 400 && JSON.stringify(r.j.details).includes('terms'), 'ACC-01 consent required', JSON.stringify(r.j));
r = await guest.call('POST', '/auth/register', { name: 'A', email: 'a@x.com', password: 'onlyletters', acceptTerms: true });
ok(r.s === 400 && r.j.details, 'ACC-01 password needs a digit (field-level details)');
r = await guest.call('POST', '/auth/register', { name: 'A', email: 'a@x.com', password: 'travel2026', acceptTerms: true, role: 'ADMIN' });
ok(r.s === 400, 'cannot self-register with role (ACC-18)');
r = await guest.call('POST', '/auth/register', { name: 'Sara Ahmed', email: 'Sara@X.com', password: 'travel2026', acceptTerms: true });
ok(r.s === 201 && r.j.role === 'USER' && !r.j.passwordHash && r.j.termsAcceptedAt, 'ACC-01 register -> USER, consent stored, no hash');
r = await guest.call('POST', '/auth/register', { name: 'S', email: 'sara@x.com', password: 'travel2026', acceptTerms: true });
ok(r.s === 409, 'ACC-01 duplicate email (case-insensitive) -> 409');

const sara = new Client();
r = await sara.login('sara@x.com', 'travel2026');
ok(r.s === 200 && sara.jar.access_token && sara.jar.refresh_token, 'ACC-19 login sets access + refresh httpOnly cookies');
ok((await guest.login('sara@x.com', 'wrongpass1')).j.message === 'Invalid email or password', 'ACC-04 generic failure message');
ok((await sara.call('GET', '/auth/me')).j.email === 'sara@x.com', 'ACC-19 /auth/me');
ok((await guest.call('GET', '/users/me')).s === 401, 'no cookie -> 401');
ok((await sara.call('GET', '/admin/accounts')).s === 403, 'USER on admin route -> 403');

r = await sara.call('PATCH', '/users/me', { preferredCurrency: 'XYZ' });
ok(r.s === 400, 'ACC-09 unsupported currency rejected');
r = await sara.call('PATCH', '/users/me', { name: 'Sara A.', phone: '+20 100 123 4567', preferredCurrency: 'EGP' });
ok(r.s === 200 && r.j.preferredCurrency === 'EGP' && r.j.name === 'Sara A.', 'ACC-09 profile update');

// refresh rotation
const oldRefresh = sara.jar.refresh_token;
r = await sara.call('POST', '/auth/refresh');
ok(r.s === 200 && sara.jar.refresh_token !== oldRefresh, 'ACC-06 refresh rotates the refresh token');
const thief = new Client(); thief.jar.refresh_token = oldRefresh;
ok((await thief.call('POST', '/auth/refresh')).s === 401, 'old refresh token no longer works');

// logout = this session only
const sara2 = new Client(); await sara2.login('sara@x.com', 'travel2026');
const revokedAccess = sara2.jar.access_token;
await sara2.call('POST', '/auth/logout');
const replay = new Client(); replay.jar.access_token = revokedAccess;
ok((await replay.call('GET', '/auth/me')).s === 401, 'ACC-06 logged-out access token rejected (server-side revoke)');
ok((await sara.call('GET', '/auth/me')).s === 200, 'other device stays logged in');

// idle timeout
const idle = new Client(); await idle.login('sara@x.com', 'travel2026');
await db.collection('sessions').updateMany({ revokedAt: { $exists: false } }, { $set: { lastActivityAt: new Date(Date.now() - 31 * 60_000) } });
ok((await idle.call('GET', '/auth/me')).s === 401 && (await idle.call('POST', '/auth/refresh')).s === 401, 'ACC-06 30-minute idle timeout (access + refresh)');
await sara.login('sara@x.com', 'travel2026');

// lockout
await guest.call('POST', '/auth/register', { name: 'L', email: 'lock@x.com', password: 'travel2026', acceptTerms: true });
for (let i = 0; i < 5; i++) await guest.login('lock@x.com', 'wrong0000');
r = await guest.login('lock@x.com', 'travel2026');
ok(r.s === 403 && /locked/i.test(r.j.message), 'ACC-05 locked after 5 failures even with right password');

// ================= admin + moderators =================
const admin = new Client();
ok((await admin.login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD)).s === 200, 'ACC-18 seeded admin logs in');
const airline = (await admin.call('POST', '/airlines', { name: 'Nile Air', code: 'NP' })).j;
ok(!!airline?._id, 'FLT-01 admin creates airline', JSON.stringify(airline));
r = await admin.call('POST', '/admin/moderators', { name: 'Omar', email: 'air@x.com', role: 'AIRLINE_MODERATOR', providerId: airline._id, temporaryPassword: 'Temp1234' });
ok(r.s === 201 && r.j.mustChangePassword && r.j.assignment?.providerId === airline._id, 'ACC-13 moderator linked to airline, temp password');
r = await admin.call('POST', '/admin/moderators', { name: 'X', email: 'air2@x.com', role: 'AIRLINE_MODERATOR', providerId: airline._id, temporaryPassword: 'Temp1234' });
ok(r.s === 409, 'ACC-13 only one moderator per airline');
const accs = await admin.call('GET', '/admin/accounts?search=sara');
ok(accs.j.total === 1 && accs.j.limit === 10 && accs.j.items[0].name, 'ACC-14 search by name/email, page size 10 (GEN-05)');

const mod = new Client();
r = await mod.login('air@x.com', 'Temp1234');
ok(r.j.mustChangePassword === true, 'login reports mustChangePassword');
r = await mod.call('PUT', `/airlines/${airline._id}/cancellation-policy`, { tiers: [] });
ok(r.s === 403 && r.j.details === 'PASSWORD_CHANGE_REQUIRED', 'ACC-13 blocked until temporary password changed');
r = await mod.call('PATCH', '/auth/change-password', { currentPassword: 'Temp1234', newPassword: 'Moder4tor' });
ok(r.s === 200, 'ACC-08 change password');

r = await mod.call('PUT', `/airlines/${airline._id}/cancellation-policy`, { tiers: [{ minDaysBefore: 2, refundPercent: 50 }, { minDaysBefore: 2, refundPercent: 80 }] });
ok(r.s === 400, 'FLT-09 thresholds must be unique');
r = await mod.call('PUT', `/airlines/${airline._id}/cancellation-policy`, { tiers: [{ minDaysBefore: 2, refundPercent: 50 }, { minDaysBefore: 7, refundPercent: 100 }] });
ok(r.j.cancellationTiers?.[0].minDaysBefore === 7, 'FLT-09 tiers saved (sorted)');
r = await mod.call('PUT', `/airlines/${airline._id}/baggage-policy`, { pricePerBag: 40, maxExtraBagsPerPassenger: 2 });
ok(r.j.extraBaggage?.pricePerBag === 40, 'FLT-08 extra baggage policy');

// logo upload (GEN-08)
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b30000000049454e44ae426082', 'hex');
let fd = new FormData(); fd.append('file', new Blob([png], { type: 'image/png' }), 'logo.png');
r = await mod.call('POST', `/airlines/${airline._id}/logo`, null, { form: fd });
ok(r.s === 201 && r.j.logoUrl?.startsWith('/uploads/airlines/'), 'GEN-08 PNG logo accepted');
const served = await fetch(B.replace('/api', '') + r.j.logoUrl);
ok(served.status === 200, 'uploaded image served by URL');
fd = new FormData(); fd.append('file', new Blob(['not an image'], { type: 'image/png' }), 'fake.png');
ok((await mod.call('POST', `/airlines/${airline._id}/logo`, null, { form: fd })).s === 400, 'GEN-08 fake PNG (wrong bytes) rejected');

// ================= flights =================
const cabins = [
  { cabinClass: 'ECONOMY', totalSeats: 5, price: 200, freeBags: 1, maxKgPerBag: 23 },
  { cabinClass: 'BUSINESS', totalSeats: 4, price: 900, freeBags: 2, maxKgPerBag: 32 },
];
const flightBody = { flightNumber: 'NP101', originAirport: 'CAI', destinationAirport: 'DXB', departureLocal: D('12-20T14:30'), arrivalLocal: D('12-20T19:45'), cabins };
ok((await mod.call('POST', '/flights', { ...flightBody, destinationAirport: 'CAI' })).s === 400, 'FLT-03 identical airports rejected');
ok((await mod.call('POST', '/flights', { ...flightBody, destinationAirport: 'XXX' })).s === 400, 'FLT-02 unknown airport rejected');
ok((await mod.call('POST', '/flights', { ...flightBody, departureLocal: '2020-01-01T10:00', arrivalLocal: '2020-01-01T12:00' })).s === 400, 'FLT-03 past departure rejected');
ok((await mod.call('POST', '/flights', { ...flightBody, arrivalLocal: D('12-20T15:00') })).s === 400, 'FLT-03 arrival before departure in UTC rejected (15:00 Dubai = 13:00 Cairo)');
ok((await mod.call('POST', '/flights', { ...flightBody, cabins: [cabins[0], cabins[0]] })).s === 400, 'FLT-04 cabin used once');
const flight = (await mod.call('POST', '/flights', flightBody)).j;
ok(flight.departureTime === `${nextYear}-12-20T12:30:00.000Z` && flight.durationMinutes === 195, 'FLT-03 stored in UTC, duration 195 min', JSON.stringify(flight).slice(0, 200));
ok((await mod.call('POST', '/flights', { ...flightBody, departureLocal: D('12-20T22:00'), arrivalLocal: D('12-21T03:00') })).s === 409, 'FLT-03 duplicate flight number same date -> 409');
const ret = (await mod.call('POST', '/flights', { ...flightBody, flightNumber: 'NP102', originAirport: 'DXB', destinationAirport: 'CAI', departureLocal: D('12-27T09:00'), arrivalLocal: D('12-27T11:00') })).j;

r = await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&adults=2&children=1&infants=1&sortBy=price&order=asc`);
const eco = r.j.outbound?.items?.[0]?.cabins?.find((c) => c.cabinClass === 'ECONOMY');
ok(r.j.outbound.total === 1 && eco?.partyTotal === 620 && r.j.outbound.items[0].departureLocal === `${nextYear}-12-20T14:30:00+02:00`, 'FLT-11/12 party price (3 x 200 + infant 10%) + local time', JSON.stringify(r.j).slice(0, 300));
r = await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&adults=5`);
ok(r.j.outbound.items[0].cabins.length === 1 && r.j.outbound.items[0].cabins[0].cabinClass === 'ECONOMY', 'FLT-11 only cabins with enough seats listed');
r = await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&adults=6`);
ok(r.j.outbound.total === 0 && r.j.outbound.message === 'No flights found', 'FLT-11 "no flights found"');
ok((await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&minPrice=500&maxPrice=100`)).s === 400, 'FLT-15 min > max -> error');
r = await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&minPrice=500&maxPrice=1000`);
ok(r.j.outbound.items[0]?.cabins.every((c) => c.cabinClass === 'BUSINESS'), 'FLT-15 price filter inclusive range');
ok((await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&adults=1&infants=2`)).s === 400, 'FLT-12b infants > adults rejected');
r = await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}&returnDate=${D('12-27')}&cabinClass=ECONOMY`);
ok(r.j.tripType === 'ROUND_TRIP' && r.j.inbound.total === 1, 'FLT-12a round trip search');
r = await guest.call('GET', `/flights/${flight._id}`);
ok(r.j.airline?.cancellationTiers?.length === 2 && r.j.cabins[0].seatsRemaining === 5 && r.j.arrivalLocal, 'FLT-17 details incl. policy and seats remaining');

// ================= booking summary + hold =================
const adult = { type: 'ADULT', fullName: 'Sara Ahmed', dateOfBirth: '1995-05-05', documentNumber: 'A1' };
const base = { outboundFlightId: flight._id, outboundCabinClass: 'ECONOMY' };
r = await sara.call('POST', '/flight-bookings', { ...base, passengers: [{ ...adult, type: 'CHILD' }] });
ok(r.s === 400, 'FLT-12b type validated against date of birth');
r = await sara.call('POST', '/flight-bookings', { ...base, passengers: [{ ...adult, type: 'CHILD', dateOfBirth: `${nextYear - 8}-01-01` }] });
ok(r.s === 400 && /adult/i.test(r.j.message), 'FLT-12b at least one adult');
r = await sara.call('POST', '/flight-bookings', { ...base, passengers: [{ ...adult, extraBags: 3 }] });
ok(r.s === 400, 'FLT-19 extra bags limited by airline maximum');
r = await sara.call('POST', '/flight-bookings', {
  ...base, returnFlightId: ret._id,
  passengers: [{ ...adult, extraBags: 1 }, { type: 'INFANT', fullName: 'Baby', dateOfBirth: `${nextYear - 1}-01-01`, documentNumber: 'B1' }],
});
// 2 legs x (200 + 20 infant) + 2 legs x 1 bag x 40 = 440 + 80 = 520
ok(r.s === 200 && r.j.totalPrice === 520 && r.j.seats === 1 && r.j.segments.length === 2, 'FLT-21 summary: infant 10%, no seat, baggage per leg', JSON.stringify(r.j).slice(0, 300));
const dbF = async () => (await db.collection('flights').findOne({ _id: new mongoose.Types.ObjectId(flight._id) })).cabins[0].availableSeats;
ok((await dbF()) === 5, 'summary reserved nothing');

// race: 20 users for 5 seats
const users = [];
for (let i = 0; i < 20; i++) {
  const c = new Client();
  await c.call('POST', '/auth/register', { name: `U${i}`, email: `u${i}@x.com`, password: 'travel2026', acceptTerms: true });
  await c.login(`u${i}@x.com`, 'travel2026');
  users.push(c);
}
const results = await Promise.all(users.map((c) => c.call('POST', '/flight-bookings/hold', { ...base, passengers: [adult] })));
const won = results.filter((x) => x.s === 201), lost = results.filter((x) => x.s === 409);
ok(won.length === 5 && lost.length === 15, `FLT-22 race: exactly 5 of 20 succeed (got ${won.length}/${lost.length})`, JSON.stringify(results.find((x) => x.s !== 201 && x.s !== 409)?.j));
ok((await dbF()) === 0, 'availableSeats 0, never negative');
const hold = won[0].j;
ok(hold.status === 'PENDING_PAYMENT' && Math.round((new Date(hold.holdExpiresAt) - new Date(hold.createdAt)) / 60000) === 10 && /^FL-/.test(hold.reference), 'FLT-22 Pending Payment, 10-minute hold, reference');
ok((await sara.call('GET', `/flight-bookings/${hold._id}`)).s === 403, "ACC-11 user can't read another user's booking");
ok((await mod.call('GET', `/flight-bookings/${hold._id}`)).s === 200, "ACC-11 airline moderator can read its airline's booking");

// ACC-12 deactivation blocked by an upcoming confirmed booking
const winnerIdx = results.findIndex((x) => x.s === 201);
await db.collection('flightbookings').updateOne({ _id: new mongoose.Types.ObjectId(hold._id) }, { $set: { status: 'CONFIRMED' } });
r = await users[winnerIdx].call('DELETE', '/users/me', { password: 'travel2026' });
ok(r.s === 409, 'ACC-12 deactivation blocked while upcoming confirmed booking', JSON.stringify(r));
ok((await users[winnerIdx].call('GET', '/flight-bookings?group=UPCOMING')).j.total === 1, 'FLT-25 Upcoming group');
r = await users[19].call('DELETE', '/users/me', { password: 'travel2026' });
const u19 = results[19].s === 201 ? 'skip' : r.s;
ok(u19 === 'skip' || u19 === 200, 'ACC-12 deactivation without bookings works');

// ================= suspension / provider deactivation =================
const saraId = (await sara.call('GET', '/auth/me')).j._id;
await admin.call('PATCH', `/admin/accounts/${saraId}/suspend`, { reason: 'test' });
ok((await sara.call('GET', '/auth/me')).s === 401, 'ACC-16 suspended user kicked out immediately');
r = await guest.login('sara@x.com', 'travel2026');
ok(r.s === 403 && r.j.message === 'Account suspended', 'ACC-04 "account suspended" message');
ok((await admin.call('GET', '/admin/audit-logs')).j.items.some((x) => x.action === 'ACCOUNT_SUSPENDED'), 'GEN-07 audit log');

await admin.call('PATCH', `/admin/providers/airline/${airline._id}/deactivate`);
ok((await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}`)).j.outbound.total === 0, 'ACC-15 deactivated airline hidden');
ok((await mod.call('GET', '/notifications')).j.items.some((n) => n.type === 'PROVIDER_DEACTIVATED'), 'ACC-15 moderator notified');
ok((await users[winnerIdx].call('GET', '/notifications')).j.items.some((n) => n.type === 'PROVIDER_DEACTIVATED'), 'ACC-15 passenger with confirmed booking notified');
await admin.call('PATCH', `/admin/providers/airline/${airline._id}/reactivate`);
r = await admin.call('GET', `/admin/bookings?type=flight&dateFrom=${D('12-01')}&dateTo=${D('12-31')}`);
ok(r.j.total === 5, 'ACC-17 bookings filtered by type + date range', JSON.stringify(r.j).slice(0, 200));


// ================= payments (PAY-01/02/03) - needs STRIPE_SECRET_KEY=sk_test_fake =================
const winners = results.map((x, i) => (x.s === 201 ? i : -1)).filter((i) => i >= 0);
const [W1, W2, W3, W4] = winners.slice(1, 5).map((i) => ({ c: users[i], b: results[i].j }));
const hook = async (type, obj) => {
  const res = await fetch(B + '/payments/webhook', { method: 'POST', headers: { 'content-type': 'application/json', 'stripe-signature': 'fake' }, body: JSON.stringify({ id: 'evt_test', type, data: { object: obj } }) });
  return res.status;
};
const piOf = async (paymentId) => (await db.collection('payments').findOne({ _id: new mongoose.Types.ObjectId(paymentId) })).stripePaymentIntentId;
const bookingOf = (id) => db.collection('flightbookings').findOne({ _id: new mongoose.Types.ObjectId(id) });
const seatsNow = async () => (await db.collection('flights').findOne({ _id: new mongoose.Types.ObjectId(flight._id) })).cabins[0].availableSeats;

r = await W1.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W1.b._id });
ok(r.s === 400 && /accept/i.test(r.j.message), 'PAY-02 cannot pay before accepting policies', JSON.stringify(r.j));
r = await W1.c.call('GET', `/bookings/flight/${W1.b._id}/policies`);
ok(r.s === 200 && r.j.policies.legs[0].cancellationTiers.length === 2 && r.j.accepted === null, 'PAY-02 policies shown (tiers + baggage)', JSON.stringify(r.j).slice(0, 200));
ok((await W2.c.call('GET', `/bookings/flight/${W1.b._id}/policies`)).s === 403, "ACC-11 can't see another user's booking policies");
r = await W1.c.call('POST', `/bookings/flight/${W1.b._id}/accept-policies`);
ok(r.s === 200 && r.j.acceptedAt && (await bookingOf(W1.b._id)).policyAcceptance?.policySnapshot, 'PAY-02 acceptance stored with timestamp + snapshot');

r = await W1.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W1.b._id });
const pay1 = r.j;
ok(r.s === 201 && pay1.clientSecret && pay1.status === 'PENDING' && pay1.amount === 200, 'PAY-01 PaymentIntent created, clientSecret returned', JSON.stringify(r.j));
r = await W1.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W1.b._id });
ok(r.j.paymentId === pay1.paymentId, 'PAY-01 second click reuses the same payment (no double charge)');
const pi1 = await piOf(pay1.paymentId);

ok((await fetch(B + '/payments/webhook', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status === 400, 'webhook without Stripe signature rejected');
await hook('payment_intent.payment_failed', { object: 'payment_intent', id: pi1, status: 'requires_payment_method', last_payment_error: { message: 'Your card was declined.' } });
r = await W1.c.call('GET', `/payments/${pay1.paymentId}`);
ok(r.j.status === 'FAILED' && r.j.failureReason === 'Your card was declined.' && (await bookingOf(W1.b._id)).status === 'PENDING_PAYMENT', 'PAY-01 failed payment: booking stays unconfirmed, reason shown', JSON.stringify(r.j));
ok(!('stripePaymentIntentId' in r.j), 'Stripe ids not exposed to the client');
r = await W1.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W1.b._id });
ok(r.j.paymentId === pay1.paymentId && r.j.status === 'PENDING', 'PAY-01 retry after failure');

await hook('payment_intent.succeeded', { object: 'payment_intent', id: pi1, status: 'succeeded' });
await hook('payment_intent.succeeded', { object: 'payment_intent', id: pi1, status: 'succeeded' }); // Stripe may send twice
let bk = await bookingOf(W1.b._id);
ok(bk.status === 'CONFIRMED' && !bk.holdExpiresAt && /^\d{13}$/.test(bk.passengers[0].ticketNumber || ''), 'PAY-01/FLT-23 webhook confirms booking + ticket number');
const confirms = (await W1.c.call('GET', '/notifications')).j.items.filter((n) => n.type === 'BOOKING_CONFIRMED').length;
ok(confirms === 1, 'duplicate webhook processed once', confirms);
ok((await W1.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W1.b._id })).s === 409, 'cannot pay a confirmed booking again');

// FLT-26 user cancellation (flight is months away -> 7+ days tier = 100%)
r = await W1.c.call('GET', `/flight-bookings/${W1.b._id}/cancellation-preview`);
ok(r.j.refundPercent === 100 && r.j.refundAmount === 200, 'FLT-26 preview shows refund before confirming', JSON.stringify(r.j));
const seatsBefore = await seatsNow();
r = await W1.c.call('POST', `/flight-bookings/${W1.b._id}/cancel`);
ok(r.s === 200 && r.j.booking.status === 'CANCELLED' && r.j.refund?.status === 'REFUNDED' && r.j.refund.amount === 200, 'FLT-26/PAY-03 cancelled + refunded per tier', JSON.stringify(r.j).slice(0, 300));
ok((await seatsNow()) === seatsBefore + 1, 'FLT-26 seat released');
ok((await W1.c.call('POST', `/flight-bookings/${W1.b._id}/cancel`)).s === 409, 'cannot cancel twice (no double refund)');
ok((await W1.c.call('GET', `/refunds/${r.j.refund._id}`)).j.status === 'REFUNDED', 'PAY-03 refund status visible');
ok((await W2.c.call('GET', `/refunds/${r.j.refund._id}`)).s === 403, "can't read another user's refund");
ok((await W1.c.call('GET', '/flight-bookings?group=CANCELLED')).j.total === 1, 'FLT-25 Cancelled group');
// tier maths: 3 days before with tiers {7:100, 2:50} -> 50%
await db.collection('flightbookings').updateOne({ _id: new mongoose.Types.ObjectId(W1.b._id) }, { $set: { status: 'CONFIRMED', 'segments.0.departureTime': new Date(Date.now() + 3.5 * 86400000) } });
r = await W1.c.call('GET', `/flight-bookings/${W1.b._id}/cancellation-preview`);
ok(r.j.refundPercent === 50 && r.j.daysBeforeDeparture === 3, 'FLT-09 tier selection: 3 days -> 50%', JSON.stringify(r.j));
await db.collection('flightbookings').updateOne({ _id: new mongoose.Types.ObjectId(W1.b._id) }, { $set: { 'segments.0.departureTime': new Date(Date.now() + 0.5 * 86400000) } });
ok((await W1.c.call('GET', `/flight-bookings/${W1.b._id}/cancellation-preview`)).j.refundPercent === 0, 'FLT-09 no tier applies -> 0%');
await db.collection('flightbookings').updateOne({ _id: new mongoose.Types.ObjectId(W1.b._id) }, { $set: { status: 'CANCELLED' } });

// verification without webhook: GET /payments/:id re-checks Stripe
await W2.c.call('POST', `/bookings/flight/${W2.b._id}/accept-policies`);
const pay2 = (await W2.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W2.b._id })).j;
await hook('payment_intent.processing', { object: 'payment_intent', id: await piOf(pay2.paymentId), status: 'succeeded' }); // ignored event, only updates fake Stripe state
ok((await bookingOf(W2.b._id)).status === 'PENDING_PAYMENT', 'unrelated webhook event does not confirm');
r = await W2.c.call('GET', `/payments/${pay2.paymentId}`);
ok(r.j.status === 'SUCCEEDED' && (await bookingOf(W2.b._id)).status === 'CONFIRMED', 'PAY-01 GET /payments/:id verifies with Stripe and confirms');

// ================= FLT-23 e-ticket, FLT-29 bookings per flight, FLT-05 edits =================
let raw = await fetch(B + `/flight-bookings/${W2.b._id}/e-ticket`, { headers: { cookie: Object.entries(W2.c.jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
const pdfBuf = Buffer.from(await raw.arrayBuffer());
ok(raw.status === 200 && raw.headers.get('content-type') === 'application/pdf' && pdfBuf.subarray(0, 4).toString() === '%PDF' && pdfBuf.length > 1000, 'FLT-23 e-ticket PDF downloads', `${raw.status} ${raw.headers.get('content-type')} ${pdfBuf.length}`);
ok((await W3.c.call('GET', `/flight-bookings/${W2.b._id}/e-ticket`)).s === 403, "FLT-23 can't download someone else's e-ticket");
ok((await W4.c.call('GET', `/flight-bookings/${W4.b._id}/e-ticket`)).s === 409, 'FLT-23 no e-ticket before payment');
ok((await W2.c.call('GET', '/notifications')).j.items.some((n) => n.type === 'BOOKING_CONFIRMED' && /NP101 CAI->DXB/.test(n.message)), 'FLT-23 confirmation notification includes booking details');

r = await mod.call('GET', `/flights/${flight._id}/bookings`);
const rowW2 = r.j.items?.find((x) => x.reference === W2.b.reference);
const rowW1 = r.j.items?.find((x) => x.reference === W1.b.reference);
ok(r.s === 200 && rowW2?.status === 'CONFIRMED' && rowW2.passengers[0].fullName && rowW1?.status === 'CANCELLED' && r.j.seatsRemaining.length === 2, 'FLT-29 bookings per flight with status + seats remaining', JSON.stringify(r.j).slice(0, 300));
ok((await mod.call('GET', `/flights/${flight._id}/bookings?status=CANCELLED`)).j.items.every((x) => x.status === 'CANCELLED'), 'FLT-29 filter by status');
ok((await W2.c.call('GET', `/flights/${flight._id}/bookings`)).s === 403, 'FLT-29 passengers cannot see the passenger list');
raw = await fetch(B + `/flights/${flight._id}/passengers/export`, { headers: { cookie: Object.entries(mod.jar).map(([k, v]) => `${k}=${v}`).join('; ') } });
const csv = await raw.text();
ok(raw.status === 200 && /text\/csv/.test(raw.headers.get('content-type')) && /attachment; filename="NP101-/.test(raw.headers.get('content-disposition')) && csv.startsWith('"Reference","Status"') && csv.includes(W2.b.reference), 'FLT-29 CSV export', csv.slice(0, 200));

// FLT-05 cabin edits
const econ = (await guest.call('GET', `/flights/${flight._id}`)).j.cabins.find((c) => c.cabinClass === 'ECONOMY');
const paidBefore = (await bookingOf(W2.b._id)).totalPrice;
r = await mod.call('PATCH', `/flights/${flight._id}/cabins/${econ._id}`, { price: 250 });
ok(r.s === 200 && r.j.cabins.find((c) => c.cabinClass === 'ECONOMY').price === 250 && (await bookingOf(W2.b._id)).totalPrice === paidBefore, 'FLT-05 price change does not affect existing bookings');
const taken = econ.totalSeats - econ.seatsRemaining;
r = await mod.call('PATCH', `/flights/${flight._id}/cabins/${econ._id}`, { totalSeats: taken - 1 });
ok(r.s === 409 && /already booked or held/.test(r.j.message), 'FLT-05 cannot reduce seats below booked + held', JSON.stringify(r.j));
r = await mod.call('PATCH', `/flights/${flight._id}/cabins/${econ._id}`, { totalSeats: econ.totalSeats + 5 });
const econAfter = r.j.cabins.find((c) => c.cabinClass === 'ECONOMY');
ok(econAfter.totalSeats === econ.totalSeats + 5 && econAfter.seatsRemaining === econ.seatsRemaining + 5, 'FLT-05 adding seats increases availability');
ok((await mod.call('PATCH', `/flights/${flight._id}/cabins/${econ._id}`, { totalSeats: taken })).s === 200, 'FLT-05 reducing exactly to booked + held is allowed');

// FLT-05 schedule edits
r = await mod.call('PATCH', `/flights/${flight._id}`, { destinationAirport: 'JED' });
ok(r.s === 409, 'FLT-05 airports locked once the flight has bookings', JSON.stringify(r.j));
ok((await mod.call('PATCH', `/flights/${flight._id}`, { arrivalLocal: D('12-20T15:00') })).s === 400, 'FLT-05 new times re-validated in UTC');
r = await mod.call('PATCH', `/flights/${flight._id}`, { departureLocal: D('12-20T15:30'), arrivalLocal: D('12-20T20:45') });
ok(r.s === 200 && r.j.departureLocal === `${nextYear}-12-20T15:30:00+02:00` && r.j.durationMinutes === 195, 'FLT-05 times changed (local -> UTC)', JSON.stringify(r.j).slice(0, 200));
ok((await bookingOf(W2.b._id)).segments[0].departureTime.toISOString() === `${nextYear}-12-20T13:30:00.000Z`, 'FLT-05 booking times follow the new schedule');
ok((await W2.c.call('GET', '/notifications')).j.items.some((n) => n.type === 'FLIGHT_SCHEDULE_CHANGED'), 'FLT-05 confirmed passengers notified of time change');
ok((await W2.c.call('PATCH', `/flights/${flight._id}`, { departureLocal: D('12-20T16:00') })).s === 403, 'FLT-05 only the airline moderator can edit');
const other = (await mod.call('POST', '/flights', { ...flightBody, flightNumber: 'NP900', departureLocal: D('12-22T10:00'), arrivalLocal: D('12-22T15:00') })).j;
r = await mod.call('PATCH', `/flights/${other._id}`, { destinationAirport: 'LHR', arrivalLocal: D('12-22T14:00') });
ok(r.s === 200 && r.j.destinationAirport === 'LHR', 'FLT-05 airports editable while there are no bookings', JSON.stringify(r.j).slice(0, 200));

// paid after the hold expired -> automatic full refund
await W3.c.call('POST', `/bookings/flight/${W3.b._id}/accept-policies`);
const pay3 = (await W3.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W3.b._id })).j;
await db.collection('flightbookings').updateOne({ _id: new mongoose.Types.ObjectId(W3.b._id) }, { $set: { status: 'EXPIRED' } });
await hook('payment_intent.succeeded', { object: 'payment_intent', id: await piOf(pay3.paymentId), status: 'succeeded' });
const late = await db.collection('refunds').findOne({ bookingId: new mongoose.Types.ObjectId(W3.b._id) });
ok((await bookingOf(W3.b._id)).status === 'EXPIRED' && late?.reason === 'PAID_AFTER_EXPIRY' && late.refundPercent === 100, 'late payment on expired hold is fully refunded, not confirmed');

// FLT-06 airline cancels the flight
await W4.c.call('POST', `/bookings/flight/${W4.b._id}/accept-policies`);
const pay4 = (await W4.c.call('POST', '/payments', { bookingType: 'flight', bookingId: W4.b._id })).j;
r = await mod.call('POST', `/flights/${flight._id}/cancel`);
ok(r.s === 200 && r.j.flight.status === 'CANCELLED' && r.j.cancelledBookings >= 1 && r.j.releasedHolds >= 1, 'FLT-06 flight cancelled, bookings handled', JSON.stringify(r.j).slice(-150));
bk = await bookingOf(W2.b._id);
const r2 = await db.collection('refunds').findOne({ bookingId: bk._id });
ok(bk.status === 'CANCELLED' && bk.cancelledBy === 'AIRLINE' && r2?.refundPercent === 100 && r2.reason === 'PROVIDER_CANCELLATION', 'FLT-06/PAY-03 confirmed booking -> 100% refund');
ok((await bookingOf(W4.b._id)).status === 'EXPIRED' && (await W4.c.call('GET', `/payments/${pay4.paymentId}`)).j.status === 'CANCELLED', 'FLT-06 pending hold expired + PaymentIntent cancelled');
ok((await W2.c.call('GET', '/notifications')).j.items.some((n) => n.type === 'FLIGHT_CANCELLED'), 'GEN-01 passengers notified of cancellation');
ok((await guest.call('GET', `/flights/search?from=CAI&to=DXB&departDate=${D('12-20')}`)).j.outbound.total === 0, 'FLT-06 cancelled flight hidden from search');
ok((await mod.call('POST', `/flights/${flight._id}/cancel`)).s === 409, 'cannot cancel a flight twice');

ok((await guest.call('GET', '/flights/not-an-id')).s === 400, 'malformed id -> 400');
ok((await users[0].call('POST', '/posts', {})).s === 400, 'GEN-02 empty post body rejected with validation errors');

await db.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
