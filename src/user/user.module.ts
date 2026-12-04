import { Module } from '@nestjs/common';
import { UserService } from './user.service.js';
import { MongooseModule } from '@nestjs/mongoose';
import { User, UserSchema } from '../common/schemas/user/user.schema.js';
import { UserController } from './user.controller.js';
import { Transaction, TransactionSchema } from '../transaction/schemas/transaction.schema.js';
import { Crew, CrewSchema } from '../crew/schema/userCrew.schema.js';
import { CopyTradePurchase, CopyTradePurchaseSchema } from '../copy-trading/schemas/copy-trade-purchase.schema.js';
import { Earner, EarnerSchema } from '../transaction/schemas/earner.schema.js';
import { UserOrder, UserOrderSchema } from '../transaction/schemas/userOrder.schema.js';
import { RateLimitCounter, RateLimitCounterSchema } from '../common/schemas/rate-limit-counter.schema.js';
import { RateLimitGuard } from '../common/guard/rate-limit.guard.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: User.name, schema: UserSchema },
      { name: Transaction.name, schema: TransactionSchema },
      { name: Crew.name, schema: CrewSchema },
      { name: CopyTradePurchase.name, schema: CopyTradePurchaseSchema },
      { name: Earner.name, schema: EarnerSchema },
      { name: UserOrder.name, schema: UserOrderSchema },
      { name: RateLimitCounter.name, schema: RateLimitCounterSchema },
    ])
  ],
  controllers: [UserController],
  providers: [UserService, RateLimitGuard],
  exports: [UserService],
})
export class UserModule {}
