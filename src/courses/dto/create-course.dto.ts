import {
  IsBoolean,
  ValidateIf,
  IsString,
  MaxLength,
  MinLength,
  Matches,
} from 'class-validator';
import { Transform } from 'class-transformer';
const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCourseDto {
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  language!: string;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @Matches(/^[a-z]{2,3}(?:-[a-z0-9]{2,6})?$/, {
    message:
      'Language code must be a valid short code, for example pt or pt-br',
  })
  @IsString()
  @MinLength(2)
  @MaxLength(10)
  languageCode!: string;

  @Transform(trim)
  @IsString()
  @MinLength(5)
  description!: string;

  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsBoolean()
  isPublished?: boolean;
}
