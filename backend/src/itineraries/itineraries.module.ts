import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Query, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { IMAGE_UPLOAD_BODY, IMAGE_UPLOAD_OPTIONS } from '../common/uploads';
import { ExchangeRatesService } from './exchange-rates.service';
import { ItinerariesService } from './itineraries.service';
import { ReferenceModule } from '../reference/reference.module';
import { FlightsModule } from '../flights/flights.module';
import { HotelsModule } from '../hotels/hotels.module';
import {
  AddDayDto,
  CreateActivityDto,
  CreateBudgetDto,
  CreateItineraryDto,
  CreateTransportDto,
  ItineraryFlightsQueryDto,
  ItineraryHotelsQueryDto,
  MyItinerariesQueryDto,
  PublicSearchQueryDto,
  ReorderDaysDto,
  UpdateActivityDto,
  UpdateBudgetDto,
  UpdateDayDto,
  UpdateItineraryDto,
  UpdateTransportDto,
} from './itineraries.dto';

/**
 * ITINERARIES - owner: Mina
 * Business logic lives in ItinerariesService; this controller only maps routes -> service calls.
 * Every private endpoint loads the itinerary and calls assertOwner(user, it.ownerId) in the service.
 * Route order: 'public/search', 'public/:id' and 'days/reorder' are declared BEFORE ':id' / ':dayId'.
 */
@ApiTags('Itineraries')
@ApiCookieAuth()
@Controller()
export class ItinerariesController {
  constructor(
    private readonly fx: ExchangeRatesService,
    private readonly service: ItinerariesService,
  ) {}

  @Public()
  @Get('exchange-rates/convert')
  @ApiQuery({ name: 'amount', example: 100 })
  @ApiQuery({ name: 'from', example: 'USD' })
  @ApiQuery({ name: 'to', example: 'EGP' })
  @ApiOperation({ summary: 'ITN-18 Convert an amount via FXRatesAPI (cached)' })
  convert(@Query('amount') amount: string, @Query('from') from: string, @Query('to') to: string) {
    return this.fx.convert(Number(amount), from ?? '', to ?? '');
  }

  // ---------------- public (guests allowed) ----------------

  @Public()
  @Get('itineraries/public/search')
  @ApiOperation({ summary: 'ITN-20/21 Search public itineraries (keyword in title/country/city, filter by days, country, city)' })
  publicSearch(@Query() q: PublicSearchQueryDto) {
    return this.service.publicSearch(q);
  }

  @Public()
  @Get('itineraries/public/:id')
  @ApiQuery({ name: 'currency', required: false, example: 'EGP', description: 'budget display currency (default: your preferred currency, guests USD)' })
  @ApiOperation({ summary: 'ITN-21 View a public itinerary read-only (author, days, activities, budget)' })
  publicGet(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() u?: AuthUser, @Query('currency') currency?: string) {
    return this.service.publicGet(id, u, currency);
  }

  // ---------------- itinerary CRUD ----------------

  @Post('itineraries')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01 Create itinerary (title, countries, start date) - private by default' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateItineraryDto) {
    return this.service.create(u, dto);
  }

  @Get('itineraries')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-03 My itineraries (most recently updated first)' })
  list(@CurrentUser() u: AuthUser, @Query() q: MyItinerariesQueryDto) {
    return this.service.mine(u, q);
  }

  @Get('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-03/09 Itinerary with computed day dates, city groups and budget subtotals (owner only)' })
  get(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.get(u, id);
  }

  @Patch('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01/20 Update title, countries, start date, visibility (PUBLIC/PRIVATE)' })
  update(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateItineraryDto) {
    return this.service.update(u, id, dto);
  }

  @Delete('itineraries/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-01 Delete itinerary (clones made by others are not affected)' })
  remove(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.remove(u, id);
  }

  // ---------------- days ----------------

  @Post('itineraries/:id/days')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-05 Add day (city required, optional notes and position; max 60 days)' })
  addDay(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: AddDayDto) {
    return this.service.addDay(u, id, dto);
  }

  // must be before days/:dayId
  @Patch('itineraries/:id/days/reorder')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-08 Reorder days ({ dayIds: [...] } or { dayId, position }) -> renumber, dates & groups follow' })
  reorder(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReorderDaysDto) {
    return this.service.reorderDays(u, id, dto);
  }

  @Patch('itineraries/:id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-05 Update day (city, notes)' })
  updateDay(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('dayId', ParseObjectIdPipe) dayId: string,
    @Body() dto: UpdateDayDto,
  ) {
    return this.service.updateDay(u, id, dayId, dto);
  }

  @Delete('itineraries/:id/days/:dayId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-07 Delete day -> remaining days renumbered, dates & totals recalculated' })
  deleteDay(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Param('dayId', ParseObjectIdPipe) dayId: string) {
    return this.service.deleteDay(u, id, dayId);
  }

  // ---------------- activities ----------------

  @Post('itineraries/:id/days/:dayId/activities')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Add activity (name, description, optional time & cost)' })
  addActivity(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('dayId', ParseObjectIdPipe) dayId: string,
    @Body() dto: CreateActivityDto,
  ) {
    return this.service.addActivity(u, id, dayId, dto);
  }

  @Patch('activities/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Update activity' })
  updateActivity(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateActivityDto) {
    return this.service.updateActivity(u, id, dto);
  }

  @Delete('activities/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-10 Delete activity' })
  deleteActivity(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.deleteActivity(u, id);
  }

  @Post('activities/:id/images')
  @Roles(Role.USER)
  @ApiConsumes('multipart/form-data')
  @ApiBody(IMAGE_UPLOAD_BODY)
  @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'ITN-12/GEN-08 Upload activity image (JPG/PNG <= 5 MB, max 5 per activity)' })
  addImage(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @UploadedFile() file: Express.Multer.File) {
    return this.service.addActivityImage(u, id, file);
  }

  @Delete('activities/:id/images/:imageId')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-12 Delete activity image' })
  deleteImage(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Param('imageId', ParseObjectIdPipe) imageId: string) {
    return this.service.deleteActivityImage(u, id, imageId);
  }

  // ---------------- budgets ----------------

  @Post('itineraries/:id/days/:dayId/budgets')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Add budget entry (FOOD / ACCOMMODATION / IN_CITY_TRANSPORT / ACTIVITIES, amount >= 0, currency)' })
  addBudget(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('dayId', ParseObjectIdPipe) dayId: string,
    @Body() dto: CreateBudgetDto,
  ) {
    return this.service.addBudget(u, id, dayId, dto);
  }

  @Patch('budgets/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Update budget entry' })
  updateBudget(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateBudgetDto) {
    return this.service.updateBudget(u, id, dto);
  }

  @Delete('budgets/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-14 Delete budget entry' })
  deleteBudget(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.deleteBudget(u, id);
  }

  // ---------------- transport costs ----------------

  @Post('itineraries/:id/transport-costs')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Add intercity transport cost (mode, from-city, to-city, amount, currency, day)' })
  addTransport(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CreateTransportDto) {
    return this.service.addTransport(u, id, dto);
  }

  @Patch('transport-costs/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Update transport cost' })
  updateTransport(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateTransportDto) {
    return this.service.updateTransport(u, id, dto);
  }

  @Delete('transport-costs/:id')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-16 Delete transport cost' })
  deleteTransport(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.deleteTransport(u, id);
  }

  // ---------------- budget summary ----------------

  @Get('itineraries/:id/budget-summary')
  @Roles(Role.USER)
  @ApiQuery({ name: 'currency', required: false, example: 'EGP', description: 'default: your preferred currency (GET /api/users/me)' })
  @ApiOperation({ summary: 'ITN-14/18 Totals by category and by day, converted to the preferred currency, with rate date' })
  budgetSummary(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query('currency') currency?: string) {
    return this.service.budgetSummary(u, id, currency);
  }

  // ---------------- clone / hotels / flights ----------------

  @Post('itineraries/:id/clone')
  @Roles(Role.USER)
  @ApiOperation({ summary: 'ITN-21 Clone a public itinerary into my private copy (credits the author)' })
  clone(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.clone(u, id);
  }

  @Get('itineraries/:id/hotels')
  @Roles(Role.USER)
  @ApiOperation({ summary: "ITN-25 Hotels for a city group's dates (check-in = first day, check-out = day after last day)" })
  hotels(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query() q: ItineraryHotelsQueryDto) {
    return this.service.hotels(u, id, q);
  }

  @Get('itineraries/:id/flights')
  @Roles(Role.USER)
  @ApiOperation({ summary: "ITN-26 Flights to any airport in the first day's city (dates default from the itinerary)" })
  flights(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query() q: ItineraryFlightsQueryDto) {
    return this.service.flights(u, id, q);
  }
}

@Module({
  imports: [ReferenceModule, FlightsModule, HotelsModule],
  controllers: [ItinerariesController],
  providers: [ExchangeRatesService, ItinerariesService],
  exports: [ExchangeRatesService, ItinerariesService],
})
export class ItinerariesModule {}
