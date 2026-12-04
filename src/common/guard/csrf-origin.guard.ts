import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

@Injectable()
export class CsrfOriginGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    const origin = request.headers.origin;
    // Non-browser integrations do not send Origin; browsers do on cross-origin writes.
    const allowedOrigins = new Set(['https://ct6.space', 'https://www.ct6.space']);
    if (this.config.get<string>('NODE_ENV') !== 'production') {
      allowedOrigins.add('http://localhost:3000');
      allowedOrigins.add('http://127.0.0.1:3000');
    }
    if (origin && !allowedOrigins.has(origin)) throw new ForbiddenException('Request origin is not allowed');
    return true;
  }
}
