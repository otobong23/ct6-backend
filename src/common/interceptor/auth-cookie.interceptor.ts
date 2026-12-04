import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Response } from 'express';
import { map, Observable } from 'rxjs';
import { ACCESS_COOKIE, REFRESH_COOKIE } from '../security/cookies.js';

function durationMs(value: string | undefined, fallback: number): number {
  const match = value?.trim().match(/^(\d+)\s*(s|m|h|d)$/i);
  if (!match) return fallback;
  const units: Record<string, number> = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 };
  return Number(match[1]) * units[match[2].toLowerCase()];
}

@Injectable()
export class AuthCookieInterceptor implements NestInterceptor {
  constructor(private readonly config: ConfigService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    const production = this.config.get<string>('NODE_ENV') === 'production';
    return next.handle().pipe(map((body: any) => {
      if (!body || typeof body !== 'object' || typeof body.accessToken !== 'string' || typeof body.refreshToken !== 'string') return body;
      const common = { httpOnly: true, secure: production, sameSite: 'lax' as const, path: '/' };
      response.cookie(ACCESS_COOKIE, body.accessToken, { ...common, maxAge: durationMs(this.config.get<string>('JWT_ACCESS_EXPIRATION'), 15 * 60_000) });
      response.cookie(REFRESH_COOKIE, body.refreshToken, { ...common, maxAge: durationMs(this.config.get<string>('JWT_REFRESH_EXPIRATION'), 7 * 86_400_000) });
      const safeBody = { ...body };
      delete safeBody.accessToken;
      delete safeBody.refreshToken;
      return safeBody;
    }));
  }
}
