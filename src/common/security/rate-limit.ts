import { SetMetadata } from '@nestjs/common';

export const RATE_LIMIT_KEY = 'route_rate_limit';
export type RateLimitOptions = { ipLimit: number; windowMs: number; identityLimit?: number; identityWindowMs?: number };
export const RateLimit = (options: RateLimitOptions) => SetMetadata(RATE_LIMIT_KEY, options);
