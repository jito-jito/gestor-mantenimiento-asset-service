import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { ListQuery, trim } from '../common/dto.js';

export class CreateSparePartDto {
  @Transform(trim)
  @IsString()
  @Length(1, 30)
  @Matches(/^[A-Z0-9][A-Z0-9-]*$/, {
    message: 'partCode solo admite mayúsculas, números y guiones',
  })
  partCode!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  unit?: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock!: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  minStock!: number;
}

export class UpdateSparePartDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 20)
  unit!: string;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  stock!: number;

  @IsInt()
  @Min(0)
  @Max(1_000_000)
  minStock!: number;

  @IsInt()
  @Min(1)
  version!: number;
}

export class ListSparePartsQuery extends ListQuery {
  /** Only parts at or below their minimum stock. */
  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  belowMinimum?: boolean;
}
