
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { QuizQuestion } from './quiz-question.entity';
import { QuizAttempt } from './quiz-attempt.entity';

import { Lesson } from '../lessons/lesson.entity';
import { Enrollment } from
  '../enrollments/enrollment.entity';

import { QuizzesController } from
  './quizzes.controller';
import { QuizzesService } from
  './quizzes.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      QuizQuestion,
      QuizAttempt,
      Lesson,
      Enrollment,
    ]),
  ],
  controllers: [QuizzesController],
  providers: [QuizzesService],
  exports: [QuizzesService],
})
export class QuizzesModule {}
