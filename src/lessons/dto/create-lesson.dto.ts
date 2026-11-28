import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateLessonDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  unitId?: number | null;

  @IsInt()
  @Min(1)
  courseId!: number;

  @IsString()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @IsString()
  @MinLength(5)
  content!: string;

  @IsOptional()
  @IsString()
  vocabulary?: string;

  @IsOptional()
  @IsString()
  pronunciation?: string;

  @IsInt()
  @Min(1)
  lessonOrder!: number;

  @IsOptional()
  @IsBoolean()
  isPublished?: boolean;
}
