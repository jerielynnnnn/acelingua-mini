import {
  Body,
  NotFoundException,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

import { AdminGuard } from '../auth/admin.guard';
import { CoursesService } from './courses.service';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';

@Controller('courses')
@UseGuards(AuthGuard('jwt'))
export class CoursesController {
  @Get('admin/stats') @UseGuards(AdminGuard)
  stats() { return this.coursesService.stats(); }
  constructor(private readonly coursesService: CoursesService) {}

  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateCourseDto) {
    return this.coursesService.create(dto);
  }

  @Get()
  async findAll(@Req() req: { user: { role: string } }) {
    const courses = await this.coursesService.findAll(
      req.user.role === 'admin',
    );
    return courses.filter(
      (course) => req.user.role === 'admin' || course.isPublished,
    );
  }

  @Get(':id')
  async findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: { user: { role: string } },
  ) {
    const course = await this.coursesService.findOne(id);
    if (!course.isPublished && req.user.role !== 'admin')
      throw new NotFoundException('Course not found');
    return course;
  }

  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCourseDto) {
    return this.coursesService.update(id, dto);
  }

  @Delete(':id')
  @UseGuards(AdminGuard)
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.coursesService.remove(id);
  }
}
