import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
export class UpdateLessonWordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  nativeText!: string;
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  romanization!: string;
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  englishMeaning!: string;
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  usageNote?: string;
  @IsOptional()
  @IsString()
  @Matches(/^$|^\/audio\/[a-zA-Z0-9/_-]+\.(mp3|wav|ogg|m4a)$/i)
  audioPath?: string;
}
