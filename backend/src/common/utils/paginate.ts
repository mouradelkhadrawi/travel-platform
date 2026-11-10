import { FilterQuery, Model } from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { Paginated, PaginationQueryDto } from '../dto/pagination.dto';

/**
 * Runs a paginated, sorted find on any model.
 * `allowedSort` whitelists sortable fields so clients can't sort on arbitrary/secret fields.
 */
export async function paginate<T>(
  model: Model<T>,
  filter: FilterQuery<T>,
  q: PaginationQueryDto,
  allowedSort: string[] = ['createdAt'],
  projection?: string,
): Promise<Paginated<T>> {
  const sortBy = q.sortBy ?? allowedSort[0];
  if (!allowedSort.includes(sortBy)) {
    throw new BadRequestException(`sortBy must be one of: ${allowedSort.join(', ')}`);
  }
  const [items, total] = await Promise.all([
    model
      .find(filter, projection)
      .sort({ [sortBy]: q.order === 'asc' ? 1 : -1, _id: 1 })
      .skip((q.page - 1) * q.limit)
      .limit(q.limit)
      .lean<T[]>()
      .exec(),
    model.countDocuments(filter).exec(),
  ]);
  return { items, page: q.page, limit: q.limit, total, totalPages: Math.ceil(total / q.limit) };
}
