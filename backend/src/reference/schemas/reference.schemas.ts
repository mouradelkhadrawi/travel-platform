import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

/**
 * GEN-12 / spec 5.1: reference data seeded from the OFFICIAL CSVs (backend/data).
 * The evaluators use the SAME identifiers, so we keep the CSV keys as our keys:
 *   Countries.csv   code, name, currency
 *   Cities.csv      city_id, name, country_code
 *   Airports.csv    iata_code, name, city_id, country_code, time_zone
 *   Attractions.csv attraction_id, name, city_id
 * Other collections reference these by key (e.g. Hotel.cityId = "cairo", Flight.originAirport = "CAI").
 */

@Schema({ collection: 'countries' })
export class Country {
  @Prop({ required: true, unique: true, uppercase: true }) code: string; // "EG"
  @Prop({ required: true }) name: string;
  @Prop({ required: true, uppercase: true, index: true }) currency: string; // supported currencies come from here
}

@Schema({ collection: 'cities' })
export class City {
  @Prop({ required: true, unique: true }) cityId: string; // "cairo"
  @Prop({ required: true, index: true }) name: string;
  @Prop({ required: true, uppercase: true, index: true }) countryCode: string;
}

@Schema({ collection: 'airports' })
export class Airport {
  @Prop({ required: true, unique: true, uppercase: true }) iataCode: string; // "CAI"
  @Prop({ required: true }) name: string;
  @Prop({ required: true, index: true }) cityId: string;
  @Prop({ required: true }) cityName: string; // denormalised from Cities.csv for display/search
  @Prop({ required: true, uppercase: true }) countryCode: string;
  /** IANA zone, e.g. "Africa/Cairo". All flight times are stored in UTC and displayed in this zone (GEN-06). */
  @Prop({ required: true }) timeZone: string;
}

@Schema({ collection: 'attractions' })
export class Attraction {
  @Prop({ required: true, unique: true }) attractionId: string; // "att-1"
  @Prop({ required: true }) name: string;
  @Prop({ required: true, index: true }) cityId: string;
}

export const CountrySchema = SchemaFactory.createForClass(Country);
export const CitySchema = SchemaFactory.createForClass(City);
export const AirportSchema = SchemaFactory.createForClass(Airport);
export const AttractionSchema = SchemaFactory.createForClass(Attraction);

export type AirportDocument = HydratedDocument<Airport>;
