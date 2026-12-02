import { IsIn, IsOptional, IsString } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { TransactionType } from '../enum/transaction-type.enum.js';
import { TransactionStatus } from '../enum/transaction-status.enum.js';

export class TransactionQueryDto extends PaginationDto {
  @IsOptional()
  @IsIn([...Object.values(TransactionType), 'all'])
  type?: TransactionType | 'all';

  @IsOptional()
  @IsIn([TransactionStatus.PENDING, TransactionStatus.COMPLETED, TransactionStatus.FAILED, 'all'])
  status?: TransactionStatus.PENDING | TransactionStatus.COMPLETED | TransactionStatus.FAILED | 'all';

  @IsOptional()
  @IsString()
  user?: string;
}
