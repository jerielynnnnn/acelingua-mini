import { PartialType } from '@nestjs/mapped-types';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
export class CreateUnitDto {
  @IsInt() @Min(1) courseId!: number;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  title!: string;
  @IsInt() @Min(1) unitOrder!: number;
  @IsOptional() @IsString() @MaxLength(5000) description?: string;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isPublished?: boolean;
}
export class UpdateUnitDto extends PartialType(CreateUnitDto, {
  skipNullProperties: false,
}) {}
