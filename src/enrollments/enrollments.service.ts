import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Enrollment, EnrollmentStatus } from './enrollment.entity';
import { Course } from '../courses/course.entity';
import { CreateEnrollmentDto } from './dto/create-enrollment.dto';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto';

@Injectable()
export class EnrollmentsService {
  constructor(
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
  ) {}

  async create(userId: number, dto: CreateEnrollmentDto) {
    const course = await this.courseRepository.findOne({
      where: { id: dto.courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    if (!course.isPublished) {
      throw new BadRequestException(
        'This course is not available for enrollment',
      );
    }

    const existing = await this.enrollmentRepository.findOne({
      where: {
        userId,
        courseId: dto.courseId,
      },
    });

    if (existing) {
      throw new ConflictException('You are already enrolled in this course');
    }

    const enrollment = this.enrollmentRepository.create({
      userId,
      courseId: course.id,
      progress: 0,
      status: EnrollmentStatus.ACTIVE,
    });

    try {
      return await this.enrollmentRepository.save(enrollment);
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ER_DUP_ENTRY'
      ) {
        throw new ConflictException('You are already enrolled in this course');
      }

      throw error;
    }
  }

  async findAll(userId: number) {
    return this.enrollmentRepository.find({
      where: { userId },
      relations: { course: true },
      order: { enrolledAt: 'DESC' },
    });
  }

  async findOne(userId: number, id: number) {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id, userId },
      relations: { course: true },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found');
    }

    return enrollment;
  }

  async update(userId: number, id: number, dto: UpdateEnrollmentDto) {
    await this.findOne(userId, id);
    void dto;
    throw new BadRequestException(
      'Progress is calculated from saved quiz attempts',
    );
  }

  async remove(userId: number, id: number) {
    const enrollment = await this.findOne(userId, id);

    await this.enrollmentRepository.remove(enrollment);

    return {
      message: 'Enrollment removed successfully',
      id,
    };
  }
}
