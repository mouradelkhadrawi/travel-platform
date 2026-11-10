import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBody, ApiConsumes, ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Model, Types } from 'mongoose';
import { Airline } from './schemas/airline.schema';
import { AuthUser, CurrentUser, Public, Roles } from '../common/decorators';
import { Role } from '../common/enums';
import { assertOwnsProvider } from '../common/guards/roles.guard';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { AuditService } from '../audit/audit.module';
import { deleteImage, IMAGE_UPLOAD_BODY, IMAGE_UPLOAD_OPTIONS, saveImage } from '../common/uploads';
import { BaggagePolicyDto, CancellationPolicyDto, CreateAirlineDto, UpdateAirlineDto } from './airlines.dto';

/**
 * REFERENCE IMPLEMENTATION for provider ownership - hotels follow the same pattern:
 *  - admin creates the provider (FLT-01 / HTL-01), then the moderator linked to it (ACC-13)
 *  - every moderator write calls assertOwnsProvider(user, id)
 */
@Injectable()
export class AirlinesService {
  constructor(
    @InjectModel(Airline.name) private readonly airlines: Model<Airline>,
    private readonly audit: AuditService,
  ) {}

  /** FLT-01 (admin) */
  async create(admin: AuthUser, dto: CreateAirlineDto) {
    const a = await this.airlines.create({ name: dto.name, code: dto.code.toUpperCase() });
    await this.audit.log({ actor: admin, action: 'AIRLINE_CREATED', targetType: 'airline', targetId: a._id });
    return a;
  }

  async get(id: string, viewer?: AuthUser) {
    const a = await this.airlines.findById(id).lean();
    // Deactivated airlines are hidden from the public but visible to their moderator and admins.
    const privileged = viewer && (viewer.role === Role.ADMIN || viewer.providerId === id);
    if (!a || (!a.isActive && !privileged)) throw new NotFoundException('Airline not found');
    return a;
  }

  private async updateOwned(user: AuthUser, id: string, update: Record<string, unknown>) {
    assertOwnsProvider(user, id);
    const a = await this.airlines.findByIdAndUpdate(id, update, { new: true, runValidators: true });
    if (!a) throw new NotFoundException('Airline not found');
    return a;
  }

  /** FLT-01 (moderator: own airline) */
  update(user: AuthUser, id: string, dto: UpdateAirlineDto) {
    if (dto.code) dto.code = dto.code.toUpperCase();
    return this.updateOwned(user, id, { $set: dto });
  }

  /** FLT-01 + GEN-08: exactly 1 logo; uploading replaces the old one. */
  async setLogo(user: AuthUser, id: string, file?: Express.Multer.File) {
    assertOwnsProvider(user, id);
    const existing = await this.airlines.findById(id);
    if (!existing) throw new NotFoundException('Airline not found');
    const url = saveImage(file, 'airlines');
    deleteImage(existing.logoUrl);
    existing.logoUrl = url;
    return existing.save();
  }

  /** FLT-08 */
  setBaggagePolicy(user: AuthUser, id: string, dto: BaggagePolicyDto) {
    return this.updateOwned(user, id, { extraBaggage: dto, $inc: { policyVersion: 1 } });
  }

  /** FLT-09: thresholds must be unique. Stored sorted (highest first) for readability. */
  setCancellationPolicy(user: AuthUser, id: string, dto: CancellationPolicyDto) {
    const days = dto.tiers.map((t) => t.minDaysBefore);
    if (new Set(days).size !== days.length) {
      throw new BadRequestException({ message: 'Validation failed', details: ['Each days-before threshold must be unique'] });
    }
    const tiers = [...dto.tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
    return this.updateOwned(user, id, { cancellationTiers: tiers, $inc: { policyVersion: 1 } });
  }

  /** Used by flights / bookings. */
  async getActiveOrThrow(id: string | Types.ObjectId) {
    const a = await this.airlines.findById(id);
    if (!a || !a.isActive) throw new NotFoundException('Airline not found or inactive');
    return a;
  }
}

@ApiTags('Airlines')
@Controller('airlines')
export class AirlinesController {
  constructor(private readonly service: AirlinesService) {}

  @Post()
  @ApiCookieAuth()
  @Roles(Role.ADMIN)
  @ApiOperation({ summary: 'FLT-01 (admin) Create an airline - then create its moderator via POST /admin/moderators' })
  create(@CurrentUser() u: AuthUser, @Body() dto: CreateAirlineDto) {
    return this.service.create(u, dto);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'FLT-01 Airline profile with baggage & cancellation policy' })
  get(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() u?: AuthUser) {
    return this.service.get(id, u);
  }

  @Patch(':id')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR, Role.ADMIN)
  @ApiOperation({ summary: 'FLT-01 Edit name / code (own airline only)' })
  update(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateAirlineDto) {
    return this.service.update(u, id, dto);
  }

  @Post(':id/logo')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR, Role.ADMIN)
  @ApiConsumes('multipart/form-data')
  @ApiBody(IMAGE_UPLOAD_BODY)
  @UseInterceptors(FileInterceptor('file', IMAGE_UPLOAD_OPTIONS))
  @ApiOperation({ summary: 'FLT-01/GEN-08 Upload logo (JPG/PNG <= 5 MB, replaces existing)' })
  logo(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @UploadedFile() file: Express.Multer.File) {
    return this.service.setLogo(u, id, file);
  }

  @Put(':id/baggage-policy')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-08 Extra-baggage price and max extra bags per passenger' })
  baggage(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: BaggagePolicyDto) {
    return this.service.setBaggagePolicy(u, id, dto);
  }

  @Put(':id/cancellation-policy')
  @ApiCookieAuth()
  @Roles(Role.AIRLINE_MODERATOR)
  @ApiOperation({ summary: 'FLT-09 Cancellation tiers (days before departure -> refund %)' })
  cancellation(@CurrentUser() u: AuthUser, @Param('id', ParseObjectIdPipe) id: string, @Body() dto: CancellationPolicyDto) {
    return this.service.setCancellationPolicy(u, id, dto);
  }
}

@Module({
  controllers: [AirlinesController],
  providers: [AirlinesService],
  exports: [AirlinesService],
})
export class AirlinesModule {}
