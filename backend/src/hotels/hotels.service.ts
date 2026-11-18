import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FilterQuery, Model } from 'mongoose';
import { Hotel } from './schemas/hotel.schemas';
import { CreateHotelDto, HotelPoliciesDto, UpdateHotelDto } from './hotels.dto';
import { AuthUser } from '../common/decorators';
import { Role } from '../common/enums';
import { assertOwnsProvider } from '../common/guards/roles.guard';
import { AuditService } from '../audit/audit.module';
import { ReferenceService } from '../reference/reference.module';
import { deleteImage, MAX_IMAGES_PER_ITEM, saveImage } from '../common/uploads';

@Injectable()
export class HotelsService {
  constructor(
    @InjectModel(Hotel.name) private readonly hotels: Model<Hotel>,
    private readonly reference: ReferenceService,
    private readonly audit: AuditService,
  ) {}

  /** Checks the city exists and returns the denormalised place fields stored on the hotel. */
  private async resolvePlace(cityId: string) {
    const city = await this.reference.findCity(cityId);
    if (!city) {
      throw new BadRequestException({ message: 'Validation failed', details: ['cityId: unknown city'] });
    }
    return { cityId, cityName: city.name, countryCode: city.countryCode };
  }

  private async updateOwned(user: AuthUser, id: string, update: Record<string, unknown>) {
    assertOwnsProvider(user, id);
    const hotel = await this.hotels.findByIdAndUpdate(id, update, { new: true, runValidators: true });
    if (!hotel) throw new NotFoundException('Hotel not found');
    return hotel;
  }

  /** HTL-01 (admin) */
  async create(admin: AuthUser, dto: CreateHotelDto) {
    const place = await this.resolvePlace(dto.cityId);
    const hotel = await this.hotels.create({ ...dto, ...place });
    await this.audit.log({ actor: admin, action: 'HOTEL_CREATED', targetType: 'hotel', targetId: hotel._id });
    return hotel;
  }

  /** HTL-02: deactivated hotels are hidden from the public, visible to admins and their own moderator. */
  async get(id: string, viewer?: AuthUser) {
    const hotel = await this.hotels.findById(id).lean();
    const privileged = viewer && (viewer.role === Role.ADMIN || viewer.providerId === id);
    if (!hotel || (!hotel.isActive && !privileged)) throw new NotFoundException('Hotel not found');
    if (!privileged) delete (hotel as { moderatorId?: unknown }).moderatorId;
    return hotel;
  }

  /** HTL-01 (moderator: own hotel) */
  async update(user: AuthUser, id: string, dto: UpdateHotelDto) {
    assertOwnsProvider(user, id);
    const set: Record<string, unknown> = { ...dto };
    if (dto.cityId) Object.assign(set, await this.resolvePlace(dto.cityId));
    return this.updateOwned(user, id, { $set: set });
  }

  /** HTL-09 + HTL-10 */
  async setPolicies(user: AuthUser, id: string, dto: HotelPoliciesDto) {
    assertOwnsProvider(user, id);
    if (!dto.checkInTime && !dto.checkOutTime && !dto.tiers) {
      throw new BadRequestException({
        message: 'Validation failed',
        details: ['Send at least one of: checkInTime, checkOutTime, tiers'],
      });
    }
    const set: Record<string, unknown> = {};
    if (dto.checkInTime) set.checkInTime = dto.checkInTime;
    if (dto.checkOutTime) set.checkOutTime = dto.checkOutTime;
    if (dto.tiers) {
      const days = dto.tiers.map((t) => t.minDaysBefore);
      if (new Set(days).size !== days.length) {
        throw new BadRequestException({ message: 'Validation failed', details: ['Each days-before threshold must be unique'] });
      }
      set.cancellationTiers = [...dto.tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
    }
    return this.updateOwned(user, id, { $set: set, $inc: { policyVersion: 1 } });
  }

  /** HTL-01 + GEN-08: max 5 images per hotel. */
  async addImage(user: AuthUser, id: string, file?: Express.Multer.File) {
    assertOwnsProvider(user, id);
    if (!(await this.hotels.exists({ _id: id }))) throw new NotFoundException('Hotel not found');
    const url = saveImage(file, 'hotels'); // validates type and size
    // The "images.4 does not exist" condition makes the limit check and the push one atomic step.
    const filter = { _id: id, [`images.${MAX_IMAGES_PER_ITEM - 1}`]: { $exists: false } } as FilterQuery<Hotel>;
    const hotel = await this.hotels.findOneAndUpdate(filter, { $push: { images: { url } } }, { new: true });
    if (!hotel) {
      deleteImage(url);
      throw new BadRequestException(`A hotel can have at most ${MAX_IMAGES_PER_ITEM} images`);
    }
    return hotel;
  }

  async removeImage(user: AuthUser, id: string, imageId: string) {
    assertOwnsProvider(user, id);
    const hotel = await this.hotels.findById(id);
    if (!hotel) throw new NotFoundException('Hotel not found');
    const image = hotel.images.find((i) => String(i._id) === imageId);
    if (!image) throw new NotFoundException('Image not found');
    const updated = await this.hotels.findByIdAndUpdate(id, { $pull: { images: { _id: imageId } } }, { new: true });
    deleteImage(image.url);
    return updated;
  }
}