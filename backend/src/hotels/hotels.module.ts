import {
  Body, Controller, Delete, Get, Module, Param, Patch, Post, Put, Query, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { IMAGE_UPLOAD_BODY, IMAGE_UPLOAD_OPTIONS } from '../common/uploads';
import { ReferenceModule } from '../reference/reference.module';
import { HotelBookingsModule } from '../hotel-bookings/hotel-bookings.module';
import { ReservationsQueryDto } from '../hotel-bookings/hotel-bookings.dto';
import { ReviewsQueryDto } from '../hotel-bookings/reviews.dto';
import { ReviewsService } from '../hotel-bookings/reviews.service';
import { CreateHotelDto, HotelPoliciesDto, UpdateHotelDto } from './hotels.dto';
import { HotelsService } from './hotels.service';
import { HotelSearchDto, OptionalStayQueryDto, StayQueryDto } from './search.dto';
import { AddRangeDto, CalendarQueryDto, ChangeAvailabilityDto, CreateRoomDto, UpdateRoomDto } from './rooms.dto';
import { RoomsService } from './rooms.service';

/**
 * HOTELS - owner: Karim
 * ADMIN creates the hotel (HTL-01), then its moderator via POST /admin/moderators;
 * every moderator write calls assertOwnsProvider(user, hotelId) inside the services.
 * Availability design: hotels/schemas/hotel.schemas.ts (Room.availability ranges + RoomNight unique index).
 * All prices are in the platform currency (PAY-04). Dates are whole days (UTC midnight).
 * HotelsService.search() is reused by ITN-25 (itineraries).
 */
@ApiTags('Hotels')
@Controller('hotels')
export class HotelsController {
  constructor(
    private readonly service: HotelsService,
    private readonly rooms: RoomsService,
    private readonly reviews: ReviewsService,
  ) {}

  @Post()
  @ApiCookieAuth()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'HTL-01 (admin) Create hotel profile - then create its moderator via POST /admin/moderators' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateHotelDto) {
    return this.service.create(u, dto);
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'HTL-11/12 Search by city or country, dates, guests, rooms + price/rating filters and sorting' })
  search(@Query() q: HotelSearchDto) {
    return this.service.search(q);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'HTL-02 Hotel details (profile, photos, amenities, times, tiers, rating); add checkIn + checkOut to include available rooms' })
  get(@Param('id', ParseObjectIdPipe) id: string, @Query() q: OptionalStayQueryDto, @CurrentUser() u?: AuthUser) {
    return this.service.get(id, u, q);
  }

  @Patch(':id')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-01 Edit hotel profile (own hotel only)' })
  update(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateHotelDto) {
    return this.service.update(u, id, dto);
  }

  @Post(':id/images')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiConsumes('multipart/form-data')
  @ApiBody(IMAGE_UPLOAD_BODY)
  @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'HTL-01/GEN-08 Upload a hotel photo (JPG/PNG <= 5 MB, max 5 per hotel)' })
  addImage(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @UploadedFile() file: Express.Multer.File) {
    return this.service.addImage(u, id, file);
  }

  @Delete(':id/images/:imageId')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-01 Delete a hotel photo' })
  removeImage(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('imageId', ParseObjectIdPipe) imageId: string,
  ) {
    return this.service.removeImage(u, id, imageId);
  }

  @Put(':id/policies')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-09/10 Check-in/out times + cancellation tiers (days before check-in)' })
  policies(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: HotelPoliciesDto) {
    return this.service.setPolicies(u, id, dto);
  }

  @Post(':id/rooms')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-03 Add a room (number unique in hotel, type, beds, max occupancy, price)' })
  addRoom(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CreateRoomDto) {
    return this.rooms.addRoom(u, id, dto);
  }

  @Get(':id/rooms')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'HTL-03/04 All rooms of my hotel with their bookable date ranges (moderator dashboard)' })
  listRooms(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string) {
    return this.rooms.listRooms(u, id);
  }

  @Patch(':id/rooms/:roomId')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-05 Edit room type, beds, occupancy, price (existing reservations keep their price)' })
  updateRoom(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('roomId', ParseObjectIdPipe) roomId: string,
    @Body() dto: UpdateRoomDto,
  ) {
    return this.rooms.updateRoom(u, id, roomId, dto);
  }

  @Delete(':id/rooms/:roomId')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-06 Delete room (only if never reserved)' })
  removeRoom(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Param('roomId', ParseObjectIdPipe) roomId: string) {
    return this.rooms.removeRoom(u, id, roomId);
  }

  @Public()
  @Get(':id/rooms/available')
  @ApiOperation({ summary: 'HTL-15 Rooms free for the dates: type, beds, occupancy, price/night, stay total' })
  available(@Param('id', ParseObjectIdPipe) id: string, @Query() q: StayQueryDto) {
    return this.service.availableRooms(id, q);
  }

  @Post(':id/rooms/:roomId/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-04 Add a non-overlapping bookable date range' })
  setAvailability(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('roomId', ParseObjectIdPipe) roomId: string,
    @Body() dto: AddRangeDto,
  ) {
    return this.rooms.addRange(u, id, roomId, dto);
  }

  @Patch(':id/rooms/:roomId/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR)
  @ApiOperation({ summary: 'HTL-05/06 UPDATE_RANGE, REMOVE_RANGE, BLOCK, UNBLOCK, DEACTIVATE, ACTIVATE (rejected if it overlaps Confirmed/Pending reservations)' })
  changeAvailability(
    @CurrentUser() u: AuthUser,
    @Param('id', ParseObjectIdPipe) id: string,
    @Param('roomId', ParseObjectIdPipe) roomId: string,
    @Body() dto: ChangeAvailabilityDto,
  ) {
    return this.rooms.changeAvailability(u, id, roomId, dto);
  }

  @Get(':id/availability')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'HTL-08 Per room per night: Available / Booked (reference) / Blocked' })
  calendar(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query() q: CalendarQueryDto) {
    return this.rooms.calendar(u, id, q);
  }

  @Get(':id/reservations')
  @ApiCookieAuth()
  @Roles(Role.HOTEL_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'HTL-22 Reservations of my hotel (guest, dates, status), filter by status or check-in range' })
  reservations(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Query() q: ReservationsQueryDto) {
    return this.service.reservations(u, id, q);
  }

  @Public()
  @Get(':id/reviews')
  @ApiOperation({ summary: 'HTL-24 Average rating, rating count and reviews (newest first, paginated)' })
  listReviews(@Param('id', ParseObjectIdPipe) id: string, @Query() q: ReviewsQueryDto, @CurrentUser() u?: AuthUser) {
    return this.reviews.listForHotel(id, q, u);
  }
}

@Module({
  imports: [ReferenceModule, HotelBookingsModule],
  controllers: [HotelsController],
  providers: [HotelsService, RoomsService],
  exports: [HotelsService], // ITN-25 (itineraries) calls HotelsService.search()
})
export class HotelsModule {}