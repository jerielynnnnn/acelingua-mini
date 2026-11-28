import {
  Body,
  Post,
  Patch,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { AuthGuard } from '@nestjs/passport';

import { UnitsService } from './units.service';
import { AdminGuard } from '../auth/admin.guard';
import { CreateUnitDto, UpdateUnitDto } from './unit.dto';

type AuthenticatedRequest = {
  user: {
    userId: number;
    role: string;
  };
};

@Controller('units')
@UseGuards(AuthGuard('jwt'))
export class UnitsController {
  @Post()
  @UseGuards(AdminGuard)
  create(@Body() dto: CreateUnitDto) {
    return this.unitsService.create(dto);
  }
  @Patch(':id')
  @UseGuards(AdminGuard)
  update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateUnitDto) {
    return this.unitsService.update(id, dto);
  }
  constructor(private readonly unitsService: UnitsService) {}

  @Get()
  findAll(
    @Req() req: AuthenticatedRequest,
    @Query('courseId', new ParseIntPipe({ optional: true }))
    courseId?: number,
  ) {
    return this.unitsService.findAll(courseId, req.user.role === 'admin');
  }

  @Get(':id')
  findOne(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.unitsService.findOne(id, req.user.role === 'admin');
  }
}
