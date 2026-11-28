import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Unit } from './unit.entity';
import { Course } from '../courses/course.entity';
import { randomUUID } from 'node:crypto';
import { CreateUnitDto, UpdateUnitDto } from './unit.dto';

@Injectable()
export class UnitsService {
  async create(dto: CreateUnitDto) {
    if (!(await this.courses.findOne({ where: { id: dto.courseId } })))
      throw new NotFoundException('Course not found');
    if (
      await this.units.findOne({
        where: { courseId: dto.courseId, unitOrder: dto.unitOrder },
      })
    )
      throw new ConflictException(
        'This unit order is already used in this course',
      );
    return this.units.save(
      this.units.create({
        ...dto,
        sourceKey: `admin-${randomUUID()}`,
        description: dto.description?.trim() || null,
        isPublished: dto.isPublished ?? false,
      }),
    );
  }
  async update(id: number, dto: UpdateUnitDto) {
    const unit = await this.findOne(id, true);
    if (dto.courseId !== undefined && dto.courseId !== unit.courseId)
      throw new ConflictException('Units cannot be moved to another course.');
    const order = dto.unitOrder ?? unit.unitOrder;
    const duplicate = await this.units.findOne({
      where: { courseId: unit.courseId, unitOrder: order },
    });
    if (duplicate && duplicate.id !== id)
      throw new ConflictException(
        'This unit order is already used in this course',
      );
    Object.assign(unit, dto);
    return this.units.save(unit);
  }
  constructor(
    @InjectRepository(Unit)
    private readonly units: Repository<Unit>,

    @InjectRepository(Course)
    private readonly courses: Repository<Course>,
  ) {}

  async findAll(courseId: number | undefined, isAdmin: boolean) {
    if (courseId !== undefined) {
      const course = await this.courses.findOne({
        where: { id: courseId },
      });

      if (!course || (!isAdmin && !course.isPublished)) {
        throw new NotFoundException('Course not found');
      }
    }

    const query = this.units
      .createQueryBuilder('unit')
      .innerJoinAndSelect('unit.course', 'course')
      .orderBy('unit.courseId', 'ASC')
      .addOrderBy('unit.unitOrder', 'ASC')
      .addOrderBy('unit.id', 'ASC');

    if (courseId !== undefined) {
      query.andWhere('unit.courseId = :courseId', { courseId });
    }

    if (!isAdmin) {
      query
        .andWhere('unit.isPublished = :published', {
          published: true,
        })
        .andWhere('course.isPublished = :published', {
          published: true,
        });
    }

    return query.getMany();
  }

  async findOne(id: number, isAdmin: boolean) {
    const query = this.units
      .createQueryBuilder('unit')
      .innerJoinAndSelect('unit.course', 'course')
      .leftJoinAndSelect('unit.lessons', 'lesson')
      .where('unit.id = :id', { id })
      .orderBy('lesson.lessonOrder', 'ASC')
      .addOrderBy('lesson.id', 'ASC');

    if (!isAdmin) {
      query
        .andWhere('unit.isPublished = :published', {
          published: true,
        })
        .andWhere('course.isPublished = :published', {
          published: true,
        });

      // Restrict the included lesson records.
      // An extra filter below removes unpublished
      // lessons from the returned unit.
    }

    const unit = await query.getOne();

    if (!unit) {
      throw new NotFoundException('Unit not found');
    }

    if (!isAdmin) {
      unit.lessons = unit.lessons.filter((lesson) => lesson.isPublished);
      unit.lessons = unit.lessons.map((lesson) =>
        Object.assign(lesson, {
          content: '',
          vocabulary: null,
          pronunciation: null,
        }),
      );
    }

    return unit;
  }
}
