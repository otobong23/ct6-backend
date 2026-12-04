import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type RateLimitCounterDocument = HydratedDocument<RateLimitCounter>;

@Schema({ collection: 'rate_limit_counters', versionKey: false })
export class RateLimitCounter {
  @Prop({ required: true, unique: true }) key!: string;
  @Prop({ required: true, default: 0 }) count!: number;
  @Prop({ required: true, expires: 0 }) expiresAt!: Date;
}

export const RateLimitCounterSchema = SchemaFactory.createForClass(RateLimitCounter);
