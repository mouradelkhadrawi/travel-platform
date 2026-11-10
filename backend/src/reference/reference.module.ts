import { Controller, Get, Injectable, Module, NotFoundException, Param, Query } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString } from 'class-validator';
import { Model } from 'mongoose';
import { Airport, Attraction, City, Country } from './schemas/reference.schemas';
import { Public } from '../common/decorators';
import { PaginationQueryDto } from '../common/dto/pagination.dto';
import { paginate } from '../common/utils/paginate';

class RefQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'search by name / code' }) @IsOptional() @IsString() q?: string;
  @ApiPropertyOptional({ example: 'EG' }) @IsOptional() @IsString() countryCode?: string;
  @ApiPropertyOptional({ example: 'cairo' }) @IsOptional() @IsString() cityId?: string;
}

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class ReferenceService {
  constructor(
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    @InjectModel(City.name) private readonly cities: Model<City>,
    @InjectModel(Airport.name) private readonly airports: Model<Airport>,
    @InjectModel(Attraction.name) private readonly attractions: Model<Attraction>,
  ) {}

  private filter(q: RefQueryDto, searchFields: string[], allowCountry = true) {
    const f: Record<string, unknown> = {};
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      f.$or = searchFields.map((k) => ({ [k]: rx }));
    }
    if (q.countryCode && allowCountry) f.countryCode = q.countryCode.toUpperCase();
    if (q.cityId) f.cityId = q.cityId;
    return f;
  }

  // reference lists are sorted alphabetically
  airportsList(q: RefQueryDto) {
    return paginate(this.airports, this.filter(q, ['name', 'iataCode', 'cityName']), { ...q, order: 'asc' }, ['name', 'iataCode']);
  }
  countriesList(q: RefQueryDto) {
    return paginate(this.countries, this.filter(q, ['name', 'code'], false), { ...q, order: 'asc' }, ['name']);
  }
  citiesList(q: RefQueryDto) {
    return paginate(this.cities, this.filter(q, ['name']), { ...q, order: 'asc' }, ['name']);
  }
  attractionsList(q: RefQueryDto) {
    return paginate(this.attractions, this.filter(q, ['name']), { ...q, order: 'asc' }, ['name']);
  }

  /** Supported currencies = currency codes in Countries.csv (spec 5.1). */
  async currencies(): Promise<string[]> {
    return ((await this.countries.distinct('currency')) as string[]).filter(Boolean).sort();
  }

  async isSupportedCurrency(code: string) {
    return !!(await this.countries.exists({ currency: code.toUpperCase() }));
  }

  findAirport(iata: string) {
    return this.airports.findOne({ iataCode: iata.toUpperCase() }).lean();
  }

  async getAirport(iata: string) {
    const a = await this.findAirport(iata);
    if (!a) throw new NotFoundException('Airport not found');
    return a;
  }

  findCity(cityId: string) {
    return this.cities.findOne({ cityId }).lean();
  }

  async countryExists(code: string) {
    return !!(await this.countries.exists({ code: code.toUpperCase() }));
  }

  /** ITN-26: every airport serving a city. */
  airportsInCity(cityId: string) {
    return this.airports.find({ cityId }).lean();
  }
}

@ApiTags('Reference data')
@Public()
@Controller()
export class ReferenceController {
  constructor(private readonly ref: ReferenceService) {}

  @Get('airports')
  @ApiOperation({ summary: 'FLT-02 Predefined airports (IATA, name, city, country, IANA time zone)' })
  airports(@Query() q: RefQueryDto) {
    return this.ref.airportsList(q);
  }

  @Get('airports/:iata')
  airport(@Param('iata') iata: string) {
    return this.ref.getAirport(iata);
  }

  @Get('countries')
  @ApiOperation({ summary: 'GEN-12 Countries' })
  countries(@Query() q: RefQueryDto) {
    return this.ref.countriesList(q);
  }

  @Get('cities')
  @ApiOperation({ summary: 'GEN-12 Cities (shared by hotels, airports, itineraries)' })
  cities(@Query() q: RefQueryDto) {
    return this.ref.citiesList(q);
  }

  @Get('attractions')
  attractions(@Query() q: RefQueryDto) {
    return this.ref.attractionsList(q);
  }

  @Get('currencies')
  @ApiOperation({ summary: 'GEN-12 Supported currency codes (from Countries.csv)' })
  currencies() {
    return this.ref.currencies();
  }
}

@Module({
  controllers: [ReferenceController],
  providers: [ReferenceService],
  exports: [ReferenceService],
})
export class ReferenceModule {}
