import { Body, Controller, Delete, Get, HttpCode, Module, Patch, Res } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsString } from 'class-validator';
import { Response } from 'express';
import { UsersService } from './users.service';
import { SessionsService } from './sessions.service';
import { UpdateProfileDto } from './dto/user.dto';
import { AuthUser, CurrentUser } from '../common/decorators';
import { clearAuthCookies } from '../auth/cookie.util';
import { ReferenceModule } from '../reference/reference.module';

class DeleteAccountDto {
  @ApiProperty({ description: 'Re-enter password to confirm' }) @IsString() password: string;
}

@ApiTags('Users')
@ApiCookieAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'ACC-11 My profile' })
  me(@CurrentUser() user: AuthUser) {
    return this.users.getProfile(user.id);
  }

  @Patch('me')
  @ApiOperation({ summary: 'ACC-09 Edit name, phone, preferred currency' })
  update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto);
  }

  @Delete('me')
  @HttpCode(200)
  @ApiOperation({ summary: 'ACC-12 Deactivate my account (blocked while upcoming confirmed bookings exist)' })
  async remove(@CurrentUser() user: AuthUser, @Body() dto: DeleteAccountDto, @Res({ passthrough: true }) res: Response) {
    await this.users.deactivate(user.id, dto.password);
    clearAuthCookies(res);
    return { success: true, message: 'Account deactivated' };
  }
}

// User + Session models are registered in the global ModelsModule.
@Module({
  imports: [ReferenceModule],
  controllers: [UsersController],
  providers: [UsersService, SessionsService],
  exports: [UsersService, SessionsService],
})
export class UsersModule {}
