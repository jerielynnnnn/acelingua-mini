import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Enrollment } from '../enrollments/enrollment.entity';
import { Unit } from '../units/unit.entity';
import { Course } from '../courses/course.entity';
import { Lesson } from './lesson.entity';
import { LessonWord } from './lesson-word.entity';

import { LessonsController } from './lessons.controller';
import { LessonsService } from './lessons.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Lesson, Course, LessonWord, Enrollment, Unit]),
  ],
  controllers: [LessonsController],
  providers: [LessonsService],
  exports: [LessonsService],
})
export class LessonsModule {}
