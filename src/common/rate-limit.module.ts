import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { RateLimitCounter, RateLimitCounterSchema } from './schemas/rate-limit-counter.schema.js';
import { RateLimitGuard } from './guard/rate-limit.guard.js';

@Module({
  imports: [MongooseModule.forFeature([{ name: RateLimitCounter.name, schema: RateLimitCounterSchema }])],
  providers: [RateLimitGuard],
  exports: [RateLimitGuard],
})
export class RateLimitModule {}
