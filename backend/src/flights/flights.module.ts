import { Body, Controller, Get, HttpCode, Module, Param, Patch, Post, Query, Res } from '@nestjs/common';
import { Response } from 'express';
import { ApiCookieAuth, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { FlightsService } from './flights.service';
import { CabinDto, CreateFlightDto, FlightBookingsQueryDto, FlightSearchDto, MyFlightsQueryDto, UpdateCabinDto, UpdateFlightDto } from './flights.dto';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { ReferenceModule } from '../reference/reference.module';
import { AirlinesModule } from '../airlines/airlines.module';
import { FlightBookingsModule } from '../flight-bookings/flight-bookings.module';

@ApiTags('Flights')
@Controller('flights')
export class FlightsController {
  constructor(private readonly service: FlightsService) {}

  @Post()
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-03 Create a flight with cabins (times are LOCAL to each airport, stored UTC)' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateFlightDto) {
    return this.service.create(u, dto);
  }

  // NOTE: 'search' must be declared BEFORE ':id' or Nest would treat "search" as an id.
  @Public()
  @Get('search')
  @ApiOperation({ summary: 'FLT-11/12/15 One-way / round-trip search: passengers, optional cabin, price range, sort' })
  search(@Query() q: FlightSearchDto) {
    return this.service.search(q);
  }

  @Get('mine')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: "FLT-02/03 The moderator's own airline flights (any status), with local times" })
  mine(@CurrentUser() u: AuthUser, @Query() q: MyFlightsQueryDto) {
    return this.service.mine(u, q);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'FLT-17 Flight details: local times, cabins, seats remaining, baggage, cancellation policy' })
  get(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() u?: AuthUser) {
    return this.service.get(id, u);
  }

  @Patch(':id')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-05 Edit times (local) / airports (only without bookings); confirmed passengers notified' })
  update(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateFlightDto) {
    return this.service.update(u, id, dto);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-06 Cancel flight: confirmed bookings cancelled + 100% refund, holds released, passengers notified' })
  cancel(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.service.cancel(u, id);
  }

  @Post(':id/cabins')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-04 Add a cabin class with seats and prices' })
  addCabin(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CabinDto) {
    return this.service.addCabin(u, id, dto);
  }

  @Patch(':id/cabins/:cabinId')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-04/05 Edit cabin price / seat count (never below booked + held; bookings keep old price)' })
  updateCabin(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('cabinId', ParseObjectIdPipe) cabinId: string,
    @Body() dto: UpdateCabinDto,
  ) {
    return this.service.updateCabin(u, id, cabinId, dto);
  }

  @Get(':id/bookings')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'FLT-29 Bookings on this flight + seats remaining per cabin' })
  bookings(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query() q: FlightBookingsQueryDto) {
    return this.service.bookings(u, id, q);
  }

  @Get(':id/passengers/export')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR, Role.ADMIN)
  @ApiProduces('text/csv')
  @ApiOperation({ summary: 'FLT-29 Download the passenger list as CSV' })
  async export(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Res({ passthrough: true }) res: Response) {
    const { filename, csv } = await this.service.exportPassengers(u, id);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` });
    return csv;
  }
}

@Module({
  imports: [ReferenceModule, AirlinesModule, FlightBookingsModule],
  controllers: [FlightsController],
  providers: [FlightsService],
  exports: [FlightsService],
})
export class FlightsModule {}
