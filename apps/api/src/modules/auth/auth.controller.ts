import {
  Controller,
  Post,
  Get,
  Delete,
  Param,
  Body,
  Req,
  Res,
  UseGuards,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import {
  RegisterDto,
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
  ResetPasswordDto,
  ChangePasswordDto,
  VerifyEmailDto,
} from './dto/auth.dto';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';

const ACCESS_COOKIE_NAME = 'sonora_access_token';
const REFRESH_COOKIE_NAME = 'sonora_refresh_token';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
  ) {}

  private getCookieOptions(req: Request) {
    const explicit = this.config.get<string>('COOKIE_SECURE');
    const isHttps =
      req.secure ||
      req.headers['x-forwarded-proto'] === 'https' ||
      (req.headers.origin || '').startsWith('https://');
    const secure = explicit === 'false' ? false : isHttps;
    const frontendUrl = this.config.get<string>('FRONTEND_URL', '');
    const reqHost = req.headers.host || '';
    const isCrossSiteHttps =
      secure && Boolean(frontendUrl) && Boolean(reqHost) && !frontendUrl.includes(reqHost);
    return {
      httpOnly: true,
      sameSite: (isCrossSiteHttps ? 'none' : 'lax') as 'none' | 'lax',
      secure,
    };
  }

  private setAuthCookies(
    req: Request,
    res: Response,
    accessToken: string,
    refreshToken: string,
    ttlDays = 90,
    accessMaxAgeMs = 7 * 24 * 60 * 60 * 1000,
  ) {
    const base = this.getCookieOptions(req);
    res.cookie(ACCESS_COOKIE_NAME, accessToken, {
      ...base,
      path: '/',
      maxAge: Math.max(accessMaxAgeMs, 60_000),
    });
    res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
      ...base,
      path: '/',
      maxAge: ttlDays * 24 * 60 * 60 * 1000,
    });
  }

  private getDefaultRouteForRole(role: Role): string {
    if (role === Role.ADMIN) return '/admin';
    if (role === Role.ARTIST) return '/profile';
    return '/home';
  }

  private clearAuthCookies(res: Response) {
    res.clearCookie(ACCESS_COOKIE_NAME, { path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/' });
    res.clearCookie(REFRESH_COOKIE_NAME, { path: '/api/auth' });
  }

  @Get('providers')
  getProviders() {
    return {
      emailPassword: true,
      google: this.authService.isGoogleEnabled(),
    };
  }

  @Post('register')
  async register(
    @Body() dto: RegisterDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.register(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setAuthCookies(
      req,
      res,
      result.accessToken,
      result.refreshToken,
      result.ttlDays,
      result.accessMaxAgeMs,
    );
    return result;
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.authService.login(dto, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setAuthCookies(
      req,
      res,
      result.accessToken,
      result.refreshToken,
      result.ttlDays,
      result.accessMaxAgeMs,
    );
    return result;
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await this.authService.refresh(token, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setAuthCookies(
      req,
      res,
      result.accessToken,
      result.refreshToken,
      result.ttlDays,
      result.accessMaxAgeMs,
    );
    return result;
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @Body() dto: RefreshTokenDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = dto.refreshToken || req.cookies?.[REFRESH_COOKIE_NAME];
    this.clearAuthCookies(res);
    return this.authService.logout(token);
  }

  @Post('logout-all')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @CurrentUser() user: AuthUser,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.clearAuthCookies(res);
    return this.authService.logoutAll(user.id, { ipAddress: req.ip });
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  async me(@CurrentUser() user: AuthUser) {
    return this.authService.getMe(user.id);
  }

  @Post('request-verification')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  requestVerification(@CurrentUser() user: AuthUser) {
    return this.authService.requestEmailVerification(user.id);
  }

  @Post('verify-email')
  @HttpCode(HttpStatus.OK)
  verifyEmail(@Body() dto: VerifyEmailDto) {
    return this.authService.verifyEmail(dto);
  }

  @Get('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  listSessions(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.authService.listSessions(user.id, req.cookies?.[REFRESH_COOKIE_NAME]);
  }

  @Delete('sessions/:id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  revokeSession(@CurrentUser() user: AuthUser, @Param('id') sessionId: string) {
    return this.authService.revokeSession(user.id, sessionId);
  }

  @Delete('sessions')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  revokeOtherSessions(@CurrentUser() user: AuthUser, @Req() req: Request) {
    return this.authService.revokeOtherSessions(user.id, req.cookies?.[REFRESH_COOKIE_NAME]);
  }

  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  async forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.authService.forgotPassword(dto);
  }

  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  async resetPassword(@Body() dto: ResetPasswordDto) {
    return this.authService.resetPassword(dto);
  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
  ) {
    return this.authService.changePassword(user.id, dto);
  }

  @Get('google')
  @UseGuards(AuthGuard('google'))
  googleAuth() {
    if (!this.authService.isGoogleEnabled()) {
      throw new ServiceUnavailableException('Google OAuth is not configured on this server');
    }
  }

  @Get('google/callback')
  @UseGuards(AuthGuard('google'))
  async googleCallback(@Req() req: Request, @Res() res: Response) {
    const googleUser = req.user as {
      googleId: string;
      email?: string;
      displayName: string;
      avatarUrl?: string;
    };
    const result = await this.authService.handleGoogleLogin(googleUser, {
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'],
    });
    this.setAuthCookies(
      req,
      res,
      result.accessToken,
      result.refreshToken,
      result.ttlDays,
      result.accessMaxAgeMs,
    );
    const frontendUrl = this.config.get<string>('FRONTEND_URL', 'http://localhost:3000');
    const targetRoute = this.getDefaultRouteForRole(result.user.role);
    res.redirect(`${frontendUrl}${targetRoute}?oauth=success`);
  }
}
