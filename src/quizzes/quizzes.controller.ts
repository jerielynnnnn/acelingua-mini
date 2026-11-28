import {
  Body,
  Delete,
  Patch,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import type { Request } from 'express';

import { AdminGuard } from '../auth/admin.guard';

import { QuizzesService } from './quizzes.service';
import { CreateQuizQuestionDto } from './dto/create-quiz-question.dto';
import { SubmitQuizDto } from './dto/submit-quiz.dto';

type AuthRequest = Request & {
  user: {
    userId: number;
    role: string;
  };
};

@Controller('quizzes')
@UseGuards(AuthGuard('jwt'))
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Post('questions')
  @UseGuards(AdminGuard)
  createQuestion(@Body() dto: CreateQuizQuestionDto) {
    return this.quizzesService.createQuestion(dto);
  }

  @Get('admin/lesson/:lessonId')
  @UseGuards(AdminGuard)
  adminQuestions(@Param('lessonId', ParseIntPipe) lessonId: number) {
    return this.quizzesService.adminQuestions(lessonId);
  }

  @Patch('questions/:id')
  @UseGuards(AdminGuard)
  updateQuestion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateQuizQuestionDto,
  ) {
    return this.quizzesService.updateQuestion(id, dto);
  }

  @Delete('questions/:id')
  @UseGuards(AdminGuard)
  removeQuestion(@Param('id', ParseIntPipe) id: number) {
    return this.quizzesService.removeQuestion(id);
  }

  @Get('my-attempts')
  myAttempts(@Req() request: AuthRequest) {
    return this.quizzesService.myAttempts(request.user.userId);
  }

  @Get('lesson/:lessonId')
  getQuestions(
    @Req() request: AuthRequest,
    @Param('lessonId', ParseIntPipe)
    lessonId: number,
  ) {
    return this.quizzesService.getQuestions(
      request.user.userId,
      lessonId,
      request.user.role === 'admin',
    );
  }

  @Post('lesson/:lessonId/submit')
  submitQuiz(
    @Req() request: AuthRequest,
    @Param('lessonId', ParseIntPipe)
    lessonId: number,
    @Body() dto: SubmitQuizDto,
  ) {
    return this.quizzesService.submitQuiz(request.user.userId, lessonId, dto);
  }
}
