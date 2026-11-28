import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsInt,
  Min,
} from 'class-validator';
import { UpdateLessonWordDto } from './update-lesson-word.dto';
export class CreateWordDto extends UpdateLessonWordDto {
  @IsInt() @Min(1) wordOrder!: number;
}
export class ReorderWordsDto {
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsInt({ each: true })
  wordIds!: number[];
}
