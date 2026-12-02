import { ConflictException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { User, UserDocument } from '../common/schemas/user/user.schema.js';
import { UpdateUserDTO } from './dto/update.user.dto.js';
import { WalletPasswordDto } from './dto/wallet-password.dto.js';
import { comparedHashed, HashData } from '../common/hashed/hashed.data.js';
import { BindWalletAddressDto } from './dto/bind-wallet-address.dto.js';
import { Transaction, TransactionDocument } from '../transaction/schemas/transaction.schema.js';
import { Crew, CrewDocument, CrewMember } from '../crew/schema/userCrew.schema.js';
import { CopyTradePurchase, CopyTradePurchaseDocument } from '../copy-trading/schemas/copy-trade-purchase.schema.js';
import { Earner, EarnerDocument } from '../transaction/schemas/earner.schema.js';
import { UserOrder, UserOrderDocument } from '../transaction/schemas/userOrder.schema.js';

/** Owns profile data only. Account creation, credentials and tokens belong to AuthService. */
@Injectable()
export class UserService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
    @InjectModel(Transaction.name) private readonly transactionModel: Model<TransactionDocument>,
    @InjectModel(Crew.name) private readonly crewModel: Model<CrewDocument>,
    @InjectModel(CopyTradePurchase.name) private readonly copyTradePurchaseModel: Model<CopyTradePurchaseDocument>,
    @InjectModel(Earner.name) private readonly earnerModel: Model<EarnerDocument>,
    @InjectModel(UserOrder.name) private readonly userOrderModel: Model<UserOrderDocument>,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  async findUserById(id: string) {
    const user = await this.userModel.findById(id).select('+walletPassword -password -refreshToken -accessToken -randomToken');
    if (!user) throw new NotFoundException('User not found');
    return { ...user.toObject(), walletPassword: Boolean(user.walletPassword) };
  }

  async updateProfile(id: string, updateData: UpdateUserDTO) {
    const user = await this.userModel.findByIdAndUpdate(id, updateData, { new: true, runValidators: true });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async createWalletPassword(id: string, dto: WalletPasswordDto) {
    const user = await this.userModel.findById(id).select('+walletPassword');
    if (!user) throw new NotFoundException('User not found');
    if (user.walletPassword) throw new ConflictException('A wallet password already exists. Use the change option.');
    user.walletPassword = await HashData(dto.newPassword);
    await user.save();
    return { success: true, message: 'Wallet password created successfully' };
  }

  async changeWalletPassword(id: string, dto: WalletPasswordDto) {
    const user = await this.userModel.findById(id).select('+walletPassword');
    if (!user) throw new NotFoundException('User not found');
    if (!user.walletPassword) throw new ConflictException('Create a wallet password before changing it.');
    if (!dto.currentPassword || !(await comparedHashed(dto.currentPassword, user.walletPassword))) {
      throw new UnauthorizedException('Current wallet password is incorrect');
    }
    user.walletPassword = await HashData(dto.newPassword);
    await user.save();
    return { success: true, message: 'Wallet password changed successfully' };
  }

  async bindWalletAddress(id: string, dto: BindWalletAddressDto) {
    const user = await this.userModel.findById(id).select('+walletPassword');
    if (!user) throw new NotFoundException('User not found');
    if (!user.walletPassword) throw new ConflictException('Create a wallet password before binding a wallet address.');
    if (!(await comparedHashed(dto.walletPassword, user.walletPassword))) {
      throw new UnauthorizedException('Wallet password is incorrect');
    }
    user.walletAddress = dto.walletAddress.trim();
    await user.save();
    return { success: true, message: 'Wallet address updated successfully', walletAddress: user.walletAddress };
  }

  async deleteOwnAccount(id: string) {
    const session = await this.connection.startSession();
    let deletedCounts = { transactions: 0, crews: 0, copyTradePurchases: 0, earners: 0, orders: 0 };
    try {
      await session.withTransaction(async () => {
        const user = await this.userModel.findById(id).select('_id userID email').session(session);
        if (!user) throw new NotFoundException('User not found');

        const crewsContainingUser = await this.crewModel.find({
          $or: [
            { level_1: { $elemMatch: { userID: user.userID } } },
            { level_2: { $elemMatch: { userID: user.userID } } },
            { level_3: { $elemMatch: { userID: user.userID } } },
          ],
        }).session(session);

        for (const crew of crewsContainingUser) {
          for (const level of ['level_1', 'level_2', 'level_3'] as const) {
            const members = crew[level] as CrewMember[];
            const removedMembers = members.filter((member) => member.userID === user.userID);
            if (!removedMembers.length) continue;
            crew[level] = members.filter((member) => member.userID !== user.userID) as CrewMember[];
            crew.totalMembers = Math.max(0, crew.totalMembers - removedMembers.length);
            crew.totalCrewDeposits = Math.max(0, crew.totalCrewDeposits - removedMembers.reduce((sum, member) => sum + member.totalDeposits, 0));
            crew.totalCrewWithdrawals = Math.max(0, crew.totalCrewWithdrawals - removedMembers.reduce((sum, member) => sum + member.totalWithdrawals, 0));
            crew.totalCrewTransactions = Math.max(0, crew.totalCrewTransactions - removedMembers.reduce((sum, member) => sum + member.transactionCount, 0));
          }
          crew.lastUpdated = new Date();
          await crew.save({ session });
        }

        const deletedOwnedCrews = await this.crewModel.deleteMany({ userID: user.userID }, { session });
        const deletedTransactions = await this.transactionModel.deleteMany({ userId: user._id }, { session });
        const deletedEarners = await this.earnerModel.deleteMany({ userId: user._id }, { session });
        const deletedPurchases = await this.copyTradePurchaseModel.deleteMany({ userId: user._id }, { session });
        const deletedOrders = await this.userOrderModel.deleteMany({ email: user.email }, { session });
        await this.userModel.deleteOne({ _id: user._id }, { session });

        deletedCounts = {
          transactions: deletedTransactions.deletedCount ?? 0,
          crews: deletedOwnedCrews.deletedCount ?? 0,
          copyTradePurchases: deletedPurchases.deletedCount ?? 0,
          earners: deletedEarners.deletedCount ?? 0,
          orders: deletedOrders.deletedCount ?? 0,
        };
      });
      return { success: true, message: 'User and related data deleted successfully', deleted: deletedCounts };
    } finally {
      await session.endSession();
    }
  }
}
