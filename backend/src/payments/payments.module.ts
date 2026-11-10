import { Body, Controller, Get, HttpCode, Module, Param, Post, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiExcludeEndpoint, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { RawBodyRequest } from '@nestjs/common';
import { Request } from 'express';
import { Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';

/**
 * PAYMENTS - owner: ______   (npm i stripe ; use TEST keys sk_test_...)
 *
 * Flow:
 * 1. GET  /bookings/:type/:id/policies        -> show policy text (airline/hotel cancellation + baggage)
 * 2. POST /bookings/:type/:id/accept-policies -> store booking.policyAcceptance = { acceptedAt, policySnapshot }
 * 3. POST /payments { bookingType, bookingId } -> refuse if policies not accepted / not PENDING_PAYMENT / hold expired;
 *       stripe.paymentIntents.create({ amount: Math.round(total*100), currency, metadata: { bookingId, bookingType } })
 *       save Payment(PENDING) + booking.paymentId; return { clientSecret } to the frontend (Stripe Elements)
 * 4. Stripe calls POST /payments/webhook -> verify with stripe.webhooks.constructEvent(req.rawBody, sig, secret)
 *       payment_intent.succeeded      -> Payment SUCCEEDED; booking CONFIRMED (only if still PENDING_PAYMENT!),
 *                                         ticket numbers, RoomNights HELD->BOOKED, notify user (FLT-23, HTL-17)
 *         ...if the booking already EXPIRED when the money arrives -> refund it immediately
 *       payment_intent.payment_failed -> Payment FAILED; booking stays unconfirmed (user may retry before expiry)
 * 5. Hold expiry (FlightBookingsService.expireHolds) -> stripe.paymentIntents.cancel(id), Payment CANCELLED
 * 6. PAY-03 refunds: stripe.refunds.create({ payment_intent, amount }) -> Refund PENDING -> REFUNDED/FAILED
 *       (webhook charge.refunded / refund.failed), shown on booking details, notify user.
 * Never trust the frontend saying "paid": always verify with Stripe server-side. Never store card data.
 * All amounts are in the platform currency (PAY-04, config booking.platformCurrency).
 * Local webhook testing: `stripe listen --forward-to localhost:3000/api/payments/webhook`
 */
@ApiTags('Payments')
@ApiCookieAuth()
@Controller()
export class PaymentsController {
  @Get('bookings/:type/:id/policies')
  @Roles(Role.USER)
  @ApiParam({ name: 'type', enum: ['flight', 'hotel'] })
  @ApiOperation({ summary: 'PAY-02 Policies: airline cancellation + baggage / hotel cancellation + check-in/out [TODO]' })
  policies(@Param('type') _t: string, @Param('id', ParseObjectIdPipe) _id: string) {
    return todo('PAY-02');
  }

  @Post('bookings/:type/:id/accept-policies')
  @Roles(Role.USER)
  @ApiParam({ name: 'type', enum: ['flight', 'hotel'] })
  @ApiOperation({ summary: 'PAY-02 Acceptance checkbox -> stored with timestamp [TODO]' })
  accept(@Param('type') _t: string, @Param('id', ParseObjectIdPipe) _id: string) {
    return todo('PAY-02');
  }

  @Post('payments')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01 Create Stripe PaymentIntent for a held booking [TODO]' })
  create(@Body() _d: Record<string, unknown>) {
    return todo('PAY-01');
  }

  @Post('payments/:id/retry')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01 Retry a failed payment (while hold is valid) [TODO]' })
  retry(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('PAY-01');
  }

  @Get('payments/:id')
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: 'PAY-01 Payment status [TODO]' })
  get(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('PAY-01');
  }

  @Public()
  @Post('payments/webhook')
  @HttpCode(200)
  @ApiExcludeEndpoint() // called by Stripe, not by users
  webhook(@Req() _req: RawBodyRequest<Request>) {
    return todo('PAY-01', 'verify signature with req.rawBody');
  }

  @Get('refunds/:id')
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: 'PAY-03 Refund status [TODO]' })
  refund(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('PAY-03');
  }
}

@Module({ controllers: [PaymentsController] })
export class PaymentsModule {}
