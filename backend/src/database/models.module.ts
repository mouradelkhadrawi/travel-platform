import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Session, SessionSchema, User, UserSchema } from '../users/schemas/user.schema';
import {
  Airport,
  AirportSchema,
  Attraction,
  AttractionSchema,
  City,
  CitySchema,
  Country,
  CountrySchema,
} from '../reference/schemas/reference.schemas';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { Hotel, HotelSchema, Room, RoomNight, RoomNightSchema, RoomSchema } from '../hotels/schemas/hotel.schemas';
import {
  HotelBooking,
  HotelBookingSchema,
  Review,
  ReviewSchema,
} from '../hotel-bookings/schemas/hotel-booking.schemas';
import { Payment, PaymentSchema, Refund, RefundSchema } from '../payments/schemas/payment.schemas';
import {
  ExchangeRate,
  ExchangeRateSchema,
  Itinerary,
  ItinerarySchema,
} from '../itineraries/schemas/itinerary.schemas';
import {
  Comment,
  CommentSchema,
  Like,
  LikeSchema,
  Post,
  PostSchema,
  Report,
  ReportSchema,
} from '../blog/schemas/blog.schemas';

/**
 * Registers EVERY Mongoose model once and makes them injectable anywhere:
 *   constructor(@InjectModel(Flight.name) private flights: Model<Flight>) {}
 * (AuditLog and Notification are registered in their own global modules.)
 */
const models = MongooseModule.forFeature([
  { name: User.name, schema: UserSchema },
  { name: Session.name, schema: SessionSchema },
  { name: Country.name, schema: CountrySchema },
  { name: City.name, schema: CitySchema },
  { name: Airport.name, schema: AirportSchema },
  { name: Attraction.name, schema: AttractionSchema },
  { name: Airline.name, schema: AirlineSchema },
  { name: Flight.name, schema: FlightSchema },
  { name: FlightBooking.name, schema: FlightBookingSchema },
  { name: Hotel.name, schema: HotelSchema },
  { name: Room.name, schema: RoomSchema },
  { name: RoomNight.name, schema: RoomNightSchema },
  { name: HotelBooking.name, schema: HotelBookingSchema },
  { name: Review.name, schema: ReviewSchema },
  { name: Payment.name, schema: PaymentSchema },
  { name: Refund.name, schema: RefundSchema },
  { name: Itinerary.name, schema: ItinerarySchema },
  { name: ExchangeRate.name, schema: ExchangeRateSchema },
  { name: Post.name, schema: PostSchema },
  { name: Comment.name, schema: CommentSchema },
  { name: Like.name, schema: LikeSchema },
  { name: Report.name, schema: ReportSchema },
]);

@Global()
@Module({ imports: [models], exports: [models] })
export class ModelsModule {}
