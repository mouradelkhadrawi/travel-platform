import { Body, Controller, Get, HttpCode, Ip, Module, Patch, Post, Req, Res } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, RegisterDto } from './dto/auth.dto';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { AllowPendingPasswordChange, AuthUser, CurrentUser, Public } from '../common/decorators';
import { clearAuthCookies, REFRESH_COOKIE, setAuthCookies } from './cookie.util';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  private writeCookies(res: Response, t: { accessToken: string; refreshToken: string }) {
    setAuthCookies(res, { token: t.accessToken, maxAgeMs: this.auth.accessMs }, { token: t.refreshToken, maxAgeMs: this.auth.refreshMs });
  }

  @Public()
  @Post('register')
  @ApiOperation({ summary: 'ACC-01 Register (name, unique email, password, consent)' })
  register(@Body() dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({
    summary: 'ACC-04/05 Log in. Sets httpOnly access + refresh cookies; Swagger sends them automatically.',
    description: 'Response `mustChangePassword: true` means only change-password, me, logout and refresh are allowed (ACC-07a/13).',
  })
  async login(@Body() dto: LoginDto, @Ip() ip: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const result = await this.auth.login(dto, { ip, userAgent: req.headers['user-agent'] });
    this.writeCookies(res, result);
    return { user: result.user, mustChangePassword: result.user.mustChangePassword };
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'ACC-06 Get a new access token using the refresh cookie (rotates the refresh token)' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const t = await this.auth.refresh(req.cookies?.[REFRESH_COOKIE]);
    this.writeCookies(res, t);
    return { success: true };
  }

  @Post('logout')
  @HttpCode(200)
  @ApiCookieAuth()
  @AllowPendingPasswordChange()
  @ApiOperation({ summary: 'ACC-06 Log out: clears cookies and revokes the refresh token on the server' })
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user.sessionId);
    clearAuthCookies(res);
    return { success: true };
  }

  @Patch('change-password')
  @ApiCookieAuth()
  @AllowPendingPasswordChange()
  @ApiOperation({ summary: 'ACC-08 Change password (also required after an admin-set temporary password)' })
  async changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    await this.auth.changePassword(user.id, user.sessionId, dto);
    return { success: true };
  }

  @Get('me')
  @ApiCookieAuth()
  @AllowPendingPasswordChange()
  @ApiOperation({ summary: 'ACC-19 Current user + role (the frontend gets the user only from here)' })
  me(@CurrentUser() user: AuthUser) {
    return this.users.getProfile(user.id);
  }

  // ACC-02 verify-email and ACC-07 forgot/reset-password are OPTIONAL bonuses.
}

@Module({
  imports: [
    UsersModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({ secret: config.get<string>('auth.jwtSecret') }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
