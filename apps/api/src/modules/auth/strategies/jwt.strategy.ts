import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { PrismaService } from '../../../prisma/prisma.service';
import { CacheService } from '../../../cache/cache.service';
import { AuthUser } from '../../../common/decorators/current-user.decorator';

export interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

function extractJwtFromCookieOrHeader(req: Request): string | null {
  const fromHeader = ExtractJwt.fromAuthHeaderAsBearerToken()(req);
  if (fromHeader) return fromHeader;
  if (req?.cookies?.sonora_access_token) {
    return req.cookies.sonora_access_token as string;
  }
  return null;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
  ) {
    super({
      jwtFromRequest: extractJwtFromCookieOrHeader,
      ignoreExpiration: false,
      secretOrKey: config.get<string>(
        'JWT_ACCESS_SECRET',
        'sonora-dev-access-secret-key-at-least-32-characters-long',
      ),
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    const cacheKey = `tunify:auth:user:${payload.sub}`;
    const cached = await this.cache.get<AuthUser & { isActive?: boolean }>(cacheKey);
    if (cached) {
      if (cached.isActive === false) {
        throw new UnauthorizedException('User account is inactive or does not exist');
      }
      return {
        id: cached.id,
        email: cached.email,
        role: cached.role,
        username: cached.username,
      };
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        profile: { select: { username: true } },
      },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('User account is inactive or does not exist');
    }

    const authUser: AuthUser = {
      id: user.id,
      email: user.email,
      role: user.role,
      username: user.profile?.username,
    };
    await this.cache.set(cacheKey, { ...authUser, isActive: true }, 60);
    return authUser;
  }
}
