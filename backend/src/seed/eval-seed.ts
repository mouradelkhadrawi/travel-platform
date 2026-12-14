/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * FINAL EVALUATION seed (SP1_Final_Evaluation_Student_Pack.xlsx -> "Seed List").
 *
 *   npm run seed:eval -- --date 2026-12-15 --yes      wipe evaluation data + seed every row for D = 2026-12-15
 *   npm run seed:eval:reset -- --date 2026-12-15 --yes  same thing: restores everything after the evaluation
 *   npm run seed:eval:reapply -- --date 2026-12-15    right before the slot: U4 lock, S1 idle session, HOLD-F5
 *   npm run seed:eval:files                            only copy the seed images into uploads/ (other laptops)
 *
 * It boots the real NestJS app (no HTTP server) and creates bookings, payments, cancellations,
 * reviews, likes, comments, reports and admin actions through the SAME services the API uses,
 * so every counter, seat count, rating and audit entry is consistent.
 * Payments are REAL Stripe test PaymentIntents confirmed with the test card pm_card_visa.
 *
 * "--yes" is required because it deletes all non-reference data (users, bookings, posts...) first.
 * Reference data (countries, cities, airports, attractions) and cached FX rates are kept.
 */
import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'fs';
import { join } from 'path';
import { DateTime } from 'luxon';
import { Connection, Model, Types } from 'mongoose';
import { AppModule } from '../app.module';
import { AuthUser } from '../common/decorators';
import { AccountStatus, BookingStatus, CabinClass, FlightStatus, PassengerType, PostStatus, ProviderType, ReportableType, Role } from '../common/enums';
import { UPLOAD_ROOT } from '../common/uploads';
import { UsersService } from '../users/users.service';
import { AuthService } from '../auth/auth.service';
import { AdminService } from '../admin/admin.service';
import { FlightBookingsService } from '../flight-bookings/flight-bookings.service';
import { HotelBookingsService } from '../hotel-bookings/hotel-bookings.service';
import { ReviewsService } from '../hotel-bookings/reviews.service';
import { PaymentsService } from '../payments/payments.service';
import { STRIPE } from '../payments/stripe.client';
import { ItinerariesService } from '../itineraries/itineraries.service';
import { ExchangeRatesService } from '../itineraries/exchange-rates.service';
import { BlogService } from '../blog/blog.service';
import { NotificationsService } from '../notifications/notifications.module';

// ------------------------------------------------------------------ arguments
const args = process.argv.slice(2);
const arg = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const MODE = args.includes('--reapply') ? 'reapply' : args.includes('--files') ? 'files' : 'seed';
const PASSWORD = 'Eval2026!'; // every seeded account (except the admin from .env)
const DOMAIN = 'travel.test';
const REFERENCE_COLLECTIONS = new Set(['countries', 'cities', 'airports', 'attractions', 'exchangerates']);

const ASSET_DIR = join(__dirname, '..', '..', 'eval', 'assets');
const TA_DIR = join(__dirname, '..', '..', 'eval', 'ta-files');
const OUT_DIR = join(__dirname, '..', '..', 'eval', 'output');
const assetUrl = (file: string) => `/uploads/eval/${file}`;

/** Copies the seed images into uploads/eval and creates big.jpg (> 5 MB) for the upload tests. */
function copyFiles() {
  const dest = join(UPLOAD_ROOT, 'eval');
  mkdirSync(dest, { recursive: true });
  for (const f of readdirSync(ASSET_DIR)) copyFileSync(join(ASSET_DIR, f), join(dest, f));
  const big = join(TA_DIR, 'big.jpg');
  if (!existsSync(big)) {
    const base = require('fs').readFileSync(join(TA_DIR, 'valid.jpg')) as Buffer;
    writeFileSync(big, Buffer.concat([base, Buffer.alloc(6 * 1024 * 1024)])); // valid JPEG + padding = 6+ MB
  }
  console.log(`✔ images copied to ${dest}; TA test files in ${TA_DIR}`);
}

// ------------------------------------------------------------------ dates
let D: DateTime; // evaluation date, UTC midnight
const day = (n: number) => D.plus({ days: n }).toISODate()!; // "YYYY-MM-DD" of D+n
const utcDay = (n: number) => D.plus({ days: n }).toJSDate();

async function main() {
  if (MODE === 'files') return copyFiles();

  const date = arg('date');
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Give the evaluation date: --date YYYY-MM-DD');
  D = DateTime.fromISO(date, { zone: 'utc' }).startOf('day');
  if (MODE === 'seed' && !args.includes('--yes')) {
    throw new Error('This deletes all users, bookings, posts and itineraries first. Add --yes to confirm.');
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const s = new Seeder(app);
    if (MODE === 'reapply') await s.reapply();
    else await s.seed();
  } finally {
    await app.close();
  }
}

// ------------------------------------------------------------------ the seeder
class Seeder {
  private m: Record<string, Model<any>> = {};
  private config: ConfigService;
  private stripe: any;
  private users: UsersService;
  private auth: AuthService;
  private admin: AdminService;
  private flightBookings: FlightBookingsService;
  private hotelBookings: HotelBookingsService;
  private reviews: ReviewsService;
  private payments: PaymentsService;
  private itineraries: ItinerariesService;
  private fx: ExchangeRatesService;
  private blog: BlogService;
  private notifications: NotificationsService;
  private conn: Connection;
  private info: string[] = []; // lines for eval/output/EVAL_INFO.md

  constructor(private app: any) {
    for (const name of ['User', 'Session', 'Airline', 'Flight', 'Hotel', 'Room', 'RoomNight', 'FlightBooking', 'HotelBooking', 'Payment', 'Review', 'Itinerary', 'Post', 'Comment', 'Airport', 'City', 'Notification', 'AuditLog', 'Report']) {
      this.m[name] = app.get(getModelToken(name), { strict: false });
    }
    this.conn = app.get(getConnectionToken(), { strict: false });
    this.config = app.get(ConfigService);
    this.stripe = app.get(STRIPE, { strict: false });
    this.users = app.get(UsersService, { strict: false });
    this.auth = app.get(AuthService, { strict: false });
    this.admin = app.get(AdminService, { strict: false });
    this.flightBookings = app.get(FlightBookingsService, { strict: false });
    this.hotelBookings = app.get(HotelBookingsService, { strict: false });
    this.reviews = app.get(ReviewsService, { strict: false });
    this.payments = app.get(PaymentsService, { strict: false });
    this.itineraries = app.get(ItinerariesService, { strict: false });
    this.fx = app.get(ExchangeRatesService, { strict: false });
    this.blog = app.get(BlogService, { strict: false });
    this.notifications = app.get(NotificationsService, { strict: false });
  }

  private log(msg: string) {
    console.log(`✔ ${msg}`);
  }

  // ---------------------------------------------------------------- helpers
  private as(u: any): AuthUser {
    return { id: String(u._id), email: u.email, role: u.role, providerId: u.assignment ? String(u.assignment.providerId) : undefined, sessionId: 'eval-seed' };
  }

  private async user(key: string, name: string, extra: Record<string, unknown> = {}) {
    const u = await this.users.create({ email: `${key.toLowerCase()}@${DOMAIN}`, password: PASSWORD, name, termsAcceptedAt: new Date(), ...extra } as any);
    await this.m.User.updateOne({ _id: u._id }, { preferredCurrency: 'EGP' });
    return u;
  }

  private airport(iata: string) {
    return this.m.Airport.findOne({ iataCode: iata }).lean<any>();
  }

  /** Creates a flight from LOCAL departure time at the origin airport (like the moderator form). */
  private async flight(airline: any, flightNumber: string, from: any, to: any, localDate: string, localTime: string, minutes: number, cabins: any[]) {
    const dep = DateTime.fromISO(`${localDate}T${localTime}`, { zone: from.timeZone });
    return this.m.Flight.create({
      airlineId: airline._id,
      flightNumber,
      originAirport: from.iataCode,
      destinationAirport: to.iataCode,
      departureTime: dep.toUTC().toJSDate(),
      arrivalTime: dep.plus({ minutes }).toUTC().toJSDate(),
      durationMinutes: minutes,
      departureLocalDate: dep.toISODate(),
      cabins: cabins.map((c) => ({ ...c, availableSeats: c.availableSeats ?? c.totalSeats })),
      status: FlightStatus.SCHEDULED,
      airlineActive: true,
    });
  }

  private pax(name: string) {
    return { type: PassengerType.ADULT, fullName: name, dateOfBirth: '1995-05-05', documentNumber: `P${Math.floor(1e7 + Math.random() * 9e7)}` };
  }

  /** PAY-01 for real: accept policies, create the PaymentIntent, pay it with Stripe's test card, let the backend verify. */
  private async pay(u: any, type: 'flight' | 'hotel', booking: any) {
    const who = this.as(u);
    await this.payments.acceptPolicies(who, type, String(booking._id));
    const r: any = await this.payments.createPayment(who, type, String(booking._id));
    const p = await this.m.Payment.findById(r.paymentId).lean<any>();
    const pi = p.stripePaymentIntentId;
    if (this.stripe?.constructor?.name === 'FakeStripe') {
      (this.stripe as any).intents.get(pi).status = 'succeeded'; // offline test mode only
    } else {
      await this.stripe.paymentIntents.confirm(pi, { payment_method: 'pm_card_visa', return_url: 'http://localhost:3001/' });
    }
    await this.payments.syncFromStripe(pi);
    const model = type === 'flight' ? this.m.FlightBooking : this.m.HotelBooking;
    const b = await model.findById(booking._id).lean<any>();
    if (b.status !== BookingStatus.CONFIRMED) throw new Error(`Payment for ${b.reference} did not confirm (status ${b.status})`);
    return b;
  }

  private async bookFlight(u: any, flight: any, cabin = CabinClass.ECONOMY, passengers = [this.pax(u.name)]) {
    const b: any = await this.flightBookings.hold(this.as(u), { outboundFlightId: String(flight._id), outboundCabinClass: cabin, passengers } as any);
    return this.pay(u, 'flight', b);
  }

  private async bookHotel(u: any, hotel: any, rooms: any[], checkIn: string, checkOut: string) {
    const b: any = await this.hotelBookings.create(this.as(u), {
      hotelId: String(hotel._id),
      checkIn,
      checkOut,
      rooms: rooms.map((r) => ({ roomId: String(r._id), adults: 2 })),
    } as any);
    return this.pay(u, 'hotel', b);
  }

  /** Turns a paid future stay into a COMPLETED stay in the past (the nights move with it). */
  private async moveStayToPast(booking: any, checkInOffset: number, nights: number) {
    const checkIn = utcDay(checkInOffset);
    const checkOut = utcDay(checkInOffset + nights);
    await this.m.RoomNight.deleteMany({ bookingId: booking._id });
    const docs = [];
    for (const r of booking.rooms) {
      for (let i = 0; i < nights; i++) {
        docs.push({ roomId: r.roomId, hotelId: booking.hotelId, date: utcDay(checkInOffset + i), kind: 'BOOKED', bookingId: booking._id });
      }
    }
    await this.m.RoomNight.insertMany(docs);
    await this.m.HotelBooking.updateOne(
      { _id: booking._id },
      { checkIn, checkOut, nights, status: BookingStatus.COMPLETED, confirmedAt: utcDay(checkInOffset - 10), createdAt: utcDay(checkInOffset - 10) },
      { timestamps: false },
    );
  }

  /** Expired hold with its PaymentIntent cancelled (FB7 / HB3): hold -> intent -> hold time passes -> expiry job. */
  private async expiredHold(type: 'flight' | 'hotel', u: any, create: () => Promise<any>) {
    const b = await create();
    await this.payments.acceptPolicies(this.as(u), type, String(b._id));
    await this.payments.createPayment(this.as(u), type, String(b._id));
    const model = type === 'flight' ? this.m.FlightBooking : this.m.HotelBooking;
    await model.updateOne({ _id: b._id }, { holdExpiresAt: new Date(Date.now() - 11 * 60_000), createdAt: new Date(Date.now() - 12 * 60_000) }, { timestamps: false });
    if (type === 'flight') await this.flightBookings.expireHolds();
    else await this.hotelBookings.expireHolds();
    const after = await model.findById(b._id).lean<any>();
    if (after.status !== BookingStatus.EXPIRED) throw new Error(`${after.reference} did not expire`);
    return after;
  }

  private async post(u: any, title: string, body: string, tags: string[], status: PostStatus, images: string[] = [], publishedAt?: Date) {
    const p: any = await this.blog.create(this.as(u), { title, body, tags, status } as any);
    const update: any = {};
    if (images.length) update.images = images.map((f) => ({ url: assetUrl(f) }));
    if (publishedAt) Object.assign(update, { publishedAt, createdAt: publishedAt });
    if (Object.keys(update).length) await this.m.Post.updateOne({ _id: p._id }, update, { timestamps: false });
    return this.m.Post.findById(p._id).lean<any>();
  }

  private async comment(u: any, post: any, content: string) {
    await this.blog.addComment(this.as(u), String(post._id), { content } as any);
    return this.m.Comment.findOne({ postId: post._id, authorId: u._id }).sort({ createdAt: -1 }).lean<any>();
  }

  // ---------------------------------------------------------------- SEED
  async seed() {
    const platform = this.config.get<string>('booking.platformCurrency');
    if (platform !== 'EGP') throw new Error(`PLATFORM_CURRENCY must be EGP for the evaluation (it is ${platform}). Set PLATFORM_CURRENCY=EGP in backend/.env`);
    if (!this.stripe) throw new Error('STRIPE_SECRET_KEY (sk_test_...) is missing in backend/.env - confirmed bookings need real Stripe test payments');
    const fake = this.stripe.constructor?.name === 'FakeStripe';
    console.log(`\nEvaluation seed for D = ${D.toISODate()}  (Stripe: ${fake ? 'FAKE offline test mode - NOT for the evaluation' : 'real TEST mode'})\n`);

    // ---- wipe everything except reference data, then re-create the admin (A1)
    const collections = await this.conn.db!.listCollections().toArray();
    for (const c of collections) if (!REFERENCE_COLLECTIONS.has(c.name) && !c.name.startsWith('system.')) await this.conn.db!.collection(c.name).deleteMany({});
    await this.admin.onApplicationBootstrap();
    const A1 = await this.m.User.findOne({ role: Role.ADMIN }).lean<any>();
    if (!A1) throw new Error('ADMIN_EMAIL / ADMIN_PASSWORD missing in backend/.env');
    this.log('old data removed, admin A1 ready');
    copyFiles();

    // ---- REF: official ids
    const CAI = await this.airport('CAI');
    const LXR = await this.airport('LXR');
    if (!CAI || !LXR) throw new Error('Airports CAI and LXR are missing - run "npm run seed" with the official reference files first');
    const all = await this.m.Airport.find().lean<any[]>();
    const foreign = (prefer: string[], not: string[] = []) =>
      prefer.map((i) => all.find((a) => a.iataCode === i)).find((a) => a && !not.includes(a.iataCode)) ??
      all.find((a) => a.timeZone !== CAI.timeZone && !not.includes(a.iataCode))!;
    const tzAirport = foreign(['LHR', 'CDG', 'FRA', 'JFK']); // F7
    const f10Origin = foreign(['DXB', 'RUH'], [tzAirport.iataCode]); // F10/F11
    const f4Dest = foreign(['RUH', 'DXB'], [tzAirport.iataCode, f10Origin.iataCode]);
    const f3Dest = foreign(['FRA', 'CDG', 'DXB'], [tzAirport.iataCode, f10Origin.iataCode, f4Dest.iataCode]);
    const f5Dest = foreign(['CDG', 'FRA', 'JFK'], [tzAirport.iataCode, f10Origin.iataCode, f4Dest.iataCode, f3Dest.iataCode]);
    const f8Dest = foreign(['JFK', 'HND'], [f5Dest.iataCode]);
    const used = new Set([CAI, LXR, tzAirport, f10Origin, f4Dest, f3Dest, f5Dest, f8Dest].map((a) => a.iataCode));
    const emptyDest = all.find((a) => !used.has(a.iataCode)) ?? f8Dest;
    const cairo = await this.m.City.findOne({ cityId: CAI.cityId }).lean<any>();
    const luxor = await this.m.City.findOne({ cityId: LXR.cityId }).lean<any>();

    // ---- accounts
    const U1 = await this.user('U1', 'Mina Traveler');
    const U2 = await this.user('U2', 'Sara Second');
    const U3 = await this.user('U3', 'Sam Suspended');
    const U4 = await this.user('U4', 'Laila Locked');
    const U5 = await this.user('U5', 'Dina Disposable');
    const U6 = await this.user('U6', 'Hany Suspendable');
    const U7 = await this.user('U7', 'Rana Reset');
    const REV = [];
    const revNames = ['Omar Hassan', 'Nour Adel', 'Youssef Samir', 'Mariam Fawzy', 'Karim Lotfy', 'Hana Mostafa', 'Ali Tarek', 'Salma Ehab', 'Ziad Kamal', 'Farida Nabil'];
    for (let i = 0; i < revNames.length; i++) REV.push(await this.user(`R${String(i + 1).padStart(2, '0')}`, revNames[i]));
    this.log('travellers U1-U7 + 10 reviewers');

    // ---- airlines + airline moderators (AL1, AL2, AL4 / M1, M2, M5)
    const tiers = [
      { minDaysBefore: 7, refundPercent: 100 },
      { minDaysBefore: 3, refundPercent: 50 },
      { minDaysBefore: 1, refundPercent: 20 },
    ];
    const mkAirline = async (name: string, code: string, logo: string, modKey: string, modName: string) => {
      const al = await this.m.Airline.create({ name, code, logoUrl: assetUrl(logo), isActive: true, extraBaggage: { pricePerBag: 200, maxExtraBagsPerPassenger: 2 }, cancellationTiers: tiers });
      const mod = await this.user(modKey, modName, { role: Role.AIRLINE_MODERATOR, assignment: { providerType: ProviderType.AIRLINE, providerId: al._id } });
      await this.m.Airline.updateOne({ _id: al._id }, { moderatorId: mod._id });
      return { al, mod };
    };
    const { al: AL1, mod: M1 } = await mkAirline('Nile Wings', 'NW', 'logo-al1.png', 'M1', 'Ahmed Airline One');
    const { al: AL2, mod: M2 } = await mkAirline('Pyramid Air', 'PY', 'logo-al2.png', 'M2', 'Mona Airline Two');
    const { al: AL4, mod: M5 } = await mkAirline('Sahara Jet', 'SJ', 'logo-al4.png', 'M5', 'Tamer Airline Four');
    this.log('airlines AL1, AL2, AL4 with moderators M1, M2, M5');

    // ---- flights
    const std = (eco: number, bus: number, ecoSeats = 30) => [
      { cabinClass: CabinClass.ECONOMY, totalSeats: ecoSeats, price: eco, freeBags: 1, maxKgPerBag: 23 },
      { cabinClass: CabinClass.BUSINESS, totalSeats: 10, price: bus, freeBags: 2, maxKgPerBag: 32 },
    ];
    const F1 = await this.flight(AL1, 'NW101', CAI, LXR, day(5), '08:00', 65, std(1000, 2000));
    const F2 = await this.flight(AL1, 'NW102', LXR, CAI, day(9), '18:00', 65, std(1000, 2000));
    const F3 = await this.flight(AL1, 'NW201', CAI, f3Dest, day(6), '11:00', 240, [{ cabinClass: CabinClass.ECONOMY, totalSeats: 1, price: 3000, freeBags: 1, maxKgPerBag: 23 }]);
    const F4 = await this.flight(AL1, 'NW301', CAI, f4Dest, day(5), '10:00', 150, std(1000, 2500));
    const F5 = await this.flight(AL1, 'NW401', CAI, f5Dest, day(12), '07:30', 270, std(1500, 3500));
    const f6Date = DateTime.utc().plus({ days: 2 }).toISODate()!; // booked while still in the future, then moved to the past
    const F6 = await this.flight(AL1, 'NW501', CAI, LXR, f6Date, '06:00', 65, std(900, 1800));
    const F7 = await this.flight(AL1, 'NW601', CAI, tzAirport, day(10), '09:00', 300, std(4000, 9000));
    const F8 = await this.flight(AL2, 'PY101', CAI, f8Dest, day(15), '13:00', 600, std(8000, 16000));
    const F9 = await this.flight(AL4, 'SJ101', CAI, f4Dest, day(7), '15:00', 150, std(1200, 2600));
    const F10 = await this.flight(AL2, 'PY201', f10Origin, CAI, day(5), '09:00', 240, std(3000, 6000));
    const F11 = await this.flight(AL2, 'PY202', CAI, f10Origin, day(8), '20:00', 240, std(3000, 6000));
    this.log('flights F1-F11');

    // ---- flight bookings (real Stripe test payments)
    const FB1 = await this.bookFlight(U1, F4);
    const FB3 = await this.bookFlight(U2, F4);
    const FB2pre = await this.bookFlight(U1, F2);
    const cancel2: any = await this.flightBookings.cancel(this.as(U1), String(FB2pre._id)); // refund -> visible in Stripe
    const FB4 = await this.bookFlight(U6, F9);
    const FB5 = await this.bookFlight(U2, F5);
    const FB6 = await this.bookFlight(U1, F6);
    // F6 departed 10 days before D; FB6 becomes a past (completed) trip
    const f6Dep = DateTime.fromISO(`${day(-10)}T06:00`, { zone: CAI.timeZone });
    await this.m.Flight.updateOne(
      { _id: F6._id },
      { departureTime: f6Dep.toUTC().toJSDate(), arrivalTime: f6Dep.plus({ minutes: 65 }).toUTC().toJSDate(), departureLocalDate: day(-10), status: FlightStatus.DEPARTED },
    );
    await this.m.FlightBooking.updateOne(
      { _id: FB6._id },
      { 'segments.0.departureTime': f6Dep.toUTC().toJSDate(), 'segments.0.arrivalTime': f6Dep.plus({ minutes: 65 }).toUTC().toJSDate(), status: BookingStatus.COMPLETED, createdAt: utcDay(-20), confirmedAt: utcDay(-20) },
      { timestamps: false },
    );
    const FB7 = await this.expiredHold('flight', U2, () => this.flightBookings.hold(this.as(U2), { outboundFlightId: String(F1._id), outboundCabinClass: CabinClass.ECONOMY, passengers: [this.pax(U2.name)] } as any));
    this.log(`flight bookings FB1-FB7 (refund on FB2: ${cancel2?.refund?.amount ?? 0} EGP)`);

    // ---- hotels, rooms, hotel moderators (H1, H2, H4 / M3, M4)
    const hotelTiers = tiers;
    const M3 = await this.user('M3', 'Hossam Hotel One', { role: Role.HOTEL_MODERATOR, assignment: { providerType: ProviderType.HOTEL, providerId: new Types.ObjectId() } });
    const M4 = await this.user('M4', 'Yasmin Hotel Two', { role: Role.HOTEL_MODERATOR, assignment: { providerType: ProviderType.HOTEL, providerId: new Types.ObjectId() } });
    const mkHotel = async (h: any, mod?: any) => {
      const hotel = await this.m.Hotel.create({ checkInTime: '14:00', checkOutTime: '12:00', cancellationTiers: hotelTiers, isActive: true, ...h, moderatorId: mod?._id });
      if (mod) await this.m.User.updateOne({ _id: mod._id }, { assignment: { providerType: ProviderType.HOTEL, providerId: hotel._id } });
      return hotel;
    };
    const H1 = await mkHotel(
      {
        name: 'Nile View Hotel',
        address: '12 Corniche El Nil, Garden City',
        cityId: cairo.cityId,
        cityName: cairo.name,
        countryCode: cairo.countryCode,
        description: 'Four-star hotel on the Nile with river views, a rooftop pool and easy access to downtown Cairo.',
        images: ['hotel-h1-1.jpg', 'hotel-h1-2.jpg', 'hotel-h1-3.jpg'].map((f) => ({ url: assetUrl(f) })),
        starRating: 4,
        amenities: ['WiFi', 'Pool', 'Breakfast', 'Gym', 'Airport shuttle'],
      },
      M3,
    );
    const H2 = await mkHotel(
      {
        name: 'Garden City Inn',
        address: '5 Kasr El Ainy Street',
        cityId: cairo.cityId,
        cityName: cairo.name,
        countryCode: cairo.countryCode,
        description: 'Small, quiet three-star inn in Garden City.',
        images: ['hotel-h2-1.jpg', 'hotel-h2-2.jpg'].map((f) => ({ url: assetUrl(f) })),
        starRating: 3,
        amenities: ['WiFi', 'Breakfast'],
      },
      M4,
    );
    const H4 = await mkHotel({
      name: 'Luxor Temple Lodge',
      address: 'Khaled Ibn El Walid Street',
      cityId: luxor.cityId,
      cityName: luxor.name,
      countryCode: luxor.countryCode,
      description: 'Lodge a short walk from Luxor Temple.',
      images: [{ url: assetUrl('hotel-h4-1.jpg') }],
      starRating: 3,
      amenities: ['WiFi', 'Garden'],
    });
    const avail = [{ from: utcDay(1), to: utcDay(30) }];
    const room = (hotel: any, roomNumber: string, pricePerNight: number, roomType = 'Double') =>
      this.m.Room.create({ hotelId: hotel._id, roomNumber, roomType, beds: 1, maxOccupancy: 2, pricePerNight, availability: avail, isActive: true });
    const R1 = await room(H1, '101', 1000);
    const R2 = await room(H1, '102', 1500);
    const R3 = await room(H1, '103', 1200);
    const R4 = await room(H1, '104', 1100);
    const R5 = await room(H1, '105', 1000);
    const R6 = await room(H1, '106', 2000, 'Suite');
    const R7 = await room(H1, '107', 2000, 'Suite');
    const R8 = await room(H1, '108', 900, 'Single');
    await room(H2, '201', 800);
    await room(H2, '202', 800);
    await room(H4, '301', 1000);
    await room(H4, '302', 1300);
    // R5: blocked D+5..D+8 (HTL-06)
    await this.m.RoomNight.insertMany([5, 6, 7, 8].map((n) => ({ roomId: R5._id, hotelId: H1._id, date: utcDay(n), kind: 'BLOCKED' })));
    this.log('hotels H1, H2, H4 with rooms R1-R8 (+ H2/H4 rooms), R5 blocked D+5..D+8');

    // ---- hotel bookings (real Stripe)
    const HB2 = await this.bookHotel(U1, H1, [R1], day(20), day(22));
    const HB4 = await this.bookHotel(U2, H1, [R8], day(5), day(6));
    const HB5 = await this.bookHotel(U2, H1, [R4], day(6), day(7));
    const HB6pre = await this.bookHotel(U1, H1, [R2], day(10), day(11));
    await this.hotelBookings.cancel(this.as(U1), String(HB6pre._id));
    const HB1 = await this.bookHotel(U1, H1, [R7], day(25), day(27));
    await this.moveStayToPast(HB1, -6, 2); // check-out D-4, COMPLETED, no review
    const HB3 = await this.expiredHold('hotel', U7, () =>
      this.hotelBookings.create(this.as(U7), { hotelId: String(H1._id), checkIn: day(12), checkOut: day(13), rooms: [{ roomId: String(R3._id), adults: 2 }] } as any),
    );
    // RV1: 11 completed stays on R7 by different users (U5 + 10 reviewers), each with one review
    const reviewers = [U5, ...REV];
    const texts = [
      'Lovely stay, great Nile view.',
      'Clean rooms and friendly staff.',
      'Breakfast could be better.',
      'Perfect location for sightseeing.',
      'Noisy at night but comfortable.',
      'Excellent service, will come back.',
      'Pool was closed during our stay.',
      'Very good value for money.',
      'Room smaller than expected.',
      'Amazing rooftop view at sunset.',
      'Average experience overall.',
    ];
    const ratings = [5, 4, 3, 5, 3, 5, 2, 4, 3, 5, 3];
    const reviewDocs: any[] = [];
    for (let i = 0; i < reviewers.length; i++) {
      const b = await this.bookHotel(reviewers[i], H1, [R7], day(25), day(27));
      const checkIn = -80 + i * 6; // distinct past stays, all before HB1
      await this.moveStayToPast(b, checkIn, 2);
      const r: any = await this.reviews.create(this.as(reviewers[i]), String(b._id), { rating: ratings[i], text: texts[i] } as any);
      await this.m.Review.updateOne({ _id: r._id }, { createdAt: utcDay(checkIn + 3), updatedAt: utcDay(checkIn + 3) }, { timestamps: false });
      reviewDocs.push(r);
    }
    await this.reviews.recomputeRating(H1._id);
    this.log('hotel bookings HB1-HB6 + 11 reviews on H1 (RV1)');

    // ---- itineraries (I1-I7, I3c)
    const dayDoc = (city: any, notes: string, activities: any[] = [], budgets: any[] = []) => ({ cityId: city.cityId, cityName: city.name, notes, activities, budgets });
    const mkIt = async (owner: any, title: string, startOffset: number, visibility: 'PUBLIC' | 'PRIVATE', days: any[], transport: (ds: any[]) => any[] = () => []) => {
      const it = await this.m.Itinerary.create({
        ownerId: owner._id,
        title,
        countries: [cairo.countryCode],
        startDate: utcDay(startOffset),
        visibility,
        days: days.map((d, i) => ({ ...d, order: i + 1 })),
      });
      const tc = transport(it.days);
      if (tc.length) await this.m.Itinerary.updateOne({ _id: it._id }, { transportCosts: tc });
      return it;
    };
    const act = (name: string, time: string, cost?: number, costCurrency?: string, images: string[] = []) => ({
      name,
      time,
      description: `${name} - planned visit.`,
      ...(cost !== undefined ? { cost, costCurrency } : {}),
      images: images.map((f) => ({ url: assetUrl(f) })),
    });
    const I1 = await mkIt(U1, 'Cairo and Luxor Highlights', 5, 'PRIVATE', [
      dayDoc(cairo, 'Arrive and explore downtown.', [act('Egyptian Museum', '10:00')]),
      dayDoc(cairo, 'Pyramids day.', [act('Giza Pyramids', '09:00')]),
      dayDoc(luxor, 'Fly to Luxor, east bank.', [act('Karnak Temple', '15:00')]),
      dayDoc(luxor, 'West bank tombs.', [act('Valley of the Kings', '08:00')]),
    ]);
    const I2 = await mkIt(
      U1,
      'Nile Cruise Adventure',
      10,
      'PUBLIC',
      [
        dayDoc(cairo, 'Start in Cairo.', [act('Khan El Khalili Bazaar', '17:00', 300, 'EGP', ['activity-i2-1.jpg'])], [{ category: 'FOOD', amount: 600, currency: 'EGP' }]),
        dayDoc(luxor, 'Board the cruise in Luxor.', [act('Luxor Temple at night', '19:00', 400, 'EGP', ['activity-i2-2.jpg'])], [{ category: 'ACCOMMODATION', amount: 3000, currency: 'EGP' }]),
        dayDoc(luxor, 'Sail on the Nile.', [act('Felucca ride', '16:00', 250, 'EGP')], [{ category: 'FOOD', amount: 500, currency: 'EGP' }]),
        dayDoc(luxor, 'Edfu and Kom Ombo.', [act('Edfu Temple', '09:00', 350, 'EGP')], [{ category: 'IN_CITY_TRANSPORT', amount: 200, currency: 'EGP' }]),
        dayDoc(cairo, 'Back to Cairo.', [act('Nile dinner cruise', '20:00', 900, 'EGP')], [{ category: 'FOOD', amount: 700, currency: 'EGP' }]),
      ],
      (ds) => [
        { mode: 'FLIGHT', fromCityId: cairo.cityId, toCityId: luxor.cityId, fromCityName: cairo.name, toCityName: luxor.name, amount: 1000, currency: 'EGP', dayId: ds[1]._id },
        { mode: 'TRAIN', fromCityId: luxor.cityId, toCityId: cairo.cityId, fromCityName: luxor.name, toCityName: cairo.name, amount: 450, currency: 'EGP', dayId: ds[4]._id },
      ],
    );
    const sixty = Array.from({ length: 60 }, (_, i) => dayDoc(i < 30 ? cairo : luxor, `Day ${i + 1} of the grand tour.`, i === 0 ? [act('Welcome dinner', '20:00')] : []));
    const I3 = await mkIt(U1, '60 Day Grand Egypt Tour', 3, 'PUBLIC', sixty);
    const I3c: any = await this.itineraries.clone(this.as(U2), String(I3._id));
    const I4 = await mkIt(
      U1,
      'Budget Test Trip',
      6,
      'PRIVATE',
      [
        dayDoc(cairo, 'Budget day in Cairo.', [act('Pyramids entry', '09:00', 700, 'EGP')], [
          { category: 'FOOD', amount: 500, currency: 'EGP' },
          { category: 'ACCOMMODATION', amount: 2000, currency: 'EGP' },
          { category: 'IN_CITY_TRANSPORT', amount: 300, currency: 'EGP' },
        ]),
        dayDoc(luxor, 'Travel day.'),
      ],
      (ds) => [{ mode: 'FLIGHT', fromCityId: cairo.cityId, toCityId: luxor.cityId, fromCityName: cairo.name, toCityName: luxor.name, amount: 1000, currency: 'EGP', dayId: ds[1]._id }],
    );
    const I5 = await mkIt(U1, 'Mixed Currency Trip', 7, 'PRIVATE', [
      dayDoc(cairo, 'One day, two currencies.', [act('Private guided tour', '10:00', 50, 'USD')], [{ category: 'FOOD', amount: 1000, currency: 'EGP' }]),
    ]);
    const I6 = await mkIt(U5, 'Cairo Weekend Escape', 14, 'PUBLIC', [dayDoc(cairo, 'Old Cairo walk.', [act('Coptic Cairo', '10:00')]), dayDoc(cairo, 'Citadel.', [act('Saladin Citadel', '09:00')])]);
    const I7 = await mkIt(U2, 'Luxor Temples in Three Days', 16, 'PUBLIC', [
      dayDoc(luxor, 'East bank.', [act('Karnak Temple', '08:00')]),
      dayDoc(luxor, 'West bank.', [act('Hatshepsut Temple', '08:00')]),
      dayDoc(luxor, 'Balloon ride.', [act('Hot air balloon', '05:00')]),
    ]);
    this.log('itineraries I1-I7 + I3c (U2 clone of I3)');

    // ---- FX1: cache today's rates (needs FXRATES_API_KEY + internet)
    for (const base of ['EGP', 'USD', 'EUR']) {
      try {
        const r = await this.fx.getRates(base);
        this.log(`FX rates cached for ${base} (rate date ${r.rateDate ?? 'n/a'}${r.stale ? ', STALE' : ''})`);
      } catch (e) {
        console.warn(`⚠ FX rates for ${base} could not be fetched: ${(e as Error).message}. Run the seed again with internet + FXRATES_API_KEY.`);
      }
    }

    // ---- blog
    const P1 = await this.post(U1, 'My Upcoming Egypt Plans', 'Draft notes about my next trip to Egypt.', ['egypt', 'plans'], PostStatus.DRAFT, ['post-p1-1.jpg']);
    const P2 = await this.post(U1, 'Sailing the Nile: A Week to Remember', 'We sailed from Luxor to Aswan and loved every minute of the Nile cruise.', ['egypt', 'nile'], PostStatus.PUBLISHED, ['post-p2-1.jpg', 'post-p2-2.jpg'], utcDay(-12));
    const P3 = await this.post(U2, 'First Time in Cairo', 'Tips for a first visit to Cairo: traffic, food and the pyramids.', ['cairo', 'tips'], PostStatus.PUBLISHED, [], utcDay(-9));
    await this.comment(U2, P2, 'Beautiful photos, the Nile looks amazing!'); // C1
    await this.blog.like(this.as(U2), String(P2._id)); // L1
    await this.comment(U5, P2, 'Which cruise company did you use?'); // U5 comment on P2
    const C2 = await this.comment(U7, P2, 'This trip is overrated, do not go.'); // reported (REP2)
    const C3 = await this.comment(REV[0], P2, 'Totally fake post, nobody believes this.'); // MOD1, not reported
    // P4-P14: 11 "Luxor" posts by different authors; score = likes + comments, distinct except P13 = P14
    const authors = [U6, ...REV];
    const scores = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 3];
    const pool = [U1, U2, U3, U4, U5, U6, U7, ...REV];
    const luxorPosts: any[] = [];
    for (let i = 0; i < authors.length; i++) {
      const n = i + 4;
      const p = await this.post(
        authors[i],
        `Luxor Diary ${n}: ${['Temples at Dawn', 'Valley of the Kings', 'Balloon Over Luxor', 'Karnak by Night', 'West Bank Walk', 'Luxor Food Tour', 'Nile Sunset', 'Hatshepsut Temple', 'Luxor Museum', 'Felucca Day', 'Luxor on a Budget'][i]}`,
        `My experience in Luxor, part ${n}. Luxor is full of history and great people.`,
        ['luxor', 'egypt'],
        PostStatus.PUBLISHED,
        [],
        utcDay(-30 + i), // P14 (i=10) is newer than P13 (i=9)
      );
      const others = pool.filter((u) => String(u._id) !== String(authors[i]._id));
      await this.comment(others[0], p, `Great read about Luxor (${n}).`);
      for (let k = 1; k < scores[i]; k++) await this.blog.like(this.as(others[k]), String(p._id));
      luxorPosts.push(p);
    }
    const P15 = await this.post(U5, 'Alone in Cairo', 'Travelling solo in Cairo was easier than I expected.', ['cairo', 'solo'], PostStatus.PUBLISHED, [], utcDay(-5));
    const [P4, P5, P6] = luxorPosts;
    this.log('blog posts P1-P15, comments C1-C3, like L1 and the Luxor search set');

    // ---- REP1-REP4: open reports by different users
    await this.blog.report(this.as(U1), { targetType: ReportableType.POST, targetId: String(P5._id), reason: 'Spam / advertising' } as any);
    await this.blog.report(this.as(U2), { targetType: ReportableType.COMMENT, targetId: String(C2._id), reason: 'Offensive comment' } as any);
    await this.blog.report(this.as(U6), { targetType: ReportableType.REVIEW, targetId: String(reviewDocs[6]._id), reason: 'Fake review' } as any);
    await this.blog.report(this.as(U7), { targetType: ReportableType.ITINERARY, targetId: String(I7._id), reason: 'Copied content' } as any);
    this.log('reports REP1-REP4 (post P5, comment C2, a review, itinerary I7)');

    // ---- LOG1 + U3: real admin actions -> audit log
    const adminUser = this.as(A1);
    await this.admin.setAccountStatus(adminUser, String(U3._id), true, 'Repeated spam');
    await this.admin.setAccountStatus(adminUser, String(REV[9]._id), true, 'Under review');
    await this.admin.setAccountStatus(adminUser, String(REV[9]._id), false);
    this.log('U3 suspended; 3 admin actions in the audit log');

    // ---- NOT1: U1 unread notifications (confirmation + cancellation/refund already created by the services)
    await this.notifications.notify(U1._id, {
      type: 'SCHEDULE_CHANGED',
      title: `Flight ${F4.flightNumber} schedule changed`,
      message: `${F4.flightNumber} now departs 30 minutes later. Your booking ${FB1.reference} is still confirmed.`,
      link: `/bookings/flights/${FB1._id}`,
    });
    await this.m.Notification.updateMany({ userId: U1._id }, { read: false });

    // ---- time-sensitive rows (also re-run "seed:eval:reapply" right before the slot)
    await this.reapply({ U2, U4, U7, F5 });

    // ---- write the cheat sheet
    const fmt = (d: Date, tz: string) => `${DateTime.fromJSDate(d, { zone: tz }).toFormat('yyyy-MM-dd HH:mm')} local (${tz}) = ${DateTime.fromJSDate(d, { zone: 'utc' }).toFormat('yyyy-MM-dd HH:mm')} UTC`;
    const f7 = await this.m.Flight.findById(F7._id).lean<any>();
    const accounts: [string, any, string][] = [
      ['A1 Admin', A1, 'admin (password from backend/.env)'],
      ['U1 Traveler - main', U1, ''],
      ['U2 Traveler - second', U2, ''],
      ['U3 Suspended', U3, 'login must fail (suspended)'],
      ['U4 Locked', U4, 'locked 15 min - run reapply right before the slot'],
      ['U5 Disposable', U5, 'deactivation test'],
      ['U6 For suspension', U6, ''],
      ['U7 For admin reset', U7, ''],
      ['M1 Airline mod (AL1 Nile Wings)', M1, ''],
      ['M2 Airline mod (AL2 Pyramid Air)', M2, ''],
      ['M3 Hotel mod (H1 Nile View Hotel)', M3, ''],
      ['M4 Hotel mod (H2 Garden City Inn)', M4, ''],
      ['M5 Airline mod (AL4 Sahara Jet)', M5, ''],
      ...REV.map((r, i) => [`Reviewer ${i + 1}`, r, i === 9 ? 'was suspended + reactivated (audit log)' : 'hotel review author'] as [string, any, string]),
    ];
    const refOf = async (b: any, model = this.m.FlightBooking) => (await model.findById(b._id).lean<any>())?.reference;
    this.info.push(
      `# Evaluation data – D = ${D.toISODate()}`,
      '',
      `Generated ${new Date().toISOString()} by \`npm run seed:eval\`. Stripe: ${fake ? 'FAKE (offline test only)' : 'real TEST mode'}.`,
      '',
      '## Accounts (give this table to the evaluator)',
      '',
      '| Seed ID | Email | Password | Note |',
      '| --- | --- | --- | --- |',
      ...accounts.map(([k, u, note]) => `| ${k} | ${u.email} | ${u.role === Role.ADMIN ? '(ADMIN_PASSWORD in .env)' : PASSWORD} | ${note} |`),
      '',
      '**Prepared for live use (NOT seeded):**',
      `- ACC-S01 live registration: \`newtraveler@${DOMAIN}\` / \`${PASSWORD}\``,
      `- NEW-MOD (ADM-S01): \`newmoderator@${DOMAIN}\`, temporary password \`TempPass2026!\``,
      '- AL3 (new airline): name "Delta Nile Air", code "DN", logo `backend/eval/ta-files/airline-logo.png`',
      `- H3 (new hotel): "Cairo Tower Suites", 1 Gezira Street, ${cairo.name}, photo \`backend/eval/ta-files/hotel-photo.jpg\``,
      '',
      '## Flights',
      '',
      '| Seed ID | Flight | Route | Departs (local) | Notes |',
      '| --- | --- | --- | --- | --- |',
      ...([
        ['F1', F1, 'Economy 1,000 (1 bag 23 kg), Business 2,000'],
        ['F2', F2, 'return of F1'],
        ['F3', F3, 'exactly 1 Economy seat'],
        ['F4', F4, 'FB1 (U1) + FB3 (U2)'],
        ['F5', F5, 'FB5 (U2) + HOLD-F5'],
        ['F6', F6, 'DEPARTED (FB6)'],
        ['F7', F7, 'time-zone flight'],
        ['F8', F8, 'AL2 - other airline'],
        ['F9', F9, 'AL4, FB4 (U6)'],
        ['F10', F10, 'AL2 -> Cairo'],
        ['F11', F11, 'AL2 Cairo ->'],
      ] as [string, any, string][]).map(([k, f, n]) => `| ${k} | ${f.flightNumber} | ${f.originAirport} → ${f.destinationAirport} | ${k === 'F6' ? day(-10) : f.departureLocalDate} | ${n} |`),
      '',
      `**F7 time zones (GEN-S04):** departs ${fmt(f7.departureTime, CAI.timeZone)}; arrives ${fmt(f7.arrivalTime, tzAirport.timeZone)}.`,
      '',
      `**EMPTY search (FLT-S05 / GEN-S02):** ${CAI.iataCode} → ${emptyDest.iataCode} on ${day(5)} has no flights.`,
      '',
      '## Bookings',
      '',
      `- FB1 ${await refOf(FB1)} (U1, F4, Confirmed – never cancel) · FB2 ${await refOf(FB2pre)} (U1, Cancelled, refunded) · FB3 ${await refOf(FB3)} (U2, F4, 1,000 → cancel refunds 500)`,
      `- FB4 ${await refOf(FB4)} (U6, F9) · FB5 ${await refOf(FB5)} (U2, F5) · FB6 ${await refOf(FB6)} (U1, past) · FB7 ${FB7.reference} (U2, Expired)`,
      `- HB1 ${await refOf(HB1, this.m.HotelBooking)} (U1, R7, completed, no review) · HB2 ${await refOf(HB2, this.m.HotelBooking)} (U1, R1, ${day(20)}–${day(22)} – never cancel)`,
      `- HB3 ${HB3.reference} (U7, Expired) · HB4 ${await refOf(HB4, this.m.HotelBooking)} (U2, R8, 900 → cancel refunds 450) · HB5 ${await refOf(HB5, this.m.HotelBooking)} (U2, R4) · HB6 ${await refOf(HB6pre, this.m.HotelBooking)} (U1, Cancelled)`,
      '',
      '## Itineraries and posts',
      '',
      `- I1 ${I1._id} · I2 ${I2._id} ("Nile") · I3 ${I3._id} (60 days) · I3c ${I3c._id} · I4 ${I4._id} (4,500 EGP) · I5 ${I5._id} · I6 ${I6._id} · I7 ${I7._id}`,
      `- P1 ${P1._id} (draft) · P2 ${P2._id} · P3 ${P3._id} · P4 ${P4._id} · P5 ${P5._id} (reported) · P6 ${P6._id} (moderate directly) · P13 ${luxorPosts[9]._id} / P14 ${luxorPosts[10]._id} (same score) · P15 ${P15._id}`,
      `- C2 ${C2._id} (reported) · C3 ${C3._id} (moderate directly)`,
      '',
      '## FX failure test (FXF)',
      '',
      'Set `FXRATES_BASE_URL=https://invalid.fxratesapi.invalid` in backend/.env and restart the backend → budgets use the cached rates and show "stale". Put the real URL back afterwards.',
      '',
      '## Test files (IMG)',
      '',
      '`backend/eval/ta-files/`: valid.jpg, valid.png, doc.pdf, big.jpg (> 5 MB), image-1..6.jpg, airline-logo.png, hotel-photo.jpg',
      '',
    );
    mkdirSync(OUT_DIR, { recursive: true });
    const file = join(OUT_DIR, 'EVAL_INFO.md');
    writeFileSync(file, this.info.join('\n'));
    console.log(`\n✅ Evaluation data ready. Cheat sheet: ${file}\n`);
  }

  // ---------------------------------------------------------------- REAPPLY (right before the slot)
  async reapply(ctx?: { U2: any; U4: any; U7: any; F5: any }) {
    const byKey = (k: string) => this.m.User.findOne({ email: `${k.toLowerCase()}@${DOMAIN}` }).lean<any>();
    const U2 = ctx?.U2 ?? (await byKey('U2'));
    const U4 = ctx?.U4 ?? (await byKey('U4'));
    const U7 = ctx?.U7 ?? (await byKey('U7'));
    const F5 = ctx?.F5 ?? (await this.m.Flight.findOne({ flightNumber: 'NW401' }).lean<any>());
    if (!U2 || !U4 || !U7 || !F5) throw new Error('Seed data not found - run "npm run seed:eval -- --date ... --yes" first');

    // U4: 5 real failed logins -> locked for 15 minutes
    await this.m.User.updateOne({ _id: U4._id }, { failedLoginAttempts: 0, $unset: { lockUntil: 1 } });
    for (let i = 0; i < 5; i++) await this.auth.login({ email: U4.email, password: 'wrong-password-1' } as any, { ip: '127.0.0.1', userAgent: 'eval-seed' }).catch(() => undefined);
    const u4 = await this.m.User.findById(U4._id).select('+lockUntil').lean<any>();
    this.log(`U4 locked until ${u4.lockUntil?.toISOString()}`);

    // S1: a U2 session whose last activity was 31 minutes ago
    const res: any = await this.auth.login({ email: U2.email, password: PASSWORD } as any, { ip: '127.0.0.1', userAgent: 'eval-seed S1' });
    const session = await this.m.Session.findOne({ userId: U2._id, userAgent: 'eval-seed S1' }).sort({ createdAt: -1 }).lean<any>();
    await this.m.Session.updateOne({ _id: session._id }, { lastActivityAt: new Date(Date.now() - 31 * 60_000) });
    mkdirSync(OUT_DIR, { recursive: true });
    const cookieFile = join(OUT_DIR, 'S1_COOKIES.txt');
    writeFileSync(
      cookieFile,
      [
        `S1 - U2 session idle for 31 minutes (created ${new Date().toISOString()})`,
        '',
        'In Chrome: open http://localhost:3001, F12 -> Application -> Cookies -> http://localhost:3001, add:',
        `access_token   = ${res.accessToken}   (path /)`,
        `refresh_token  = ${res.refreshToken}   (path /api/auth)`,
        'Then reload any page: the session is rejected because it was inactive for more than 30 minutes.',
        '',
        'Or with curl:',
        `curl -i http://localhost:3000/api/auth/me --cookie "access_token=${res.accessToken}"`,
        `curl -i -X POST http://localhost:3000/api/auth/refresh --cookie "refresh_token=${res.refreshToken}"`,
        '',
      ].join('\n'),
    );
    this.log(`S1 idle session for U2 (cookies in ${cookieFile})`);

    // HOLD-F5: a fresh 10-minute Pending Payment hold on F5
    const hold: any = await this.flightBookings.hold(this.as(U7), { outboundFlightId: String(F5._id), outboundCabinClass: CabinClass.ECONOMY, passengers: [this.pax(U7.name)] } as any);
    this.log(`HOLD-F5 ${hold.reference} (U7) expires at ${hold.holdExpiresAt.toISOString()}`);
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(`\n✖ ${e.message}\n`);
    process.exit(1);
  });
