
import {
  Body,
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
import type { Request } from 'express';

import { EnrollmentsService } from './enrollments.service';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto';

type AuthRequest = Request & {
  user: {
    userId: number;
    role: string;
  };
};

@Controller('enrollments')
@UseGuards(AuthGuard('jwt'))
export class EnrollmentsController {
  constructor(
    private readonly enrollmentsService:
      EnrollmentsService,
  ) {}

  @Post()
  create(
    @Req() request: AuthRequest,
    @Body() dto: CreateEnrollmentDto,
  ) {
    return this.enrollmentsService.create(
      request.user.userId,
      dto,
    );
  }

  @Get()
  findAll(@Req() request: AuthRequest) {
    return this.enrollmentsService.findAll(
      request.user.userId,
    );
  }

  @Get(':id')
  findOne(
    @Req() request: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.enrollmentsService.findOne(
      request.user.userId,
      id,
    );
  }

  @Patch(':id')
  update(
    @Req() request: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateEnrollmentDto,
  ) {
    return this.enrollmentsService.update(
      request.user.userId,
      id,
      dto,
    );
  }

  @Delete(':id')
  remove(
    @Req() request: AuthRequest,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.enrollmentsService.remove(
      request.user.userId,
      id,
    );
  }
}
