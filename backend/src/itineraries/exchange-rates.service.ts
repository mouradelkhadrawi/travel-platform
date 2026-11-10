import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ExchangeRate } from './schemas/itinerary.schemas';
import { ReferenceService } from '../reference/reference.module';

const CACHE_MS = 24 * 60 * 60 * 1000; // ITN-18: fetched once per day

/**
 * ITN-18: FXRatesAPI integration, BACKEND ONLY (API key never reaches the frontend).
 * - rates fetched at most once per day per base currency and cached in MongoDB
 * - API unavailable -> the last cached rates are used (any age), flagged `stale: true`
 * - invalid currency codes -> 400; no cache and API down -> 503
 * - booking prices are never converted (PAY-04) - this is for itinerary budgets only
 *
 * Verify the response format against https://fxratesapi.com/docs - expected:
 *   GET {base}/latest?base=USD&api_key=...  ->  { success: true, base: "USD", rates: { EUR: 0.92, ... } }
 */
@Injectable()
export class ExchangeRatesService {
  private readonly logger = new Logger(ExchangeRatesService.name);

  constructor(
    @InjectModel(ExchangeRate.name) private readonly cache: Model<ExchangeRate>,
    private readonly config: ConfigService,
    private readonly ref: ReferenceService,
  ) {}

  private async assertCurrency(code: string) {
    if (!/^[A-Z]{3}$/.test(code) || !(await this.ref.isSupportedCurrency(code))) {
      throw new BadRequestException(`Unsupported currency code: ${code}`);
    }
  }

  private async fetchRates(base: string): Promise<{ rates: Record<string, number>; rateDate?: string }> {
    const url = new URL('/latest', this.config.get<string>('fxRates.baseUrl'));
    url.searchParams.set('base', base);
    const key = this.config.get<string>('fxRates.apiKey');
    if (key) url.searchParams.set('api_key', key);

    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`FXRatesAPI HTTP ${res.status}`);
    const body = (await res.json()) as { success?: boolean; rates?: Record<string, number>; date?: string; timestamp?: number };
    if (body.success === false || !body.rates) throw new Error('FXRatesAPI returned no rates');
    const rateDate = body.date?.slice(0, 10) ?? (body.timestamp ? new Date(body.timestamp * 1000).toISOString().slice(0, 10) : undefined);
    return { rates: body.rates, rateDate };
  }

  async getRates(base: string): Promise<{ rates: Record<string, number>; rateDate?: string; stale: boolean }> {
    const cached = await this.cache.findOne({ base }).lean();
    if (cached && Date.now() - cached.fetchedAt.getTime() < CACHE_MS) {
      return { rates: cached.rates, rateDate: cached.rateDate, stale: false };
    }
    try {
      const { rates, rateDate } = await this.fetchRates(base);
      await this.cache.updateOne({ base }, { rates, rateDate, fetchedAt: new Date() }, { upsert: true });
      return { rates, rateDate, stale: false };
    } catch (e) {
      this.logger.warn(`FX fetch failed for ${base}: ${(e as Error).message}`);
      if (cached) return { rates: cached.rates, rateDate: cached.rateDate, stale: true }; // last cached rates
      throw new ServiceUnavailableException('Exchange rates are currently unavailable');
    }
  }

  /** Rate to multiply an amount in `from` to get `to`. */
  async rate(from: string, to: string) {
    from = from.toUpperCase();
    to = to.toUpperCase();
    await Promise.all([this.assertCurrency(from), this.assertCurrency(to)]);
    if (from === to) return { rate: 1, stale: false, rateDate: undefined as string | undefined };
    const { rates, stale, rateDate } = await this.getRates(from);
    const r = rates[to];
    if (r === undefined) throw new ServiceUnavailableException(`No exchange rate available for ${from} -> ${to}`);
    return { rate: r, stale, rateDate };
  }

  async convert(amount: number, from: string, to: string) {
    from = from.toUpperCase();
    to = to.toUpperCase();
    if (!Number.isFinite(amount) || amount < 0) throw new BadRequestException('amount must be a non-negative number');
    const { rate, stale, rateDate } = await this.rate(from, to);
    return { amount: Math.round(amount * rate * 100) / 100, from, to, rate, rateDate, stale };
  }
}
