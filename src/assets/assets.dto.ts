import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { assetStatus, type AssetStatus } from '../db/schema.js';

const STATUSES = assetStatus.enumValues;
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateAssetDto {
  @Transform(trim)
  @IsString()
  @Length(1, 30)
  @Matches(/^[A-Z0-9][A-Z0-9-]*$/, {
    message: 'assetCode solo admite mayúsculas, números y guiones',
  })
  assetCode!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  model!: string;

  @IsOptional()
  @IsIn(STATUSES)
  status?: AssetStatus;
}

export class UpdateAssetDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  model!: string;

  @IsIn(STATUSES)
  status!: AssetStatus;

  /** Version the client edited (optimistic locking). */
  @IsInt()
  @Min(1)
  version!: number;
}

export class DeactivateAssetDto {
  @Transform(trim)
  @IsString()
  @Length(5, 500)
  reason!: string;
}

export class ListAssetsQuery {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeInactive?: boolean;

  /** CP-22: filter by operational status. */
  @IsOptional()
  @IsIn(STATUSES)
  status?: AssetStatus;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit: number = 50;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset: number = 0;
}
