import 'server-only';
import { cacheLife } from 'next/cache';
import { publicFetch } from './server';
import type { City, Country, Paginated } from './types';

/**
 * Seeded reference data (GEN-12) rarely changes, so it is cached for hours ('use cache')
 * and shared by every page that needs a country / city / airport / currency list.
 */
async function all<T>(path: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; page <= 20; page++) {
    const r = await publicFetch<Paginated<T>>(`${path}?limit=100&page=${page}`);
    if (!r.ok) throw new Error(r.message); // errors are not cached, so the next request retries
    out.push(...r.data.items);
    if (page >= r.data.totalPages) break;
  }
  return out;
}

export async function getCountries(): Promise<Country[]> {
  'use cache';
  cacheLife('hours');
  return all<Country>('/api/countries');
}

export async function getCities(): Promise<City[]> {
  'use cache';
  cacheLife('hours');
  return all<City>('/api/cities');
}

export interface Airport {
  iataCode: string;
  name: string;
  cityId: string;
  cityName: string;
  countryCode: string;
}

export async function getAirports(): Promise<Airport[]> {
  'use cache';
  cacheLife('hours');
  return all<Airport>('/api/airports');
}

export async function getCurrencies(): Promise<string[]> {
  'use cache';
  cacheLife('hours');
  const r = await publicFetch<string[]>('/api/currencies');
  if (!r.ok) throw new Error(r.message);
  return r.data;
}
