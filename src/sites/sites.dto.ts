import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Min,
} from 'class-validator';
import { trim } from '../common/dto.js';

export class CreateSiteDto {
  @Transform(trim)
  @IsString()
  @Length(1, 30)
  @Matches(/^[A-Z0-9][A-Z0-9-]*$/, {
    message: 'siteCode solo admite mayúsculas, números y guiones',
  })
  siteCode!: string;

  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 200)
  address?: string;
}

export class UpdateSiteDto {
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(0, 200)
  address?: string;

  @IsInt()
  @Min(1)
  version!: number;
}

/** Replaces the set of sites linked to an asset. */
export class SetAssetSitesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @IsUUID('all', { each: true })
  siteIds!: string[];
}
