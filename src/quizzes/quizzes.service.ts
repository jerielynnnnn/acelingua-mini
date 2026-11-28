import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { QuizQuestion } from './quiz-question.entity';
import { QuizAttempt } from './quiz-attempt.entity';
import { Lesson } from '../lessons/lesson.entity';
import { Enrollment, EnrollmentStatus } from '../enrollments/enrollment.entity';

import { CreateQuizQuestionDto } from './dto/create-quiz-question.dto';
import { SubmitQuizDto } from './dto/submit-quiz.dto';
import { ProgressionService } from '../progression/progression.service';
import { readingGuides } from './reading-guides';

@Injectable()
export class QuizzesService {
  private validateOptions(options: string[]) {
    if (
      new Set(
        options.map((option) =>
          option.normalize('NFC').trim().toLocaleLowerCase(),
        ),
      ).size !== 4
    )
      throw new BadRequestException(
        'Four distinct answer choices are required',
      );
  }
  constructor(
    @InjectRepository(QuizQuestion)
    private readonly questions: Repository<QuizQuestion>,

    @InjectRepository(QuizAttempt)
    private readonly attempts: Repository<QuizAttempt>,

    @InjectRepository(Lesson)
    private readonly lessons: Repository<Lesson>,

    @InjectRepository(Enrollment)
    private readonly enrollments: Repository<Enrollment>,
    private readonly progression: ProgressionService,
  ) {}

  private async getLesson(id: number) {
    const lesson = await this.lessons.findOne({
      where: { id },
      relations: { course: true, unit: true },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found');
    }

    return lesson;
  }

  private async getEnrollment(userId: number, lessonId: number) {
    const lesson = await this.getLesson(lessonId);

    if (
      !lesson.isPublished ||
      !lesson.course.isPublished ||
      (lesson.unitId && !lesson.unit?.isPublished)
    ) {
      throw new ForbiddenException('This lesson is not published');
    }

    const enrollment = await this.enrollments.findOne({
      where: {
        userId,
        courseId: lesson.courseId,
      },
    });

    if (!enrollment) {
      throw new ForbiddenException('Enroll in the course to take this quiz');
    }

    await this.progression.assertAccess(userId, lesson.courseId, lessonId);
    return { lesson, enrollment };
  }

  async adminQuestions(lessonId: number) {
    await this.getLesson(lessonId);
    return this.questions.find({ where: { lessonId }, order: { id: 'ASC' } });
  }

  async updateQuestion(id: number, dto: CreateQuizQuestionDto) {
    this.validateOptions(dto.options);
    const question = await this.questions.findOne({ where: { id } });
    if (!question) throw new NotFoundException('Question not found');
    await this.getLesson(dto.lessonId);
    if (
      (dto.isActive ?? question.isActive) &&
      (!question.isActive || question.lessonId !== dto.lessonId) &&
      (await this.questions.count({
        where: { lessonId: dto.lessonId, isActive: true },
      })) >= 5
    )
      throw new BadRequestException(
        'A lesson can have at most five active questions. Archive an existing question first.',
      );
    if (dto.options.some((option) => !option.trim()))
      throw new BadRequestException('All options are required');
    Object.assign(question, dto, {
      question: dto.question.trim(),
      options: dto.options.map((option) => option.trim()),
    });
    return this.questions.save(question);
  }

  async removeQuestion(id: number) {
    const question = await this.questions.findOne({ where: { id } });
    if (!question) throw new NotFoundException('Question not found');
    question.isActive = false;
    await this.questions.save(question);
    return { id, message: 'Question archived; history preserved' };
  }

  async createQuestion(dto: CreateQuizQuestionDto) {
    this.validateOptions(dto.options);
    await this.getLesson(dto.lessonId);
    if (
      (dto.isActive ?? true) &&
      (await this.questions.count({
        where: { lessonId: dto.lessonId, isActive: true },
      })) >= 5
    )
      throw new BadRequestException(
        'A lesson can have at most five active questions. Archive an existing question first.',
      );

    if (dto.options.some((option) => !option.trim())) {
      throw new BadRequestException('All four answer options are required');
    }

    const question = this.questions.create({
      lessonId: dto.lessonId,
      isActive: dto.isActive ?? true,
      question: dto.question.trim(),
      options: dto.options.map((option) => option.trim()),
      correctIndex: dto.correctIndex,
      explanation: dto.explanation?.trim() ?? null,
    });

    const saved = await this.questions.save(question);

    return {
      id: saved.id,
      lessonId: saved.lessonId,
      question: saved.question,
      options: saved.options,
      message: 'Question created successfully',
    };
  }

  async getQuestions(userId: number, lessonId: number, isAdmin = false) {
    if (!isAdmin) await this.getEnrollment(userId, lessonId);

    const questions = await this.questions.find({
      where: { lessonId, isActive: true },
      order: { id: 'ASC' },
    });

    const lesson = await this.getLesson(lessonId);
    if (lesson.sourceKey && questions.length !== 5)
      throw new BadRequestException(
        'This dictionary quiz is not ready: five active questions are required',
      );
    // Do not send correct answers to students.
    const words = (await this.questions.manager.query(
      'SELECT nativeText,romanization,usageNote FROM lesson_words WHERE lessonId=? ORDER BY wordOrder,id',
      [lessonId],
    )) as { nativeText: string; romanization: string; usageNote?: string }[];
    const guides = (text: string) => readingGuides(text, words);
    return questions.map((item) => ({
      id: item.id,
      lessonId: item.lessonId,
      question: item.question,
      options: item.options,
      pronunciation: guides(item.question),
      optionPronunciations: item.options.map(guides),
      ...(words.find(
        (word) => word.nativeText === item.options[item.correctIndex],
      )?.usageNote
        ? {
            usageContext: words.find(
              (word) => word.nativeText === item.options[item.correctIndex],
            )!.usageNote,
          }
        : {}),
    }));
  }

  async submitQuiz(userId: number, lessonId: number, dto: SubmitQuizDto) {
    const { lesson } = await this.getEnrollment(userId, lessonId);

    const questions = await this.questions.find({
      where: { lessonId, isActive: true },
      order: { id: 'ASC' },
    });

    if (lesson.sourceKey && questions.length !== 5)
      throw new BadRequestException(
        'This dictionary quiz is not ready: five active questions are required',
      );
    if (questions.length === 0) {
      throw new BadRequestException('This lesson has no quiz questions');
    }

    if (dto.answers.length !== questions.length) {
      throw new BadRequestException('Answer every question before submitting');
    }

    const submitted = new Map(
      dto.answers.map((answer) => [answer.questionId, answer.selectedIndex]),
    );

    if (
      submitted.size !== questions.length ||
      questions.some((question) => !submitted.has(question.id))
    ) {
      throw new BadRequestException('Invalid or duplicate question answers');
    }

    let score = 0;

    const results = questions.map((question) => {
      const selectedIndex = submitted.get(question.id)!;

      const correct = selectedIndex === question.correctIndex;

      if (correct) {
        score += 1;
      }

      return {
        questionId: question.id,
        selectedIndex,
        correctIndex: question.correctIndex,
        correct,
        explanation: question.explanation,
      };
    });

    const totalQuestions = questions.length;

    const percentage = Math.round((score / totalQuestions) * 100);

    const passed = percentage >= 70;

    const attempt = this.attempts.create({
      userId,
      lessonId,
      score,
      totalQuestions,
      percentage,
      passed,
    });

    const savedAttempt = await this.attempts.save(attempt);

    await this.updateCourseProgress(userId, lesson.courseId);

    return {
      attemptId: savedAttempt.id,
      lessonId,
      score,
      totalQuestions,
      percentage,
      passed,
      message: passed
        ? 'Congratulations! You passed!'
        : 'Keep practicing and try again!',
      results,
    };
  }

  private async updateCourseProgress(userId: number, courseId: number) {
    const enrollment = await this.enrollments.findOne({
      where: { userId, courseId },
    });

    if (!enrollment) {
      return;
    }

    const availableLessons = await this.lessons.find({
      where: {
        courseId,
        isPublished: true,
      },
      relations: { unit: true },
    });
    const publishedLessons = availableLessons.filter(
      (item) => !item.unitId || item.unit?.isPublished,
    );

    if (publishedLessons.length === 0) {
      enrollment.progress = 0;
      enrollment.status = EnrollmentStatus.ACTIVE;

      await this.enrollments.save(enrollment);
      return;
    }

    const lessonIds = new Set(publishedLessons.map((lesson) => lesson.id));

    const passedAttempts = await this.attempts.find({
      where: {
        userId,
        passed: true,
      },
      select: {
        lessonId: true,
      },
    });

    const completedLessons = new Set(
      passedAttempts
        .map((attempt) => attempt.lessonId)
        .filter((id) => lessonIds.has(id)),
    );

    enrollment.progress = Math.round(
      (completedLessons.size / publishedLessons.length) * 100,
    );

    enrollment.status =
      completedLessons.size === publishedLessons.length
        ? EnrollmentStatus.COMPLETED
        : EnrollmentStatus.ACTIVE;

    await this.enrollments.save(enrollment);
  }

  async myAttempts(userId: number) {
    return this.attempts.find({
      where: { userId },
      relations: { lesson: true },
      order: { completedAt: 'DESC' },
    });
  }
}
