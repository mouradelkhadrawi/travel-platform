import { Body, Controller, Get, Headers, HttpCode, Module, Param, ParseEnumPipe, Post, RawBodyRequest, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiExcludeEndpoint, ApiOperation, ApiParam, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn, IsMongoId } from 'class-validator';
import { Request } from 'express';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { BookingType, PaymentsService } from './payments.service';
import { createStripeClient, STRIPE } from './stripe.client';

enum BookingTypeParam {
  flight = 'flight',
  hotel = 'hotel',
}

class CreatePaymentDto {
  @ApiProperty({ enum: ['flight', 'hotel'] }) @IsIn(['flight', 'hotel']) bookingType: BookingType;
  @ApiProperty() @IsMongoId() bookingId: string;
}

/**
 * PAYMENTS (Stripe TEST mode) - PAY-01/02/03
 *
 * Frontend flow:
 *  1. GET  /bookings/:type/:id/policies          -> show policies + checkbox
 *  2. POST /bookings/:type/:id/accept-policies   -> stores acceptance + timestamp
 *  3. POST /payments { bookingType, bookingId }  -> { paymentId, clientSecret }
 *  4. Stripe Elements + stripe.confirmPayment({ clientSecret }) in the browser (card data never touches our server)
 *  5. Poll GET /payments/:paymentId until SUCCEEDED (it re-checks with Stripe) -> booking is CONFIRMED
 *     Failed card -> status FAILED with failureReason; call POST /payments again to retry before the hold expires.
 *
 * Webhook (optional locally, recommended): stripe listen --forward-to localhost:3000/api/payments/webhook
 * and put the printed whsec_... in STRIPE_WEBHOOK_SECRET.
 * Test cards: 4242 4242 4242 4242 succeeds, 4000 0000 0000 0002 is declined (any future date, any CVC).
 */
@ApiTags('Payments')
@ApiCookieAuth()
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('bookings/:type/:id/policies')
  @Roles(Role.USER)
  @ApiParam({ name: 'type', enum: BookingTypeParam })
  @ApiOperation({ summary: 'PAY-02 Policies to accept: cancellation tiers + baggage (flight) / cancellation + check-in/out (hotel)' })
  policies(@CurrentUser() u: AuthUser, @Param('type', new ParseEnumPipe(BookingTypeParam)) type: BookingType, @Param('id', ParseObjectIdPipe) id: string) {
    return this.payments.getPolicies(u, type, id);
  }

  @Post('bookings/:type/:id/accept-policies')
  @HttpCode(200)
  @Roles(Role.USER)
  @ApiParam({ name: 'type', enum: BookingTypeParam })
  @ApiOperation({ summary: 'PAY-02 Accept policies (stored with timestamp; required before payment)' })
  accept(@CurrentUser() u: AuthUser, @Param('type', new ParseEnumPipe(BookingTypeParam)) type: BookingType, @Param('id', ParseObjectIdPipe) id: string) {
    return this.payments.acceptPolicies(u, type, id);
  }

  @Post('payments')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'PAY-01 Start / retry payment for a Pending Payment booking -> clientSecret for Stripe Elements' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreatePaymentDto) {
    return this.payments.createPayment(u, dto.bookingType, dto.bookingId);
  }

  @Get('payments/:id')
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: 'PAY-01 Payment status (re-verified with Stripe while pending; confirms the booking on success)' })
  get(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.payments.getPayment(u, id);
  }

  @Public()
  @Post('payments/webhook')
  @HttpCode(200)
  @ApiExcludeEndpoint() // called by Stripe, not by users
  webhook(@Req() req: RawBodyRequest<Request>, @Headers('stripe-signature') signature?: string) {
    return this.payments.handleWebhook(req.rawBody, signature);
  }

  @Get('refunds/:id')
  @Roles(Role.USER, Role.ADMIN)
  @ApiOperation({ summary: 'PAY-03 Refund status: PENDING / REFUNDED / FAILED' })
  refund(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.payments.getRefund(u, id);
  }
}

@Module({
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    { provide: STRIPE, inject: [ConfigService], useFactory: createStripeClient },
  ],
  exports: [PaymentsService],
})
export class PaymentsModule {}
