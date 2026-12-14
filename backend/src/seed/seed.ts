/**
 * GEN-12: seeds the OFFICIAL reference datasets (spec 5.1) into MongoDB.
 *
 *   1. Put Countries.csv, Cities.csv, Airports.csv, Attractions.csv in backend/data/
 *      (the mock versions are already there - replace them with the official files)
 *   2. npm run seed
 *
 * Safe to re-run: rows are upserted by their CSV key, never duplicated.
 * The whole file is validated BEFORE anything is written: unknown city ids, invalid
 * time zones or bad currency codes stop the seed with a clear message.
 */
import 'dotenv/config';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import { parse } from 'csv-parse/sync';
import mongoose from 'mongoose';
import { IANAZone } from 'luxon';
import { AirportSchema, AttractionSchema, CitySchema, CountrySchema } from '../reference/schemas/reference.schemas';

type Row = Record<string, string>;
const DATA_DIR = process.env.SEED_DIR ?? join(__dirname, '..', '..', 'data');

function load(file: string, required: string[]): Row[] {
  const path = join(DATA_DIR, file);
  if (!existsSync(path)) throw new Error(`${file} not found in ${DATA_DIR}`);
  const rows: Row[] = parse(readFileSync(path), { columns: true, skip_empty_lines: true, bom: true, trim: true });
  const cols = rows.length ? Object.keys(rows[0]) : [];
  const missing = required.filter((c) => !cols.includes(c));
  if (missing.length) throw new Error(`${file}: missing column(s) ${missing.join(', ')} (found: ${cols.join(', ')})`);
  rows.forEach((r, i) => {
    for (const c of required) if (!r[c]) throw new Error(`${file} row ${i + 2}: empty "${c}"`);
  });
  return rows;
}

async function upsert(model: mongoose.Model<any>, label: string, key: string, docs: Record<string, unknown>[]) {
  const res = await model.bulkWrite(docs.map((d) => ({ updateOne: { filter: { [key]: d[key] }, update: { $set: d }, upsert: true } })));
  console.log(`✔ ${label}: ${docs.length} rows (${res.upsertedCount} new, ${res.modifiedCount} updated)`);
}

async function main() {
  // ---- read + validate everything first ----
  const countries = load('Countries.csv', ['code', 'name', 'currency']).map((r) => {
    if (!/^[A-Za-z]{3}$/.test(r.currency)) throw new Error(`Countries.csv: bad currency "${r.currency}" for ${r.code}`);
    return { code: r.code.toUpperCase(), name: r.name, currency: r.currency.toUpperCase() };
  });
  const countryCodes = new Set(countries.map((c) => c.code));

  const cities = load('Cities.csv', ['city_id', 'name', 'country_code']).map((r) => {
    if (!countryCodes.has(r.country_code.toUpperCase())) throw new Error(`Cities.csv: unknown country "${r.country_code}" for ${r.city_id}`);
    return { cityId: r.city_id, name: r.name, countryCode: r.country_code.toUpperCase() };
  });
  const cityById = new Map(cities.map((c) => [c.cityId, c]));
  const cityByLowerId = new Map(cities.map((c) => [c.cityId.toLowerCase(), c]));
  // The official Airports.csv has "Luxor" for LXR while Cities.csv says "luxor": match ids
  // case-insensitively, but always store the id exactly as Cities.csv has it.
  const findCity = (id: string) => cityById.get(id) ?? cityByLowerId.get(id.toLowerCase());

  const airports = load('Airports.csv', ['iata_code', 'name', 'city_id', 'country_code', 'time_zone']).map((r) => {
    const city = findCity(r.city_id);
    if (!city) throw new Error(`Airports.csv: unknown city_id "${r.city_id}" for ${r.iata_code}`);
    if (!IANAZone.isValidZone(r.time_zone)) throw new Error(`Airports.csv: invalid IANA time zone "${r.time_zone}" for ${r.iata_code}`);
    return {
      iataCode: r.iata_code.toUpperCase(),
      name: r.name,
      cityId: city.cityId,
      cityName: city.name,
      countryCode: r.country_code.toUpperCase(),
      timeZone: r.time_zone,
    };
  });

  const attractions = load('Attractions.csv', ['attraction_id', 'name', 'city_id']).map((r) => {
    const city = findCity(r.city_id);
    if (!city) throw new Error(`Attractions.csv: unknown city_id "${r.city_id}" for ${r.attraction_id}`);
    return { attractionId: r.attraction_id, name: r.name, cityId: city.cityId };
  });

  // ---- write ----
  if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI missing in .env');
  await mongoose.connect(process.env.MONGODB_URI);
  const Country = mongoose.model('Country', CountrySchema);
  const City = mongoose.model('City', CitySchema);
  const Airport = mongoose.model('Airport', AirportSchema);
  const Attraction = mongoose.model('Attraction', AttractionSchema);
  await Promise.all([Country, City, Airport, Attraction].map((m) => m.syncIndexes()));

  await upsert(Country, 'Countries', 'code', countries);
  await upsert(City, 'Cities', 'cityId', cities);
  await upsert(Airport, 'Airports', 'iataCode', airports);
  await upsert(Attraction, 'Attractions', 'attractionId', attractions);

  const currencies = [...new Set(countries.map((c) => c.currency))].sort();
  console.log(`Supported currencies: ${currencies.join(', ')}`);
  await mongoose.disconnect();
  console.log('Seeding finished.');
}

main().catch(async (e) => {
  console.error('✖ Seed failed:', e.message);
  await mongoose.disconnect();
  process.exit(1);
});
