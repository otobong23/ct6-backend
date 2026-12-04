import { CanActivate, ExecutionContext, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import { Model } from 'mongoose';
import { Reflector } from '@nestjs/core';
import { RateLimitCounter, RateLimitCounterDocument } from '../schemas/rate-limit-counter.schema.js';
import { RATE_LIMIT_KEY, RateLimitOptions } from '../security/rate-limit.js';

@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly config: ConfigService,
    @InjectModel(RateLimitCounter.name) private readonly counters: Model<RateLimitCounterDocument>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [context.getHandler(), context.getClass()]);
    if (!options) return true;
    const request = context.switchToHttp().getRequest();
    const route = `${request.method}:${request.route?.path ?? request.path}`;
    const ip = request.ip || request.socket?.remoteAddress || 'unknown';
    const email = typeof request.body?.email === 'string' ? request.body.email.trim().toLowerCase() : undefined;
    const identity = email || request.user?.sub;
    const now = Date.now();
    const ipHash = this.digest(ip);
    if (await this.increment(`${route}:ip:${ipHash}`, options.windowMs, now) > options.ipLimit) throw new HttpException('Too many requests. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    if (identity && options.identityLimit) {
      const identityHash = this.digest(identity);
      const identityWindow = options.identityWindowMs ?? options.windowMs;
      if (await this.increment(`${route}:identity:${identityHash}`, identityWindow, now) > options.identityLimit) throw new HttpException('Too many attempts for this account. Please try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private digest(value: string) { return createHash('sha256').update(this.config.getOrThrow<string>('JWT_SECRET')).update(value).digest('hex'); }

  private async increment(identity: string, windowMs: number, now: number): Promise<number> {
    const bucket = Math.floor(now / windowMs);
    const key = `${identity}:${bucket}`;
    const expiresAt = new Date((bucket + 2) * windowMs);
    try {
      const result = await this.counters.findOneAndUpdate({ key }, { $inc: { count: 1 }, $setOnInsert: { key, expiresAt } }, { upsert: true, new: true, setDefaultsOnInsert: true });
      return result?.count ?? 1;
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
      const result = await this.counters.findOneAndUpdate({ key }, { $inc: { count: 1 } }, { new: true });
      return result?.count ?? Number.MAX_SAFE_INTEGER;
    }
  }
}
