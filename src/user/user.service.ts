import { ConflictException, Injectable, InternalServerErrorException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import type { Connection, Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as crypto from 'crypto';
import nodemailer from 'nodemailer';
import { User, UserDocument } from '../common/schemas/user/user.schema.js';
import { UpdateUserDTO } from './dto/update.user.dto.js';
import { ResetWalletPasswordDto, VerifyWalletPasswordResetCodeDto, WalletPasswordDto } from './dto/wallet-password.dto.js';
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
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  private hash(value: string) { return crypto.createHash('sha256').update(value).digest('hex'); }

  async findUserById(id: string) {
    const user = await this.userModel.findById(id).select('+walletPassword +isAdmin -password -refreshToken -accessToken -randomToken');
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

  async sendWalletPasswordResetCode(id: string) {
    const user = await this.userModel.findById(id).select('+walletPasswordResetCodeHash +walletPasswordResetTokenHash +walletPasswordResetExpiresAt');
    if (!user) throw new NotFoundException('User not found');

    const code = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
    user.walletPasswordResetCodeHash = this.hash(code);
    user.walletPasswordResetTokenHash = undefined;
    user.walletPasswordResetExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();

    const emailHost = this.configService.get<string>('EMAIL_HOST');
    if (!emailHost) {
      if (this.configService.get<string>('NODE_ENV') !== 'production') {
        return { success: true, message: 'Wallet password reset code generated', ...(this.configService.get<string>('NODE_ENV') === 'test' ? { code } : {}) };
      }
      user.walletPasswordResetCodeHash = undefined;
      user.walletPasswordResetExpiresAt = undefined;
      await user.save();
      throw new InternalServerErrorException('Email delivery is not configured');
    }

    try {
      const port = this.configService.get<number>('EMAIL_PORT', 587);
      await nodemailer.createTransport({
        host: emailHost,
        port,
        secure: port === 465,
        auth: { user: this.configService.getOrThrow<string>('EMAIL_USER'), pass: this.configService.getOrThrow<string>('EMAIL_PASS') },
      }).sendMail({
        from: this.configService.getOrThrow<string>('EMAIL_USER'),
        to: user.email,
        subject: 'Your wallet password reset code',
        text: `Your wallet password reset code is ${code}. It expires in 10 minutes.`,
      });
    } catch {
      user.walletPasswordResetCodeHash = undefined;
      user.walletPasswordResetExpiresAt = undefined;
      await user.save();
      throw new InternalServerErrorException('Unable to send wallet password reset email');
    }
    return { success: true, message: 'Wallet password reset code sent' };
  }

  async verifyWalletPasswordResetCode(id: string, dto: VerifyWalletPasswordResetCodeDto) {
    const user = await this.userModel.findById(id).select('+walletPasswordResetCodeHash +walletPasswordResetTokenHash +walletPasswordResetExpiresAt');
    if (!user) throw new NotFoundException('User not found');
    if (!user.walletPasswordResetCodeHash || !user.walletPasswordResetExpiresAt || user.walletPasswordResetExpiresAt <= new Date() || user.walletPasswordResetCodeHash !== this.hash(dto.code)) {
      throw new UnauthorizedException('Invalid or expired wallet password reset code');
    }

    const jti = crypto.randomUUID();
    const token = await this.jwtService.signAsync(
      { sub: String(user._id), purpose: 'wallet-password-reset', jti },
      { secret: this.configService.getOrThrow<string>('JWT_RESET_SECRET'), expiresIn: '10m' },
    );
    user.walletPasswordResetCodeHash = undefined;
    user.walletPasswordResetTokenHash = this.hash(jti);
    user.walletPasswordResetExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    await user.save();
    return { success: true, message: 'Wallet password reset code verified', token };
  }

  async resetWalletPassword(id: string, dto: ResetWalletPasswordDto) {
    let payload: { sub: string; purpose: string; jti: string };
    try {
      payload = await this.jwtService.verifyAsync(dto.token, { secret: this.configService.getOrThrow<string>('JWT_RESET_SECRET') });
    } catch {
      throw new UnauthorizedException('Invalid or expired wallet password reset token');
    }
    if (payload.sub !== id || payload.purpose !== 'wallet-password-reset' || !payload.jti) {
      throw new UnauthorizedException('Invalid wallet password reset token');
    }

    const user = await this.userModel.findById(id).select('+walletPassword +walletPasswordResetTokenHash +walletPasswordResetExpiresAt');
    if (!user || !user.walletPasswordResetExpiresAt || user.walletPasswordResetExpiresAt <= new Date() || user.walletPasswordResetTokenHash !== this.hash(payload.jti)) {
      throw new UnauthorizedException('Invalid or expired wallet password reset token');
    }
    user.walletPassword = await HashData(dto.newPassword);
    user.walletPasswordResetCodeHash = undefined;
    user.walletPasswordResetTokenHash = undefined;
    user.walletPasswordResetExpiresAt = undefined;
    await user.save();
    return { success: true, message: 'Wallet password reset successfully' };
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
