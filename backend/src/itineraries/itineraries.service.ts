import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Error as MongooseError, FilterQuery, Model, PipelineStage, Types } from 'mongoose';
import { Itinerary, ItineraryDocument } from './schemas/itinerary.schemas';
import { User } from '../users/schemas/user.schema';
import { Country } from '../reference/schemas/reference.schemas';
import { AuthUser } from '../common/decorators';
import { AccountStatus, BudgetCategory, Role, Visibility } from '../common/enums';
import { assertOwner } from '../common/guards/roles.guard';
import { paginate } from '../common/utils/paginate';
import { deleteImage, MAX_IMAGES_PER_ITEM, saveImage } from '../common/uploads';
import { escapeRegex, ReferenceService } from '../reference/reference.module';
import { ExchangeRatesService } from './exchange-rates.service';
import { FlightsService } from '../flights/flights.service';
import { FlightSearchDto } from '../flights/flights.dto';
import { HotelsService } from '../hotels/hotels.service';
import { HotelSearchDto, HotelSortBy } from '../hotels/search.dto';
import { CabinClass } from '../common/enums';
import {
  AddDayDto,
  CreateActivityDto,
  CreateBudgetDto,
  CreateItineraryDto,
  CreateTransportDto,
  ItineraryFlightsQueryDto,
  ItineraryHotelsQueryDto,
  MAX_DAYS,
  MyItinerariesQueryDto,
  PublicSearchQueryDto,
  ReorderDaysDto,
  UpdateActivityDto,
  UpdateBudgetDto,
  UpdateDayDto,
  UpdateItineraryDto,
  UpdateTransportDto,
} from './itineraries.dto';

const DAY_MS = 86_400_000;
const round2 = (n: number) => Math.round(n * 100) / 100;
/** Intercity transport (ITN-16) is reported next to the 4 budget categories, not inside them. */
const INTERCITY = 'INTERCITY_TRANSPORT';
const CATEGORIES = [...Object.values(BudgetCategory), INTERCITY];

type Converter = { currency: string; rateDate?: string; stale: boolean; conv: (amount: number, from: string) => number };

/** Typed wrapper: embedded arrays are Mongoose DocumentArrays at runtime (they support .pull). */
function pull(arr: unknown, id: Types.ObjectId | string) {
  (arr as Types.DocumentArray<never>).pull(id);
}

/**
 * DTO instances carry every optional field as an own property set to `undefined` (ES2022 class fields).
 * Copying those onto a sub-document would erase stored values, so PATCH handlers copy only fields that were sent.
 */
function defined<T extends object>(dto: T): Partial<T> {
  return Object.fromEntries(Object.entries(dto).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function bad(message: string, field?: string): never {
  throw new BadRequestException({ message, details: field ? [field] : undefined });
}

/** "2026-12-20" -> UTC midnight; rejects impossible dates like 2026-02-31. */
function parseDay(value: string, field: string): Date {
  const d = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== value) bad(`${field} is not a valid date`, field);
  return d;
}

/** ITN-05: dates are never stored - day N is startDate + (N - 1) days. */
export function dayDate(startDate: Date, order: number): string {
  return new Date(new Date(startDate).getTime() + (order - 1) * DAY_MS).toISOString().slice(0, 10);
}

@Injectable()
export class ItinerariesService {
  constructor(
    @InjectModel(Itinerary.name) private readonly itineraries: Model<Itinerary>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Country.name) private readonly countries: Model<Country>,
    private readonly ref: ReferenceService,
    private readonly fx: ExchangeRatesService,
    private readonly flightsService: FlightsService,
    private readonly hotelsService: HotelsService,
  ) {}

  // ======================= helpers =======================

  /** Loads an itinerary and enforces ownership (admins may read for moderation). */
  private async loadOwned(user: AuthUser, id: string | Types.ObjectId): Promise<ItineraryDocument> {
    const it = await this.itineraries.findById(id);
    if (!it) throw new NotFoundException('Itinerary not found');
    assertOwner(user, it.ownerId);
    return it;
  }

  /** Finds the itinerary that contains a sub-document (activity / budget / transport) and checks ownership. */
  private async loadOwnedBy(user: AuthUser, path: string, subId: string, what: string): Promise<ItineraryDocument> {
    const it = await this.itineraries.findOne({ [path]: new Types.ObjectId(subId) });
    if (!it) throw new NotFoundException(`${what} not found`);
    assertOwner(user, it.ownerId);
    return it;
  }

  /**
   * Saves with optimistic concurrency (schema option): if two requests edit the same itinerary at the
   * same time, the second save fails instead of silently overwriting the first -> 409, client retries.
   */
  private async save(it: ItineraryDocument) {
    try {
      return await it.save();
    } catch (e) {
      if (e instanceof MongooseError.VersionError) {
        throw new ConflictException('The itinerary was changed by another request. Reload and try again.');
      }
      throw e;
    }
  }

  private findDay(it: ItineraryDocument, dayId: string) {
    const day = it.days.find((d) => String(d._id) === String(dayId));
    if (!day) throw new NotFoundException('Day not found in this itinerary');
    return day;
  }

  private findActivity(it: ItineraryDocument, activityId: string) {
    for (const day of it.days) {
      const activity = day.activities.find((a) => String(a._id) === activityId);
      if (activity) return { day, activity };
    }
    throw new NotFoundException('Activity not found');
  }

  /** ITN-05/07/08: order is always 1..n in array order, so dates always follow. */
  private renumber(it: ItineraryDocument) {
    it.days.forEach((d, i) => (d.order = i + 1));
  }

  private async cityOrThrow(cityId: string, field = 'cityId') {
    const city = await this.ref.findCity(cityId);
    if (!city) bad(`Unknown city "${cityId}" - pick one from GET /api/cities`, field);
    return city;
  }

  private async assertCountries(codes: string[]) {
    const unique = [...new Set(codes)];
    for (const code of unique) {
      if (!(await this.ref.countryExists(code))) bad(`Unknown country code "${code}" - pick from GET /api/countries`, 'countries');
    }
    return unique;
  }

  private async assertCurrency(code: string, field = 'currency') {
    if (!(await this.ref.isSupportedCurrency(code))) bad(`Unsupported currency "${code}" - see GET /api/currencies`, field);
  }

  /** Keeps uploaded files that a clone still uses (clones share image URLs with the original). */
  private async deleteImageIfUnused(url: string) {
    const stillUsed = await this.itineraries.exists({ 'days.activities.images.url': url });
    if (!stillUsed) deleteImage(url);
  }

  private imageUrls(days: { activities: { images: { url: string }[] }[] }[]) {
    return days.flatMap((d) => d.activities.flatMap((a) => a.images.map((i) => i.url)));
  }

  private async preferredCurrency(userId?: string) {
    if (!userId) return 'USD';
    const u = await this.users.findById(userId, 'preferredCurrency').lean();
    return u?.preferredCurrency ?? 'USD';
  }

  /**
   * ITN-18: one exchange rate per source currency (rates are cached daily in MongoDB by
   * ExchangeRatesService; if FXRatesAPI is down the last cached rates are used and `stale` is true).
   */
  private async converter(it: Pick<Itinerary, 'days' | 'transportCosts'>, target: string): Promise<Converter> {
    target = target.toUpperCase();
    const currencies = new Set<string>();
    for (const d of it.days) {
      d.budgets.forEach((b) => currencies.add(b.currency));
      d.activities.forEach((a) => a.cost && a.costCurrency && currencies.add(a.costCurrency));
    }
    it.transportCosts.forEach((t) => currencies.add(t.currency));
    const rates = new Map<string, number>([[target, 1]]);
    let rateDate: string | undefined;
    let stale = false;
    // validates the target even when there is nothing to convert
    const check = await this.fx.rate(target, target);
    rateDate = check.rateDate;
    for (const c of currencies) {
      if (rates.has(c)) continue;
      const r = await this.fx.rate(c, target);
      rates.set(c, r.rate);
      rateDate = r.rateDate ?? rateDate;
      stale = stale || r.stale;
    }
    return { currency: target, rateDate, stale, conv: (amount, from) => round2(amount * (rates.get(from) ?? 0)) };
  }

  /**
   * ITN-14: totals by category and by day. Budget entries count under their category, activity
   * costs under ACTIVITIES, intercity transport (ITN-16) separately; all in the converter's currency.
   */
  private totals(it: Pick<Itinerary, 'startDate' | 'days' | 'transportCosts'>, c: Converter) {
    const zero = () => Object.fromEntries(CATEGORIES.map((k) => [k, 0])) as Record<string, number>;
    const byCategory = zero();
    const byDay = it.days.map((d) => {
      const row = zero();
      for (const b of d.budgets) row[b.category] += c.conv(b.amount, b.currency);
      for (const a of d.activities) if (a.cost && a.costCurrency) row[BudgetCategory.ACTIVITIES] += c.conv(a.cost, a.costCurrency);
      for (const t of it.transportCosts) if (String(t.dayId) === String(d._id)) row[INTERCITY] += c.conv(t.amount, t.currency);
      for (const k of CATEGORIES) {
        row[k] = round2(row[k]);
        byCategory[k] = round2(byCategory[k] + row[k]);
      }
      const total = round2(CATEGORIES.reduce((s, k) => s + row[k], 0));
      return { dayId: d._id, dayNumber: d.order, date: dayDate(it.startDate, d.order), cityId: d.cityId, cityName: d.cityName, byCategory: row, total };
    });
    const total = round2(CATEGORIES.reduce((s, k) => s + byCategory[k], 0));
    return { currency: c.currency, rateDate: c.rateDate, stale: c.stale, total, byCategory, byDay };
  }

  /** ITN-09: consecutive days in the same city form one group (day count + budget subtotal). */
  private cityGroups(it: Pick<Itinerary, 'startDate' | 'days'>, dayTotals?: Map<string, number>) {
    const groups: {
      groupIndex: number;
      cityId: string;
      cityName: string;
      firstDay: number;
      lastDay: number;
      startDate: string;
      endDate: string;
      dayCount: number;
      budgetSubtotal: number | null;
    }[] = [];
    for (const d of it.days) {
      const last = groups[groups.length - 1];
      const t = dayTotals ? (dayTotals.get(String(d._id)) ?? 0) : null;
      if (last && last.cityId === d.cityId) {
        last.lastDay = d.order;
        last.endDate = dayDate(it.startDate, d.order);
        last.dayCount++;
        if (last.budgetSubtotal !== null && t !== null) last.budgetSubtotal = round2(last.budgetSubtotal + t);
      } else {
        groups.push({
          groupIndex: groups.length + 1,
          cityId: d.cityId,
          cityName: d.cityName,
          firstDay: d.order,
          lastDay: d.order,
          startDate: dayDate(it.startDate, d.order),
          endDate: dayDate(it.startDate, d.order),
          dayCount: 1,
          budgetSubtotal: t,
        });
      }
    }
    return groups;
  }

  /**
   * The full itinerary as returned to clients: day dates, per-day totals and city groups are
   * COMPUTED here (never stored), so they are always consistent after any change.
   */
  private async present(doc: ItineraryDocument | (Itinerary & { _id: Types.ObjectId }), currency: string, extra: Record<string, unknown> = {}) {
    const it = (typeof (doc as ItineraryDocument).toObject === 'function' ? (doc as ItineraryDocument).toObject() : doc) as Itinerary & {
      _id: Types.ObjectId;
      createdAt?: Date;
      updatedAt?: Date;
    };
    let budget: ReturnType<ItinerariesService['totals']> | null = null;
    let budgetError: string | undefined;
    try {
      budget = this.totals(it, await this.converter(it, currency));
    } catch (e) {
      budgetError = (e as Error).message; // e.g. exchange rates unavailable and nothing cached
    }
    const dayTotals = budget ? new Map(budget.byDay.map((d) => [String(d.dayId), d.total])) : undefined;
    const lastOrder = it.days.length;
    return {
      ...it,
      ...extra,
      endDate: lastOrder ? dayDate(it.startDate, lastOrder) : null,
      dayCount: lastOrder,
      days: it.days.map((d) => ({ ...d, date: dayDate(it.startDate, d.order), dayTotal: dayTotals?.get(String(d._id)) ?? null })),
      cityGroups: this.cityGroups(it, dayTotals),
      budgetCurrency: budget?.currency ?? currency,
      budgetTotal: budget?.total ?? null,
      rateDate: budget?.rateDate,
      ratesStale: budget?.stale,
      ...(budgetError ? { budgetError } : {}),
    };
  }

  // ======================= ITN-01 / ITN-03 / ITN-20 =======================

  async create(user: AuthUser, dto: CreateItineraryDto) {
    const countries = await this.assertCountries(dto.countries);
    const it = await this.itineraries.create({
      ownerId: new Types.ObjectId(user.id),
      title: dto.title,
      countries,
      startDate: parseDay(dto.startDate, 'startDate'),
      visibility: Visibility.PRIVATE, // ITN-01: private by default
    });
    return this.present(it, await this.preferredCurrency(user.id));
  }

  /** ITN-03: title, countries, start date, number of days, visibility - most recently updated first. */
  async mine(user: AuthUser, q: MyItinerariesQueryDto) {
    const page = await paginate(
      this.itineraries,
      { ownerId: new Types.ObjectId(user.id) },
      { ...q, sortBy: q.sortBy ?? 'updatedAt' },
      ['updatedAt', 'createdAt', 'startDate', 'title'],
      'title countries startDate visibility hidden clonedFrom createdAt updatedAt days._id',
    );
    return {
      ...page,
      items: page.items.map((i) => {
        const { days, ...rest } = i as Itinerary & { _id: Types.ObjectId };
        return { ...rest, dayCount: days.length, endDate: days.length ? dayDate(i.startDate, days.length) : null };
      }),
    };
  }

  async get(user: AuthUser, id: string) {
    const it = await this.loadOwned(user, id);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  async update(user: AuthUser, id: string, dto: UpdateItineraryDto) {
    const it = await this.loadOwned(user, id);
    if (dto.title !== undefined) it.title = dto.title;
    if (dto.countries !== undefined) it.countries = await this.assertCountries(dto.countries);
    if (dto.startDate !== undefined) it.startDate = parseDay(dto.startDate, 'startDate'); // all day dates move with it
    if (dto.visibility !== undefined) it.visibility = dto.visibility; // ITN-20: search reads this live
    await this.save(it);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  /** ITN-01: clones are separate documents, so deleting the original never touches them. */
  async remove(user: AuthUser, id: string) {
    const it = await this.loadOwned(user, id);
    const urls = this.imageUrls(it.days);
    await it.deleteOne();
    for (const url of urls) await this.deleteImageIfUnused(url);
    return { message: 'Itinerary deleted', id };
  }

  // ======================= ITN-05 / 07 / 08 days =======================

  async addDay(user: AuthUser, id: string, dto: AddDayDto) {
    const it = await this.loadOwned(user, id);
    if (it.days.length >= MAX_DAYS) throw new ConflictException(`An itinerary can have at most ${MAX_DAYS} days`);
    const city = await this.cityOrThrow(dto.cityId);
    const position = dto.position ?? it.days.length + 1;
    if (position > it.days.length + 1) bad(`position must be between 1 and ${it.days.length + 1}`, 'position');
    it.days.splice(position - 1, 0, {
      order: position,
      cityId: city.cityId,
      cityName: city.name,
      notes: dto.notes,
      activities: [],
      budgets: [],
    } as never);
    this.renumber(it);
    await this.save(it);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  async updateDay(user: AuthUser, id: string, dayId: string, dto: UpdateDayDto) {
    const it = await this.loadOwned(user, id);
    const day = this.findDay(it, dayId);
    if (dto.cityId !== undefined) {
      const city = await this.cityOrThrow(dto.cityId);
      day.cityId = city.cityId;
      day.cityName = city.name;
    }
    if (dto.notes !== undefined) day.notes = dto.notes;
    await this.save(it);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  /** ITN-07: remaining days renumbered; transport costs of that day go with it, totals recompute. */
  async deleteDay(user: AuthUser, id: string, dayId: string) {
    const it = await this.loadOwned(user, id);
    const day = this.findDay(it, dayId);
    const urls = this.imageUrls([day]);
    pull(it.days, day._id);
    it.transportCosts = it.transportCosts.filter((t) => String(t.dayId) !== String(dayId)) as never;
    this.renumber(it);
    await this.save(it);
    for (const url of urls) await this.deleteImageIfUnused(url);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  /** ITN-08: full new order (dayIds) or move one day (dayId + position). */
  async reorderDays(user: AuthUser, id: string, dto: ReorderDaysDto) {
    const it = await this.loadOwned(user, id);
    const current = it.days.map((d) => String(d._id));
    let newOrder: string[];
    if (dto.dayIds) {
      const same = dto.dayIds.length === current.length && new Set(dto.dayIds).size === current.length && dto.dayIds.every((d) => current.includes(d));
      if (!same) bad('dayIds must contain every day of the itinerary exactly once', 'dayIds');
      newOrder = dto.dayIds;
    } else if (dto.dayId && dto.position) {
      if (!current.includes(dto.dayId)) throw new NotFoundException('Day not found in this itinerary');
      if (dto.position > current.length) bad(`position must be between 1 and ${current.length}`, 'position');
      newOrder = current.filter((d) => d !== dto.dayId);
      newOrder.splice(dto.position - 1, 0, dto.dayId);
    } else {
      bad('Send either dayIds (full order) or dayId + position', 'dayIds');
    }
    const byId = new Map(it.days.map((d) => [String(d._id), (d as unknown as { toObject(): object }).toObject()]));
    it.set('days', newOrder.map((d, i) => ({ ...byId.get(d), order: i + 1 })));
    await this.save(it);
    return this.present(it, await this.preferredCurrency(user.id));
  }

  // ======================= ITN-10 / 12 activities =======================

  async addActivity(user: AuthUser, id: string, dayId: string, dto: CreateActivityDto) {
    const it = await this.loadOwned(user, id);
    const day = this.findDay(it, dayId);
    if (dto.cost !== undefined) await this.assertCurrency(dto.costCurrency!, 'costCurrency');
    day.activities.push({ ...defined(dto), images: [] } as never);
    await this.save(it);
    return day.activities[day.activities.length - 1];
  }

  async updateActivity(user: AuthUser, activityId: string, dto: UpdateActivityDto) {
    const it = await this.loadOwnedBy(user, 'days.activities._id', activityId, 'Activity');
    const { activity } = this.findActivity(it, activityId);
    if (dto.costCurrency) await this.assertCurrency(dto.costCurrency, 'costCurrency');
    if (dto.cost !== undefined && !dto.costCurrency && !activity.costCurrency) bad('costCurrency is required when cost is set', 'costCurrency');
    Object.assign(activity, defined(dto));
    await this.save(it);
    return activity;
  }

  async deleteActivity(user: AuthUser, activityId: string) {
    const it = await this.loadOwnedBy(user, 'days.activities._id', activityId, 'Activity');
    const { day, activity } = this.findActivity(it, activityId);
    const urls = activity.images.map((i) => i.url);
    pull(day.activities, activity._id);
    await this.save(it);
    for (const url of urls) await this.deleteImageIfUnused(url);
    return { message: 'Activity deleted', id: activityId };
  }

  /** ITN-12 / GEN-08: JPG/PNG, <= 5 MB (checked in saveImage), at most 5 per activity. */
  async addActivityImage(user: AuthUser, activityId: string, file?: Express.Multer.File) {
    const it = await this.loadOwnedBy(user, 'days.activities._id', activityId, 'Activity');
    const { activity } = this.findActivity(it, activityId);
    if (activity.images.length >= MAX_IMAGES_PER_ITEM) bad(`An activity can have at most ${MAX_IMAGES_PER_ITEM} images`, 'file');
    const url = saveImage(file, 'activities');
    activity.images.push({ url } as never);
    try {
      await this.save(it);
    } catch (e) {
      deleteImage(url); // don't leave an orphan file behind
      throw e;
    }
    return activity;
  }

  async deleteActivityImage(user: AuthUser, activityId: string, imageId: string) {
    const it = await this.loadOwnedBy(user, 'days.activities._id', activityId, 'Activity');
    const { activity } = this.findActivity(it, activityId);
    const img = activity.images.find((i) => String(i._id) === imageId);
    if (!img) throw new NotFoundException('Image not found');
    pull(activity.images, img._id);
    await this.save(it);
    await this.deleteImageIfUnused(img.url);
    return activity;
  }

  // ======================= ITN-14 budgets =======================

  async addBudget(user: AuthUser, id: string, dayId: string, dto: CreateBudgetDto) {
    const it = await this.loadOwned(user, id);
    const day = this.findDay(it, dayId);
    await this.assertCurrency(dto.currency);
    day.budgets.push(defined(dto) as never);
    await this.save(it);
    return day.budgets[day.budgets.length - 1];
  }

  private findBudget(it: ItineraryDocument, budgetId: string) {
    for (const day of it.days) {
      const b = day.budgets.find((x) => String(x._id) === budgetId);
      if (b) return { day, budget: b };
    }
    throw new NotFoundException('Budget entry not found');
  }

  async updateBudget(user: AuthUser, budgetId: string, dto: UpdateBudgetDto) {
    const it = await this.loadOwnedBy(user, 'days.budgets._id', budgetId, 'Budget entry');
    const { budget } = this.findBudget(it, budgetId);
    if (dto.currency) await this.assertCurrency(dto.currency);
    Object.assign(budget, defined(dto));
    await this.save(it);
    return budget;
  }

  async deleteBudget(user: AuthUser, budgetId: string) {
    const it = await this.loadOwnedBy(user, 'days.budgets._id', budgetId, 'Budget entry');
    const { day, budget } = this.findBudget(it, budgetId);
    pull(day.budgets, budget._id);
    await this.save(it);
    return { message: 'Budget entry deleted', id: budgetId };
  }

  // ======================= ITN-16 transport costs =======================

  private async enrichTransport(fromCityId: string, toCityId: string) {
    const [from, to] = [await this.cityOrThrow(fromCityId, 'fromCityId'), await this.cityOrThrow(toCityId, 'toCityId')];
    return { fromCityId: from.cityId, fromCityName: from.name, toCityId: to.cityId, toCityName: to.name };
  }

  async addTransport(user: AuthUser, id: string, dto: CreateTransportDto) {
    const it = await this.loadOwned(user, id);
    this.findDay(it, dto.dayId);
    await this.assertCurrency(dto.currency);
    const cities = await this.enrichTransport(dto.fromCityId, dto.toCityId);
    it.transportCosts.push({ ...defined(dto), ...cities, dayId: new Types.ObjectId(dto.dayId) } as never);
    await this.save(it);
    return it.transportCosts[it.transportCosts.length - 1];
  }

  async updateTransport(user: AuthUser, transportId: string, dto: UpdateTransportDto) {
    const it = await this.loadOwnedBy(user, 'transportCosts._id', transportId, 'Transport cost');
    const t = it.transportCosts.find((x) => String(x._id) === transportId)!;
    if (dto.dayId) this.findDay(it, dto.dayId);
    if (dto.currency) await this.assertCurrency(dto.currency);
    const cities = dto.fromCityId || dto.toCityId ? await this.enrichTransport(dto.fromCityId ?? t.fromCityId, dto.toCityId ?? t.toCityId) : {};
    Object.assign(t, { ...defined(dto), ...cities, ...(dto.dayId ? { dayId: new Types.ObjectId(dto.dayId) } : {}) });
    await this.save(it);
    return t;
  }

  async deleteTransport(user: AuthUser, transportId: string) {
    const it = await this.loadOwnedBy(user, 'transportCosts._id', transportId, 'Transport cost');
    pull(it.transportCosts, new Types.ObjectId(transportId));
    await this.save(it);
    return { message: 'Transport cost deleted', id: transportId };
  }

  // ======================= ITN-14 / 18 budget summary =======================

  async budgetSummary(user: AuthUser, id: string, currency?: string) {
    const it = await this.loadOwned(user, id);
    const target = (currency ?? (await this.preferredCurrency(user.id))).toUpperCase();
    const summary = this.totals(it, await this.converter(it, target)); // 400 bad currency / 503 no rates at all
    return {
      itineraryId: it._id,
      title: it.title,
      ...summary,
      cityGroups: this.cityGroups(it, new Map(summary.byDay.map((d) => [String(d.dayId), d.total]))),
      note: summary.stale ? 'Exchange-rate API unavailable: last cached rates were used' : undefined,
    };
  }

  // ======================= ITN-20 / 21 public search, view, clone =======================

  /** Public = PUBLIC, not hidden by an admin (GEN-10), owner not deactivated (ACC-12). */
  private publicStages(): PipelineStage[] {
    return [
      { $lookup: { from: 'users', localField: 'ownerId', foreignField: '_id', as: 'owner', pipeline: [{ $project: { name: 1, status: 1 } }] } },
      { $unwind: '$owner' },
      { $match: { 'owner.status': { $ne: AccountStatus.DEACTIVATED } } },
    ];
  }

  async publicSearch(q: PublicSearchQueryDto) {
    if (q.minDays !== undefined && q.maxDays !== undefined && q.minDays > q.maxDays) bad('minDays cannot be greater than maxDays', 'minDays');
    const match: FilterQuery<Itinerary> = { visibility: Visibility.PUBLIC, hidden: false };
    if (q.country) match.countries = q.country;
    if (q.cityId) match['days.cityId'] = q.cityId;
    if (q.q) {
      const rx = new RegExp(escapeRegex(q.q), 'i');
      const countryCodes = (await this.countries.find({ name: rx }, 'code').lean()).map((c) => c.code);
      match.$or = [
        { title: rx },
        { countries: { $in: [...countryCodes, q.q.toUpperCase()] } },
        { 'days.cityName': rx },
        { 'days.cityId': rx },
      ];
    }
    const sortBy = q.sortBy ?? 'updatedAt';
    const daysFilter: Record<string, number> = {};
    if (q.minDays !== undefined) daysFilter.$gte = q.minDays;
    if (q.maxDays !== undefined) daysFilter.$lte = q.maxDays;

    const [res] = await this.itineraries.aggregate([
      { $match: match },
      { $addFields: { dayCount: { $size: '$days' } } },
      ...(Object.keys(daysFilter).length ? [{ $match: { dayCount: daysFilter } }] : []),
      ...this.publicStages(),
      { $sort: { [sortBy]: q.order === 'asc' ? 1 : -1, _id: 1 } },
      {
        $facet: {
          items: [
            { $skip: (q.page - 1) * q.limit },
            { $limit: q.limit },
            {
              $project: {
                title: 1,
                countries: 1,
                startDate: 1,
                dayCount: 1,
                cloneCount: 1,
                updatedAt: 1,
                cities: { $setUnion: ['$days.cityName', []] },
                author: { id: '$owner._id', name: '$owner.name' },
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]);
    const total: number = res.total[0]?.n ?? 0;
    return {
      items: res.items,
      page: q.page,
      limit: q.limit,
      total,
      totalPages: Math.ceil(total / q.limit),
      message: total === 0 ? 'No itineraries found' : undefined,
    };
  }

  /** Loads an itinerary that the viewer may see read-only (or 404 - we don't reveal private ones). */
  private async loadViewable(id: string, viewer?: AuthUser) {
    const it = await this.itineraries.findById(id).lean();
    if (!it) throw new NotFoundException('Itinerary not found');
    const owner = await this.users.findById(it.ownerId, 'name status createdAt').lean();
    const isOwner = viewer && String(it.ownerId) === viewer.id;
    const isAdmin = viewer?.role === Role.ADMIN;
    const isPublic = it.visibility === Visibility.PUBLIC && !it.hidden && owner?.status !== AccountStatus.DEACTIVATED;
    if (!isPublic && !isOwner && !isAdmin) throw new NotFoundException('Itinerary not found');
    return { it, owner, isPublic };
  }

  /** ITN-21: read-only view with author, days, activities and budget. */
  async publicGet(id: string, viewer?: AuthUser, currency?: string) {
    const { it, owner } = await this.loadViewable(id, viewer);
    const target = currency ?? (await this.preferredCurrency(viewer?.id));
    const { ownerId: _o, attachedBookingIds: _b, ...rest } = it as Itinerary & { _id: Types.ObjectId };
    return this.present(rest as never, target, {
      readOnly: !viewer || String(it.ownerId) !== viewer.id,
      author: { id: it.ownerId, name: owner?.name ?? 'Deleted user' },
    });
  }

  /** ITN-21: deep copy with NEW ids, private, credits the author, independent of the original. */
  async clone(user: AuthUser, id: string) {
    const { it, owner, isPublic } = await this.loadViewable(id, user);
    if (!isPublic) throw new ForbiddenException('Only public itineraries can be cloned');

    const dayIdMap = new Map<string, Types.ObjectId>();
    const days = it.days.map((d) => {
      const newId = new Types.ObjectId();
      dayIdMap.set(String(d._id), newId);
      return {
        _id: newId,
        order: d.order,
        cityId: d.cityId,
        cityName: d.cityName,
        notes: d.notes,
        activities: d.activities.map(({ _id, images, ...a }) => ({
          ...a,
          _id: new Types.ObjectId(),
          images: images.map(({ _id: _i, ...img }) => ({ ...img, _id: new Types.ObjectId() })),
        })),
        budgets: d.budgets.map(({ _id, ...b }) => ({ ...b, _id: new Types.ObjectId() })),
      };
    });
    const transportCosts = it.transportCosts.map(({ _id, ...t }) => ({ ...t, _id: new Types.ObjectId(), dayId: dayIdMap.get(String(t.dayId)) }));

    const copy = await this.itineraries.create({
      ownerId: new Types.ObjectId(user.id),
      title: it.title,
      countries: it.countries,
      startDate: it.startDate,
      visibility: Visibility.PRIVATE,
      days,
      transportCosts,
      clonedFrom: {
        itineraryId: it._id,
        authorId: it.ownerId,
        authorName: owner?.name ?? 'Unknown',
        title: it.title,
        clonedAt: new Date(),
      },
    });
    await this.itineraries.updateOne({ _id: it._id }, { $inc: { cloneCount: 1 } });
    return this.present(copy, await this.preferredCurrency(user.id));
  }

  // ======================= ITN-25 / 26 search from the itinerary =======================

  /** ITN-25: check-in = group's first day, check-out = the day after its last day. Reuses HTL-11. */
  async hotels(user: AuthUser, id: string, q: ItineraryHotelsQueryDto) {
    const it = await this.loadOwned(user, id);
    const groups = this.cityGroups(it);
    if (!groups.length) throw new ConflictException('Add at least one day before searching hotels');
    const groupIndex = q.group ?? 1;
    const group = groups[groupIndex - 1];
    if (!group) bad(`group must be between 1 and ${groups.length}`, 'group');
    const checkIn = group.startDate;
    const checkOut = dayDate(it.startDate, group.lastDay + 1);
    const search = Object.assign(new HotelSearchDto(), {
      cityId: group.cityId,
      checkIn,
      checkOut,
      guests: q.guests,
      rooms: q.rooms ?? 1,
      sortBy: q.sortBy as HotelSortBy | undefined,
      order: q.order,
      page: q.page ?? 1,
      limit: q.limit ?? 10,
    });
    const result = await this.hotelsService.search(search);
    return { group, checkIn, checkOut, guests: q.guests, rooms: q.rooms ?? 1, ...result };
  }

  /** ITN-26: to any airport in the first day's city; dates default from the itinerary. Reuses FLT-11/12. */
  async flights(user: AuthUser, id: string, q: ItineraryFlightsQueryDto) {
    const it = await this.loadOwned(user, id);
    if (!it.days.length) throw new ConflictException('Add at least one day before searching flights');
    const firstDay = it.days[0];
    const airports = (await this.ref.airportsInCity(firstDay.cityId)).filter((a) => a.iataCode !== q.from);
    if (!airports.length) throw new NotFoundException(`No other airport found in ${firstDay.cityName}`);
    const tripType = q.tripType ?? 'ROUND_TRIP';
    const departDate = q.departDate ?? dayDate(it.startDate, 1);
    const returnDate = tripType === 'ROUND_TRIP' ? (q.returnDate ?? dayDate(it.startDate, it.days.length)) : undefined;

    const results = [];
    for (const a of airports) {
      const search = Object.assign(new FlightSearchDto(), {
        from: q.from,
        to: a.iataCode,
        departDate,
        returnDate,
        adults: q.adults ?? 1,
        children: q.children ?? 0,
        infants: q.infants ?? 0,
        cabinClass: q.cabinClass as CabinClass | undefined,
        sortBy: q.sortBy,
        order: q.order ?? 'asc',
        page: 1,
        limit: 20,
      });
      results.push({ destination: { iataCode: a.iataCode, name: a.name, cityName: a.cityName }, ...(await this.flightsService.search(search)) });
    }
    return { tripType, from: q.from, departDate, returnDate, destinationCity: firstDay.cityName, results };
  }
}
