import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { randomInt } from 'crypto';
import type Stripe from 'stripe';
import { Payment, PaymentDocument, Refund } from './schemas/payment.schemas';
import { FlightBooking } from '../flight-bookings/schemas/flight-booking.schema';
import { HotelBooking } from '../hotel-bookings/schemas/hotel-booking.schemas';
import { Room, RoomNight } from '../hotels/schemas/hotel.schemas';
import { AuthUser } from '../common/decorators';
import { BookingStatus, PaymentStatus, RefundStatus, Role } from '../common/enums';
import { money } from '../common/utils/refund';
import { NotificationsService } from '../notifications/notifications.module';
import { STRIPE, StripeLike, toMinorUnits } from './stripe.client';

export type BookingType = 'flight' | 'hotel';

/** Fields every booking type shares - enough for payments to work on both. */
interface PayableBooking {
  _id: Types.ObjectId;
  userId: Types.ObjectId;
  reference: string;
  status: BookingStatus;
  holdExpiresAt?: Date;
  totalPrice: number;
  currency: string;
  paymentId?: Types.ObjectId;
  policyAcceptance?: { acceptedAt: Date; policySnapshot: Record<string, unknown> };
}

export interface RefundRequest {
  bookingType: BookingType;
  bookingId: Types.ObjectId | string;
  percent: number; // 0-100
  reason: 'USER_CANCELLATION' | 'PROVIDER_CANCELLATION' | 'PAID_AFTER_EXPIRY';
  policyApplied?: Record<string, unknown>;
}

/**
 * PAY-01/02/03 (Stripe TEST mode).
 *
 * Flow: policies -> accept-policies -> POST /payments (PaymentIntent, clientSecret to the frontend,
 * card entered in Stripe Elements - card data NEVER reaches us) -> Stripe confirms ->
 * webhook (or GET /payments/:id, which re-checks with Stripe) -> booking CONFIRMED.
 *
 * A booking is confirmed ONLY after the backend itself has seen status "succeeded" from Stripe.
 */
@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);

  constructor(
    @Inject(STRIPE) private readonly stripe: StripeLike | null,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(Refund.name) private readonly refunds: Model<Refund>,
    @InjectModel(FlightBooking.name) private readonly flightBookings: Model<FlightBooking>,
    @InjectModel(HotelBooking.name) private readonly hotelBookings: Model<HotelBooking>,
    @InjectModel(RoomNight.name) private readonly roomNights: Model<RoomNight>,
    @InjectModel(Room.name) private readonly rooms: Model<Room>,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  private get client(): StripeLike {
    if (!this.stripe) throw new ServiceUnavailableException('Payments are not configured (set a Stripe TEST key in .env)');
    return this.stripe;
  }

  private bookingModel(type: BookingType) {
    if (type !== 'flight' && type !== 'hotel') throw new BadRequestException('type must be flight or hotel');
    return (type === 'flight' ? this.flightBookings : this.hotelBookings) as unknown as Model<PayableBooking>;
  }

  /** ACC-11: only the booking's owner may pay for it or see its policies. */
  private async ownBooking(user: AuthUser, type: BookingType, id: string) {
    const b = await this.bookingModel(type).findById(id);
    if (!b) throw new NotFoundException('Booking not found');
    if (String(b.userId) !== user.id) throw new ForbiddenException('You do not have access to this booking');
    return b;
  }

  private assertPayable(b: PayableBooking) {
    if (b.status !== BookingStatus.PENDING_PAYMENT) throw new ConflictException(`Booking is ${b.status.toLowerCase()}, it can no longer be paid`);
    if (!b.holdExpiresAt || b.holdExpiresAt <= new Date()) throw new ConflictException('The 10-minute hold has expired - please book again');
  }

  // ===================================== PAY-02 =====================================

  /** Policies the user must accept: per flight leg (cancellation tiers + baggage) or hotel snapshot. */
  private policySnapshot(type: BookingType, b: PayableBooking): Record<string, unknown> {
    if (type === 'flight') {
      const fb = b as unknown as FlightBooking;
      return {
        legs: fb.segments.map((s) => ({
          flightNumber: s.flightNumber,
          route: `${s.originAirport} -> ${s.destinationAirport}`,
          ...(s.policySnapshot ?? {}),
        })),
        note: 'For a round trip, the outbound flight\'s cancellation tiers decide the refund (FLT-12a).',
      };
    }
    return (b as unknown as HotelBooking).policySnapshot ?? {};
  }

  async getPolicies(user: AuthUser, type: BookingType, id: string) {
    const b = await this.ownBooking(user, type, id);
    return {
      bookingType: type,
      bookingId: b._id,
      reference: b.reference,
      status: b.status,
      totalPrice: b.totalPrice,
      currency: b.currency,
      holdExpiresAt: b.holdExpiresAt,
      policies: this.policySnapshot(type, b),
      accepted: b.policyAcceptance ? { acceptedAt: b.policyAcceptance.acceptedAt } : null,
    };
  }

  /** Stores the acceptance with a timestamp + exactly what was accepted. Required before paying. */
  async acceptPolicies(user: AuthUser, type: BookingType, id: string) {
    const b = await this.ownBooking(user, type, id);
    this.assertPayable(b);
    const policyAcceptance = { acceptedAt: new Date(), policySnapshot: this.policySnapshot(type, b) };
    await this.bookingModel(type).updateOne({ _id: b._id, status: BookingStatus.PENDING_PAYMENT }, { policyAcceptance });
    return { accepted: true, acceptedAt: policyAcceptance.acceptedAt };
  }

  // ===================================== PAY-01 =====================================

  /** Creates (or reuses) the PaymentIntent and returns the clientSecret for Stripe Elements. */
  async createPayment(user: AuthUser, type: BookingType, bookingId: string) {
    const b = await this.ownBooking(user, type, bookingId);
    this.assertPayable(b);
    if (!b.policyAcceptance) throw new BadRequestException('You must accept the booking policies before paying (PAY-02)');

    // Reuse the existing intent: a double click or a retry after a failed card must not create a second charge.
    if (b.paymentId) {
      const existing = await this.payments.findById(b.paymentId);
      if (existing?.stripePaymentIntentId && [PaymentStatus.PENDING, PaymentStatus.FAILED].includes(existing.status)) {
        const pi = await this.client.paymentIntents.retrieve(existing.stripePaymentIntentId);
        if (pi.status === 'succeeded') {
          await this.handleSucceeded(pi.id);
          throw new ConflictException('This booking is already paid');
        }
        if (pi.status !== 'canceled') {
          if (existing.status === PaymentStatus.FAILED) {
            existing.status = PaymentStatus.PENDING; // retry (PAY-01)
            await existing.save();
          }
          return this.paymentResponse(existing, pi.client_secret);
        }
      }
    }

    const currency = b.currency.toUpperCase();
    const payment = await this.payments.create({
      bookingType: type,
      bookingId: b._id,
      userId: b.userId,
      amount: b.totalPrice,
      currency,
    });
    try {
      const pi = await this.client.paymentIntents.create(
        {
          amount: toMinorUnits(b.totalPrice, currency),
          currency: currency.toLowerCase(),
          automatic_payment_methods: { enabled: true },
          description: `Booking ${b.reference}`,
          metadata: { bookingType: type, bookingId: String(b._id), paymentId: payment.id, reference: b.reference },
        },
        { idempotencyKey: `pi-${payment.id}` },
      );
      payment.stripePaymentIntentId = pi.id;
      await payment.save();
      await this.bookingModel(type).updateOne({ _id: b._id }, { paymentId: payment._id });
      return this.paymentResponse(payment, pi.client_secret);
    } catch (e) {
      payment.status = PaymentStatus.FAILED;
      payment.failureReason = 'Could not reach the payment provider';
      await payment.save();
      this.logger.error(`PaymentIntent creation failed: ${(e as Error).message}`);
      throw new ServiceUnavailableException('Payment provider unavailable, please try again');
    }
  }

  private paymentResponse(p: PaymentDocument, clientSecret: string | null) {
    return {
      paymentId: p.id,
      status: p.status,
      amount: p.amount,
      currency: p.currency,
      clientSecret, // the frontend passes this to Stripe Elements / stripe.confirmPayment()
    };
  }

  /** PAY-01: payment status; while PENDING it is re-checked with Stripe (no webhook needed locally). */
  async getPayment(user: AuthUser, id: string) {
    let p = await this.payments.findById(id);
    if (!p) throw new NotFoundException('Payment not found');
    if (String(p.userId) !== user.id && user.role !== Role.ADMIN) throw new ForbiddenException('You do not have access to this payment');
    if (p.status === PaymentStatus.PENDING && p.stripePaymentIntentId && this.stripe) {
      await this.syncFromStripe(p.stripePaymentIntentId);
      p = (await this.payments.findById(id))!;
    }
    const { stripePaymentIntentId: _hidden, ...rest } = p.toObject();
    return rest;
  }

  /** Reads the real state from Stripe and applies it - the "backend verifies" part of PAY-01. */
  async syncFromStripe(paymentIntentId: string) {
    const pi = await this.client.paymentIntents.retrieve(paymentIntentId);
    if (pi.status === 'succeeded') return this.handleSucceeded(pi.id);
    if (pi.status === 'requires_payment_method' && pi.last_payment_error) return this.handleFailed(pi.id, pi.last_payment_error.message);
    if (pi.status === 'canceled') {
      await this.payments.updateOne({ stripePaymentIntentId: pi.id, status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] } }, { status: PaymentStatus.CANCELLED });
    }
  }

  /**
   * Payment succeeded. Two atomic, conditional updates make this safe to run twice
   * (webhook + GET /payments/:id) and safe against the expiry job running at the same moment.
   */
  async handleSucceeded(paymentIntentId: string) {
    const payment = await this.payments.findOneAndUpdate(
      { stripePaymentIntentId: paymentIntentId, status: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.CANCELLED] } },
      { status: PaymentStatus.SUCCEEDED, paidAt: new Date(), $unset: { failureReason: 1 } },
      { new: true },
    );
    if (!payment) return; // already processed
    const type = payment.bookingType as BookingType;

    const booking = await this.bookingModel(type).findOneAndUpdate(
      { _id: payment.bookingId, status: BookingStatus.PENDING_PAYMENT },
      { status: BookingStatus.CONFIRMED, confirmedAt: new Date(), paymentId: payment._id, $unset: { holdExpiresAt: 1 } },
      { new: true },
    );

    if (!booking) {
      // Money arrived after the hold expired (or the booking was cancelled): give it all back.
      this.logger.warn(`Payment ${payment.id} succeeded for a booking that is no longer pending - refunding`);
      await this.refund({ bookingType: type, bookingId: payment.bookingId, percent: 100, reason: 'PAID_AFTER_EXPIRY' });
      await this.notifications.notify(payment.userId, {
        type: 'PAYMENT_REFUNDED',
        title: 'Payment received too late',
        message: 'Your booking hold had already expired, so the full amount is being refunded.',
      });
      return;
    }

    if (type === 'flight') await this.issueTickets(booking._id);
    if (type === 'hotel') {
      // HTL-17/18: held nights become booked; rooms that were ever reserved can no longer be deleted (HTL-06)
      await this.roomNights.updateMany({ bookingId: booking._id, kind: 'HELD' }, { kind: 'BOOKED', $unset: { expiresAt: 1 } });
      const roomIds = ((booking as unknown as HotelBooking).rooms ?? []).map((r) => r.roomId);
      await this.rooms.updateMany({ _id: { $in: roomIds } }, { everReserved: true });
    }

    const details =
      type === 'flight'
        ? ((booking as unknown as FlightBooking).segments ?? [])
            .map((s) => `${s.flightNumber} ${s.originAirport}->${s.destinationAirport} ${s.departureTime.toISOString().slice(0, 10)}`)
            .join(', ')
        : `${(booking as unknown as HotelBooking).hotelName ?? 'Hotel'}, ${(booking as unknown as HotelBooking).nights ?? ''} night(s)`;
    await this.notifications.notify(booking.userId, {
      type: 'BOOKING_CONFIRMED',
      title: `Booking ${booking.reference} confirmed`,
      message: `${details}. Paid ${payment.amount} ${payment.currency}.${type === 'flight' ? ' Your e-ticket is ready to download.' : ''}`,
      link: `/bookings/${type === 'flight' ? 'flights' : 'hotels'}/${booking._id}`,
    });
  }

  /** FLT-23: a 13-digit ticket number per passenger, issued only on confirmation. */
  private async issueTickets(bookingId: Types.ObjectId) {
    const b = await this.flightBookings.findById(bookingId);
    if (!b) return;
    for (const p of b.passengers) {
      if (!p.ticketNumber) p.ticketNumber = Array.from({ length: 13 }, () => randomInt(10)).join('');
    }
    await b.save();
  }

  /** PAY-01: failed payment -> booking stays PENDING_PAYMENT, user may retry until the hold expires. */
  async handleFailed(paymentIntentId: string, reason?: string) {
    const p = await this.payments.findOneAndUpdate(
      { stripePaymentIntentId: paymentIntentId, status: PaymentStatus.PENDING },
      { status: PaymentStatus.FAILED, failureReason: reason ?? 'Payment failed' },
      { new: true },
    );
    if (p) {
      await this.notifications.notify(p.userId, {
        type: 'PAYMENT_FAILED',
        title: 'Payment failed',
        message: `${reason ?? 'Your payment did not go through'}. You can retry before the hold expires.`,
      });
    }
  }

  /** Called by the hold-expiry jobs: cancel the PaymentIntent so it can't be paid any more (PAY-01). */
  async cancelForExpiredBooking(paymentId?: Types.ObjectId) {
    if (!paymentId || !this.stripe) return;
    const p = await this.payments.findById(paymentId);
    if (!p?.stripePaymentIntentId || ![PaymentStatus.PENDING, PaymentStatus.FAILED].includes(p.status)) return;
    try {
      await this.stripe.paymentIntents.cancel(p.stripePaymentIntentId);
      p.status = PaymentStatus.CANCELLED;
      await p.save();
    } catch {
      // Most likely it succeeded at the last second -> syncing will refund it.
      await this.syncFromStripe(p.stripePaymentIntentId).catch((e) => this.logger.error(e));
    }
  }

  // ===================================== PAY-03 =====================================

  /**
   * Refunds `percent` of the successful payment of a booking. Returns the Refund (or null when
   * nothing is refunded). Status PENDING -> REFUNDED / FAILED (also updated by webhook).
   */
  async refund(r: RefundRequest) {
    const payment = await this.payments.findOne({ bookingId: r.bookingId, bookingType: r.bookingType, status: PaymentStatus.SUCCEEDED });
    if (!payment) return null; // never paid -> nothing to refund
    const amount = money((payment.amount * r.percent) / 100);
    if (amount <= 0) return null;

    const refund = await this.refunds.create({
      paymentId: payment._id,
      bookingType: r.bookingType,
      bookingId: payment.bookingId,
      userId: payment.userId,
      amount,
      refundPercent: r.percent,
      policyApplied: r.policyApplied,
      reason: r.reason,
      status: RefundStatus.PENDING,
    });
    try {
      const sr = await this.client.refunds.create(
        { payment_intent: payment.stripePaymentIntentId!, amount: toMinorUnits(amount, payment.currency), metadata: { refundId: refund.id } },
        { idempotencyKey: `refund-${refund.id}` },
      );
      refund.stripeRefundId = sr.id;
      refund.status = this.mapRefundStatus(sr.status);
    } catch (e) {
      refund.status = RefundStatus.FAILED;
      refund.failureReason = (e as Error).message;
      this.logger.error(`Refund ${refund.id} failed: ${(e as Error).message}`);
    }
    await refund.save();
    await this.notifications.notify(payment.userId, {
      type: 'REFUND_' + refund.status,
      title: refund.status === RefundStatus.FAILED ? 'Refund failed - we will retry manually' : 'Refund issued',
      message: `${amount} ${payment.currency} (${r.percent}%)`,
    });
    return refund;
  }

  private mapRefundStatus(s?: string | null): RefundStatus {
    if (s === 'succeeded') return RefundStatus.REFUNDED;
    if (s === 'failed' || s === 'canceled') return RefundStatus.FAILED;
    return RefundStatus.PENDING;
  }

  async getRefund(user: AuthUser, id: string) {
    const r = await this.refunds.findById(id).lean();
    if (!r) throw new NotFoundException('Refund not found');
    if (String(r.userId) !== user.id && user.role !== Role.ADMIN) throw new ForbiddenException('You do not have access to this refund');
    return r;
  }

  // ===================================== webhook =====================================

  /** Verifies Stripe's signature, then applies the event. Unknown events are ignored. */
  async handleWebhook(rawBody: Buffer | undefined, signature: string | undefined) {
    const secret = this.config.get<string>('stripe.webhookSecret');
    if (!rawBody || !signature) throw new BadRequestException('Missing Stripe signature');
    let event: Stripe.Event;
    try {
      event = this.client.webhooks.constructEvent(rawBody, signature, secret ?? '');
    } catch {
      throw new BadRequestException('Invalid Stripe signature');
    }

    switch (event.type) {
      case 'payment_intent.succeeded':
        await this.handleSucceeded((event.data.object as Stripe.PaymentIntent).id);
        break;
      case 'payment_intent.payment_failed': {
        const pi = event.data.object as Stripe.PaymentIntent;
        await this.handleFailed(pi.id, pi.last_payment_error?.message);
        break;
      }
      case 'refund.updated':
      case 'refund.failed':
      case 'charge.refund.updated': {
        const sr = event.data.object as Stripe.Refund;
        await this.refunds.updateOne({ stripeRefundId: sr.id }, { status: this.mapRefundStatus(sr.status) });
        break;
      }
      default:
        break;
    }
    return { received: true };
  }
}
