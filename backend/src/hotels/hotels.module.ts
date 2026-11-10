import { Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { todo } from '../common/utils/todo';

/**
 * HOTELS - owner: ______
 * Follow AirlinesModule: ADMIN creates the hotel (HTL-01), then its moderator via POST /admin/moderators;
 * every moderator write calls assertOwnsProvider(user, hotelId).
 * Availability design: hotels/schemas/hotel.schemas.ts (Room.availability ranges + RoomNight unique index).
 * All prices are in the platform currency (PAY-04). Dates are whole days (UTC midnight).
 * Replace `Record<string, unknown>` bodies with real DTOs (see airlines.dto.ts for examples).
 */
@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  @Post()
  @ApiCookieAuth()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'HTL-01 (admin) Create hotel profile [TODO]' })
  create(@CurrentUser() _u: AuthUser, @Body() _dto: Record<string, unknown>) {
    return todo('HTL-01', 'copy AirlinesService.create; validate cityId with ReferenceService.findCity');
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'HTL-11/12 Search by city or country, dates, guests, rooms + price/rating filters [TODO]' })
  search(@Query() _q: Record<string, unknown>) {
    return todo('HTL-11/12', 'active hotels with >= rooms free for every night (inside availability, no RoomNight) whose combined maxOccupancy covers guests; price = cheapest qualifying room');
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'HTL-02 Hotel details [TODO]' })
  get(@Param('id', ParseObjectIdPipe) _id: string) {
    return todo('HTL-02');
  }

  @Patch(':id')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-01 Edit hotel profile (own hotel) [TODO]' })
  update(@Param('id', ParseObjectIdPipe) _id: string, @Body() _dto: Record<string, unknown>) {
    return todo('HTL-01');
  }

  @Post(':id/rooms')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-03 Add a room (number unique in hotel, type, beds, max occupancy, price) [TODO]' })
  addRoom(@Param('id', ParseObjectIdPipe) _id: string, @Body() _dto: Record<string, unknown>) {
    return todo('HTL-03');
  }

  @Patch(':id/rooms/:roomId')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-05 Edit beds, occupancy, price, availability [TODO]' })
  updateRoom(@Param('id', ParseObjectIdPipe) _id: string, @Param('roomId', ParseObjectIdPipe) _r: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-05');
  }

  @Delete(':id/rooms/:roomId')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-06 Delete room (only if never reserved) [TODO]' })
  removeRoom(@Param('id', ParseObjectIdPipe) _id: string, @Param('roomId', ParseObjectIdPipe) _r: string) {
    return todo('HTL-06');
  }

  @Public()
  @Get(':id/rooms/available')
  @ApiOperation({ summary: 'HTL-15 Rooms free for the dates: type, beds, occupancy, price/night, stay total [TODO]' })
  available(@Param('id', ParseObjectIdPipe) _id: string, @Query() _q: Record<string, unknown>) {
    return todo('HTL-15');
  }

  @Post(':id/rooms/:roomId/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-04 Add a non-overlapping bookable date range [TODO]' })
  setAvailability(@Param('id', ParseObjectIdPipe) _id: string, @Param('roomId', ParseObjectIdPipe) _r: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-04');
  }

  @Patch(':id/rooms/:roomId/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-05/06 Edit ranges, block dates (RoomNight BLOCKED), deactivate - reject overlaps with Confirmed/Pending [TODO]' })
  changeAvailability(@Param('id', ParseObjectIdPipe) _id: string, @Param('roomId', ParseObjectIdPipe) _r: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-05/06');
  }

  @Get(':id/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'HTL-08 Per room per night: Available / Booked (reference) / Blocked [TODO]' })
  calendar(@Param('id', ParseObjectIdPipe) _id: string, @Query() _q: Record<string, unknown>) {
    return todo('HTL-08');
  }

  @Put(':id/policies')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-09/10 Check-in/out times + cancellation tiers (days before check-in) [TODO]' })
  policies(@Param('id', ParseObjectIdPipe) _id: string, @Body() _d: Record<string, unknown>) {
    return todo('HTL-09/10');
  }

  @Get(':id/reservations')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'HTL-22 Reservations for my hotel [TODO]' })
  reservations(@Param('id', ParseObjectIdPipe) _id: string, @Query() _q: Record<string, unknown>) {
    return todo('HTL-22');
  }

  @Public()
  @Get(':id/reviews')
  @ApiOperation({ summary: 'HTL-24 Average rating, rating count, reviews newest first [TODO]' })
  reviews(@Param('id', ParseObjectIdPipe) _id: string, @Query() _q: Record<string, unknown>) {
    return todo('HTL-24');
  }
}

@Module({ controllers: [HotelsController] })
export class HotelsModule {}
