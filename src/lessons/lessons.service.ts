import {
  ConflictException,
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Lesson } from './lesson.entity';
import { LessonWord } from './lesson-word.entity';
import { Enrollment } from '../enrollments/enrollment.entity';
import { Unit } from '../units/unit.entity';
import { Course } from '../courses/course.entity';

import { CreateLessonDto } from './dto/create-lesson.dto';
import { UpdateLessonDto } from './dto/update-lesson.dto';
import { UpdateLessonWordDto } from './dto/update-lesson-word.dto';
import { ProgressionService } from '../progression/progression.service';
import { CreateWordDto } from './dto/create-word.dto';

@Injectable()
export class LessonsService {
  async assertStudentAccess(userId: number, lesson: Lesson) {
    await this.progression.assertAccess(userId, lesson.courseId, lesson.id);
  }
  async createWord(lessonId: number, dto: CreateWordDto) {
    await this.findOne(lessonId);
    return this.lessonWordRepository.manager.transaction(async (manager) => {
      await manager.query('SELECT id FROM lessons WHERE id=? FOR UPDATE', [
        lessonId,
      ]);
      const words = manager.getRepository(LessonWord);
      if ((await words.count({ where: { lessonId } })) >= 10)
        throw new ConflictException(
          'A dictionary lesson contains at most ten words.',
        );
      if (
        await words.findOne({ where: { lessonId, wordOrder: dto.wordOrder } })
      )
        throw new ConflictException('That word order is already used');
      if (
        ![dto.nativeText, dto.romanization, dto.englishMeaning].every((value) =>
          value.trim(),
        )
      )
        throw new BadRequestException('Vocabulary fields cannot be blank');
      return words.save(
        words.create({
          ...dto,
          lessonId,
          nativeText: dto.nativeText.trim(),
          romanization: dto.romanization.trim(),
          englishMeaning: dto.englishMeaning.trim(),
          usageNote: dto.usageNote?.trim() || null,
          audioPath: dto.audioPath?.trim() || null,
        }),
      );
    });
  }

  async reorderWords(lessonId: number, ids: number[]) {
    await this.findOne(lessonId);
    return this.lessonWordRepository.manager.transaction(async (manager) => {
      await manager.query('SELECT id FROM lessons WHERE id=? FOR UPDATE', [
        lessonId,
      ]);
      const words = await manager.find(LessonWord, { where: { lessonId } });
      if (
        ids.length !== words.length ||
        ids.some((id) => !words.some((word) => word.id === id))
      )
        throw new BadRequestException(
          'Supply every word in this lesson exactly once',
        );
      for (const word of words)
        await manager.update(LessonWord, word.id, { wordOrder: -word.id });
      for (let index = 0; index < ids.length; index++)
        await manager.update(LessonWord, ids[index], { wordOrder: index + 1 });
      return { message: 'Word order saved' };
    });
  }
  async removeWord(lessonId: number, id: number) {
    const lesson = await this.findOne(lessonId);
    const [count] = await this.lessonWordRepository.manager.query(
      'SELECT COUNT(*) total FROM quiz_attempts WHERE lessonId=?',
      [lessonId],
    );
    if (lesson.isPublished || Number(count.total) > 0)
      throw new ConflictException(
        'Words can only be removed from unpublished lessons without quiz history.',
      );
    const word = await this.lessonWordRepository.findOne({
      where: { id, lessonId },
    });
    if (!word) throw new NotFoundException('Vocabulary entry not found');
    await this.lessonWordRepository.remove(word);
    return { id, message: 'Word removed' };
  }
  constructor(
    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(LessonWord)
    private readonly lessonWordRepository: Repository<LessonWord>,
    @InjectRepository(Enrollment)
    private readonly enrollments: Repository<Enrollment>,
    @InjectRepository(Unit)
    private readonly units: Repository<Unit>,
    private readonly progression: ProgressionService,
  ) {}

  // Check that a course exists before creating a lesson.
  private async ensureCourse(courseId: number): Promise<Course> {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  // ADMIN: Create a new lesson
  async create(dto: CreateLessonDto) {
    const course = await this.ensureCourse(dto.courseId);
    if (dto.unitId) await this.ensureUnit(dto.unitId, course.id);

    const lesson = this.lessonRepository.create({
      course,
      courseId: course.id,
      unitId: dto.unitId ?? null,
      title: dto.title.trim(),
      content: dto.content.trim(),
      vocabulary: dto.vocabulary?.trim() ?? null,
      pronunciation: dto.pronunciation?.trim() ?? null,
      lessonOrder: dto.lessonOrder,
      isPublished: dto.isPublished ?? true,
    });

    return this.lessonRepository.save(lesson);
  }

  // STUDENT / ADMIN: Retrieve lessons
  async findAll(courseId?: number, userId?: number) {
    if (courseId !== undefined) {
      await this.ensureCourse(courseId);
    }

    const lessons = await this.lessonRepository.find({
      where: courseId !== undefined ? { courseId } : {},
      relations: { course: true, unit: true },
      order: {
        courseId: 'ASC',
        lessonOrder: 'ASC',
        id: 'ASC',
      },
    });
    if (userId === undefined) return lessons;
    const states = (
      await Promise.all(
        [...new Set(lessons.map((l) => l.courseId))].map((id) =>
          this.progression.course(userId, id),
        ),
      )
    ).flat();
    return lessons.map((lesson) => {
      const state = states.find((state) => state.id === lesson.id);
      return Object.assign(
        lesson,
        state,
        state?.isUnlocked
          ? {}
          : { content: '', vocabulary: null, pronunciation: null },
      );
    });
  }

  // STUDENT / ADMIN: Retrieve one lesson
  async findOne(id: number) {
    const lesson = await this.lessonRepository.findOne({
      where: { id },
      relations: { course: true, unit: true },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    return lesson;
  }

  // STUDENT / ADMIN: Get dictionary words by lesson ID
  // Example: GET /lessons/17/words
  async getWords(lessonId: number, isAdmin: boolean, userId: number) {
    const lesson = await this.findOne(lessonId);

    if (
      !isAdmin &&
      (!lesson.isPublished ||
        !lesson.course.isPublished ||
        (lesson.unitId && !lesson.unit?.isPublished))
    ) {
      throw new NotFoundException('Lesson not found');
    }

    if (
      !isAdmin &&
      !(await this.enrollments.findOne({
        where: { userId, courseId: lesson.courseId },
      }))
    )
      throw new ForbiddenException(
        'Enroll in the course to study its vocabulary',
      );
    if (!isAdmin)
      await this.progression.assertAccess(userId, lesson.courseId, lessonId);
    return this.lessonWordRepository.find({
      where: { lessonId },
      order: {
        wordOrder: 'ASC',
        id: 'ASC',
      },
    });
  }

  async updateWord(lessonId: number, id: number, dto: UpdateLessonWordDto) {
    await this.findOne(lessonId);
    const word = await this.lessonWordRepository.findOne({
      where: { id, lessonId },
    });
    if (!word)
      throw new NotFoundException('Vocabulary entry not found in this lesson');
    const nativeChanged = word.nativeText !== dto.nativeText.trim();
    const previousRecording = word.audioPath;
    word.nativeText = dto.nativeText.trim();
    word.romanization = dto.romanization.trim();
    word.englishMeaning = dto.englishMeaning.trim();
    if (!word.nativeText || !word.romanization || !word.englishMeaning)
      throw new ConflictException('Vocabulary fields cannot be blank');
    word.usageNote = dto.usageNote?.trim() || null;
    word.audioPath = dto.audioPath?.trim() || null;
    // An unchanged recording belongs to the previous expression, not its edit.
    if (nativeChanged && word.audioPath === previousRecording)
      word.audioPath = null;
    return this.lessonWordRepository.save(word);
  }

  // ADMIN: Update an existing lesson
  async update(id: number, dto: UpdateLessonDto) {
    const lesson = await this.findOne(id);
    const targetCourse = dto.courseId ?? lesson.courseId;
    const targetUnit = dto.unitId === undefined ? lesson.unitId : dto.unitId;
    if (targetUnit)
      lesson.unit = await this.ensureUnit(targetUnit, targetCourse);
    else lesson.unit = null;
    lesson.unitId = targetUnit;

    if (dto.courseId !== undefined) {
      const course = await this.ensureCourse(dto.courseId);

      lesson.course = course;
      lesson.courseId = course.id;
    }

    if (dto.title !== undefined) {
      lesson.title = dto.title.trim();
    }

    if (dto.content !== undefined) {
      lesson.content = dto.content.trim();
    }

    if (dto.vocabulary !== undefined) {
      lesson.vocabulary = dto.vocabulary.trim();
    }

    if (dto.pronunciation !== undefined) {
      lesson.pronunciation = dto.pronunciation.trim();
    }

    if (dto.lessonOrder !== undefined) {
      lesson.lessonOrder = dto.lessonOrder;
    }

    if (dto.isPublished !== undefined) {
      lesson.isPublished = dto.isPublished;
    }

    return this.lessonRepository.save(lesson);
  }

  private async ensureUnit(id: number, courseId: number) {
    const unit = await this.units.findOne({ where: { id } });
    if (!unit || unit.courseId !== courseId)
      throw new BadRequestException('Choose a unit belonging to this course');
    return unit;
  }

  // ADMIN: Delete a lesson
  // Prevent deletion if students have attempts or the
  // lesson contains vocabulary used by the curriculum.
  async remove(id: number) {
    const lesson = await this.findOne(id);

    const wordCount = await this.lessonWordRepository.count({
      where: { lessonId: id },
    });

    if (wordCount > 0) {
      throw new ConflictException(
        'This lesson contains dictionary words. Remove or reassign them before deleting the lesson.',
      );
    }

    try {
      await this.lessonRepository.remove(lesson);
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        /foreign key constraint|ER_ROW_IS_REFERENCED/i.test(error.message)
      ) {
        throw new ConflictException(
          'This lesson has related learning records and cannot be deleted.',
        );
      }

      throw error;
    }

    return {
      message: 'Lesson deleted successfully',
      id,
    };
  }
}
