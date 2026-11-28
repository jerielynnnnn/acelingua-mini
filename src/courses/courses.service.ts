import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Course } from './course.entity';
import { CreateCourseDto } from './dto/create-course.dto';
import { UpdateCourseDto } from './dto/update-course.dto';

@Injectable()
export class CoursesService {
  async stats() {
    const [counts] = await this.courseRepository.manager.query('SELECT (SELECT COUNT(*) FROM courses) courses,(SELECT COUNT(*) FROM units) units,(SELECT COUNT(*) FROM lessons) lessons,(SELECT COUNT(*) FROM lesson_words) words,(SELECT COUNT(*) FROM quiz_questions) questions,(SELECT COUNT(*) FROM quiz_questions WHERE isActive=TRUE) activeQuestions');
    return Object.fromEntries(Object.entries(counts).map(([key,value])=>[key,Number(value)]));
  }
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,
  ) {}

  // Check if a language code is already in use
  private async ensureUniqueLanguageCode(
    languageCode: string,
    excludedId?: number,
  ): Promise<void> {
    const existing = await this.courseRepository.findOne({
      where: { languageCode },
    });

    if (existing && existing.id !== excludedId) {
      throw new ConflictException(
        'A course with this language code already exists',
      );
    }
  }

  // CREATE COURSE - Admin
  async create(dto: CreateCourseDto) {
    const languageCode = dto.languageCode.trim().toLowerCase();

    await this.ensureUniqueLanguageCode(languageCode);

    const course = this.courseRepository.create({
      title: dto.title.trim(),
      language: dto.language.trim(),
      languageCode,
      description: dto.description.trim(),
      isPublished: dto.isPublished ?? false,
    });

    try {
      return await this.courseRepository.save(course);
    } catch (error: unknown) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  // GET ALL COURSES
  async findAll(includeDeletionStatus = false): Promise<Course[]> {
    const courses = await this.courseRepository.find({
      order: {
        id: 'ASC',
      },
    });
    if (includeDeletionStatus) {
      const counts = (await this.courseRepository.manager.query(
        'SELECT c.id, (SELECT COUNT(*) FROM lessons l WHERE l.courseId=c.id) + (SELECT COUNT(*) FROM units u WHERE u.courseId=c.id) + (SELECT COUNT(*) FROM enrollments e WHERE e.courseId=c.id) AS related FROM courses c',
      )) as { id: number; related: string | number }[];
      return courses.map((course) =>
        Object.assign(course, {
          canDelete:
            Number(counts.find((row) => row.id === course.id)?.related ?? 1) ===
            0,
        }),
      );
    }
    return courses;
  }

  // GET COURSE BY ID
  async findOne(id: number): Promise<Course> {
    const course = await this.courseRepository.findOne({
      where: { id },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  // UPDATE COURSE - Admin
  async update(id: number, dto: UpdateCourseDto): Promise<Course> {
    const course = await this.findOne(id);

    if (dto.languageCode !== undefined) {
      const languageCode = dto.languageCode.trim().toLowerCase();

      await this.ensureUniqueLanguageCode(languageCode, id);

      course.languageCode = languageCode;
    }

    if (dto.title !== undefined) {
      course.title = dto.title.trim();
    }

    if (dto.language !== undefined) {
      course.language = dto.language.trim();
    }

    if (dto.description !== undefined) {
      course.description = dto.description.trim();
    }

    if (dto.isPublished !== undefined) {
      course.isPublished = dto.isPublished;
    }

    try {
      return await this.courseRepository.save(course);
    } catch (error: unknown) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  // DELETE COURSE - Admin
  // Protect lessons and enrolled students
  async remove(id: number) {
    const course = await this.findOne(id);

    // These tables already exist in ACELINGUA Mini.
    // Check for related data before deleting.
    const lessonCount = await this.courseRepository.manager.query(
      'SELECT COUNT(*) AS total FROM lessons WHERE courseId = ?',
      [id],
    );

    const enrollmentCount = await this.courseRepository.manager.query(
      'SELECT COUNT(*) AS total FROM enrollments WHERE courseId = ?',
      [id],
    );

    const hasLessons = Number(lessonCount[0]?.total ?? 0) > 0;

    const hasEnrollments = Number(enrollmentCount[0]?.total ?? 0) > 0;

    if (hasLessons || hasEnrollments) {
      throw new ConflictException(
        'Cannot delete this course because it has lessons or student enrollments. Unpublish the course instead.',
      );
    }

    try {
      await this.courseRepository.remove(course);

      return {
        message: 'Course deleted successfully',
        id,
      };
    } catch (error: unknown) {
      this.handleDatabaseError(error);
      throw error;
    }
  }

  // HANDLE DATABASE CONSTRAINT ERRORS
  private handleDatabaseError(error: unknown): void {
    const databaseError = error as {
      code?: string;
      driverError?: {
        code?: string;
      };
    } | null;

    const errorCode = databaseError?.driverError?.code ?? databaseError?.code;

    if (errorCode === 'ER_DUP_ENTRY') {
      throw new ConflictException(
        'A course with this language code already exists',
      );
    }

    if (
      errorCode === 'ER_ROW_IS_REFERENCED_2' ||
      errorCode === 'ER_ROW_IS_REFERENCED'
    ) {
      throw new ConflictException(
        'Cannot delete this course because related learning records exist.',
      );
    }
  }
}
