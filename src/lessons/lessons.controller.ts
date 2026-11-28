import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AuthGuard } from '@nestjs/passport';

import { AdminGuard } from '../auth/admin.guard';
import { LessonsService } from './lessons.service';
import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { UpdateLessonWordDto } from './dto/update-lesson-word.dto';
import { CreateWordDto, ReorderWordsDto } from './dto/create-word.dto';

type AuthenticatedRequest = {
  user: {
    userId: number;
    role: string;
  };
};

@Controller('lessons')
@UseGuards(AuthGuard('jwt'))
export class LessonsController {
  @Post(':id/words')
  @UseGuards(AdminGuard)
  createWord(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateWordDto,
  ) {
    return this.lessonsService.createWord(id, dto);
  }
  @Patch(':id/words/order')
  @UseGuards(AdminGuard)
  reorderWords(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: ReorderWordsDto,
  ) {
    return this.lessonsService.reorderWords(id, dto.wordIds);
  }
  @Delete(':id/words/:wordId')
  @UseGuards(AdminGuard)
  removeWord(
    @Param('id', ParseIntPipe) id: number,
    @Param('wordId', ParseIntPipe) wordId: number,
  ) {
    return this.lessonsService.removeWord(id, wordId);
  }
  constructor(private readonly lessonsService: LessonsService) {}

  // ADMIN: Create a lesson
  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateLessonDto) {
    return this.lessonsService.create(dto);
  }

  // STUDENT / ADMIN: Get all lessons
  // Example: GET /lessons?courseId=1
  @Get()
  async findAll(
    @Req() req: AuthenticatedRequest,
    @Query('courseId', new ParseIntPipe({ optional: true }))
    courseId?: number,
  ) {
    const lessons = await this.lessonsService.findAll(
      courseId,
      req.user.role === 'admin' ? undefined : req.user.userId,
    );

    if (req.user.role === 'admin') {
      return lessons;
    }

    return lessons.filter(
      (lesson) =>
        lesson.isPublished &&
        lesson.course?.isPublished &&
        (!lesson.unitId || lesson.unit?.isPublished),
    );
  }

  // STUDENT / ADMIN: Get dictionary vocabulary
  // Example: GET /lessons/17/words
  // Must be placed before @Get(':id')
  @Get(':id/words')
  getWords(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.lessonsService.getWords(
      id,
      req.user.role === 'admin',
      req.user.userId,
    );
  }

  @Patch(':id/words/:wordId')
  @UseGuards(AdminGuard)
  updateWord(
    @Param('id', ParseIntPipe) id: number,
    @Param('wordId', ParseIntPipe) wordId: number,
    @Body() dto: UpdateLessonWordDto,
  ) {
    return this.lessonsService.updateWord(id, wordId, dto);
  }

  // STUDENT / ADMIN: Get a specific lesson
  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    const lesson = await this.lessonsService.findOne(id);

    if (
      req.user.role !== 'admin' &&
      (!lesson.isPublished ||
        !lesson.course?.isPublished ||
        (lesson.unitId && !lesson.unit?.isPublished))
    ) {
      throw new NotFoundException('Lesson not found');
    }

    if (req.user.role !== 'admin')
      await this.lessonsService.assertStudentAccess(req.user.userId, lesson);
    return lesson;
  }

  // ADMIN: Update a lesson
  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateLessonDto) {
    return this.lessonsService.update(id, dto);
  }

  // ADMIN: Delete a lesson
  @Delete(':id')
  @UseGuards(AdminGuard)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.lessonsService.remove(id);
  }
}
