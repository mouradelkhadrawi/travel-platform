import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';
import { ExchangeRatesService } from './exchange-rates.service';
import { ReferenceModule } from '../reference/reference.module';

/**
 * ITINERARIES - owner: ______
 * Design notes in itineraries/schemas/itinerary.schemas.ts.
 * - every private endpoint: load itinerary, assertOwner(user, it.ownerId)
 * - ITN-01: title <= 100 chars, >= 1 country (ReferenceService.countryExists), start date; private by default
 * - ITN-05: max 60 days; each day needs a city (ReferenceService.findCity)
 * - after add/delete/reorder days: renumber `order` 1..n (dates follow automatically)
 * - reorder body: { dayIds: [...] } must contain exactly the current day ids
 * - ITN-09: group consecutive days with the same cityId (day count + budget subtotal)
 * - budget-summary ITN-14/18: by category and by day; includes budget entries, activity costs (ACTIVITIES)
 *   and transport costs; convert to the user's preferredCurrency with ExchangeRatesService; show rateDate
 * - ITN-25: check-in = date of the group's first day, check-out = day after its last day
 * - ITN-26: destination = any airport in the first day's city (ReferenceService.airportsInCity)
 * - clone ITN-21: deep copy with NEW _ids, PRIVATE, clonedFrom = attribution; deleting the original doesn't affect clones
 * Route order: declare 'public/search' and 'public/:id' BEFORE ':id'.
 */
@ApiTags('Itineraries')
@ApiCookieAuth()
@Controller()
export class ItinerariesController {
  constructor(private readonly fx: ExchangeRatesService) {}

  @Public()
  @Get('exchange-rates/convert')
  @ApiQuery({ name: 'amount', example: 100 })
  @ApiQuery({ name: 'from', example: 'USD' })
  @ApiQuery({ name: 'to', example: 'EGP' })
  @ApiOperation({ summary: 'ITN-18 Convert an amount via FXRatesAPI (cached)' })
  convert(@Query('amount') amount: string, @Query('from') from: string, @Query('to') to: string) {
    return this.fx.convert(Number(amount), from ?? '', to ?? '');
  }

  @Public()
  @Get('itineraries/public/search')
  @ApiOperation({ summary: 'ITN-20/21 Search public itineraries [TODO]' })
  publicSearch(@Query() _q: Record<string, unknown>) {
    return todo('ITN-20/21');
  }

  @Public()
  @Get('itineraries/public/:id')
  @ApiOperation({ summary: 'ITN-21 View a public itinerary [TODO]' })
  publicGet(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-21');
  }

  @Post('itineraries')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01 Create itinerary [TODO]' })
  create(@Body() _d: Record<string, unknown>) {
    return todo('ITN-01');
  }

  @Get('itineraries')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-03 My itineraries [TODO]' })
  list(@Query() _q: Record<string, unknown>) {
    return todo('ITN-03');
  }

  @Get('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-03 Itinerary with computed day dates (owner only) [TODO]' })
  get(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-03');
  }

  @Patch('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01/20 Update title, startDate, visibility... [TODO]' })
  update(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('ITN-01/20');
  }

  @Delete('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01 Delete itinerary [TODO]' })
  remove(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-01');
  }

  @Post('itineraries/:id/days')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-05 Add day (optionally at position) [TODO]' })
  addDay(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('ITN-05');
  }

  // must be before days/:dayId
  @Patch('itineraries/:id/days/reorder')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-08 Reorder days -> renumber, dates & budgets follow [TODO]' })
  reorder(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('ITN-08');
  }

  @Patch('itineraries/:id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-05 Update day (city, notes) [TODO]' })
  updateDay(@Param('id', ParseObjectIdPipe) _id: string, @Param('dayId', ParseObjectIdPipe) _d: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-05');
  }

  @Delete('itineraries/:id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-07 Delete day -> renumber [TODO]' })
  deleteDay(@Param('id', ParseObjectIdPipe) _id: string, @Param('dayId', ParseObjectIdPipe) _d: string) {
    return todo('ITN-07');
  }

  @Post('itineraries/:id/days/:dayId/activities')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Add activity [TODO]' })
  addActivity(@Param('id', ParseObjectIdPipe) _id: string, @Param('dayId', ParseObjectIdPipe) _d: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-10');
  }

  @Patch('activities/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Update activity [TODO]' })
  updateActivity(@Param('id', ParseObjectIdPipe) _id: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-10', "find parent with { 'days.activities._id': id }");
  }

  @Delete('activities/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Delete activity [TODO]' })
  deleteActivity(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-10');
  }

  @Post('activities/:id/images')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-12/GEN-08 Upload activity image (validate type & size) [TODO]' })
  addImage(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-12', 'use FileInterceptor + ParseFilePipe(MaxFileSizeValidator, FileTypeValidator)');
  }

  @Delete('activities/:id/images/:imageId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-12 Delete activity image [TODO]' })
  deleteImage(@Param('id', ParseObjectIdPipe) _id: string, @Param('imageId', ParseObjectIdPipe) _i: string) {
    return todo('ITN-12');
  }

  @Post('itineraries/:id/days/:dayId/budgets')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Add budget entry [TODO]' })
  addBudget(@Param('id', ParseObjectIdPipe) _id: string, @Param('dayId', ParseObjectIdPipe) _d: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-14');
  }

  @Patch('budgets/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Update budget entry [TODO]' })
  updateBudget(@Param('id', ParseObjectIdPipe) _id: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-14');
  }

  @Delete('budgets/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Delete budget entry [TODO]' })
  deleteBudget(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-14');
  }

  @Post('itineraries/:id/transport-costs')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Add intercity transport cost [TODO]' })
  addTransport(@Param('id', ParseObjectIdPipe) _id: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-16');
  }

  @Patch('transport-costs/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Update transport cost [TODO]' })
  updateTransport(@Param('id', ParseObjectIdPipe) _id: string, @Body() _b: Record<string, unknown>) {
    return todo('ITN-16');
  }

  @Delete('transport-costs/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Delete transport cost [TODO]' })
  deleteTransport(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-16');
  }

  @Get('itineraries/:id/budget-summary')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14/18 Totals converted to display currency [TODO]' })
  budgetSummary(@Param('id', ParseObjectIdPipe) _id: string, @Query('currency') _c?: string) {
    return todo('ITN-14/18', 'use ExchangeRatesService.convert');
  }

  @Post('itineraries/:id/clone')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-21 Clone a public itinerary into my private copy [TODO]' })
  clone(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-21');
  }

  @Get('itineraries/:id/hotels')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-25 Hotel search prefilled from itinerary cities/dates [TODO]' })
  hotels(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-25');
  }

  @Get('itineraries/:id/flights')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-26 Flight search prefilled from itinerary [TODO]' })
  flights(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('ITN-26');
  }
}

@Module({
  imports: [ReferenceModule],
  controllers: [ItinerariesController],
  providers: [ExchangeRatesService],
  exports: [ExchangeRatesService],
})
export class ItinerariesModule {}
