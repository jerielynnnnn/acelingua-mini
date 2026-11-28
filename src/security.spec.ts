import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { AdminGuard } from './auth/admin.guard';
import type { ExecutionContext } from '@nestjs/common';
import { CoursesController } from './courses/courses.controller';
import type { CoursesService } from './courses/courses.service';
import { LessonsController } from './lessons/lessons.controller';
import type { LessonsService } from './lessons/lessons.service';
import { EnrollmentsService } from './enrollments/enrollments.service';
import { QuizzesService } from './quizzes/quizzes.service';

describe('Learning security boundaries', () => {
  const student = { user: { role: 'student' } };
  const admin = { user: { role: 'admin' } };

  it('hides draft courses from students, including direct reads', async () => {
    const published = { id: 1, isPublished: true };
    const draft = { id: 2, isPublished: false };
    const service = {
      findAll: jest.fn().mockResolvedValue([published, draft]),
      findOne: jest.fn().mockResolvedValue(draft),
    };
    const controller = new CoursesController(
      service as unknown as CoursesService,
    );
    expect(await controller.findAll(student)).toEqual([published]);
    expect(await controller.findAll(admin)).toEqual([published, draft]);
    await expect(controller.findOne(2, student)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(await controller.findOne(2, admin)).toEqual(draft);
  });

  it('hides draft lessons and lessons belonging to draft courses', async () => {
    const published = {
      id: 1,
      isPublished: true,
      course: { isPublished: true },
    };
    const draft = { id: 2, isPublished: false, course: { isPublished: true } };
    const hiddenCourse = {
      id: 3,
      isPublished: true,
      course: { isPublished: false },
    };
    const service = {
      findAll: jest.fn().mockResolvedValue([published, draft, hiddenCourse]),
      findOne: jest.fn().mockResolvedValue(hiddenCourse),
    };
    const controller = new LessonsController(
      service as unknown as LessonsService,
    );
    expect(await controller.findAll(student, 1)).toEqual([published]);
    expect(service.findAll).toHaveBeenCalledWith(1, undefined);
    expect(await controller.findAll(admin)).toHaveLength(3);
    await expect(controller.findOne(3, student)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('rejects manually assigned progress without saving it', async () => {
    const repository = {
      findOne: jest.fn().mockResolvedValue({ id: 1, userId: 5 }),
      save: jest.fn(),
    };
    const service = new EnrollmentsService(
      repository as unknown as ConstructorParameters<
        typeof EnrollmentsService
      >[0],
      {} as ConstructorParameters<typeof EnrollmentsService>[1],
    );
    await expect(
      service.update(5, 1, { progress: 100 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it('denies non-admin content mutations', () => {
    const context = (role: string) =>
      ({
        switchToHttp: () => ({ getRequest: () => ({ user: { role } }) }),
      }) as ExecutionContext;
    expect(() => new AdminGuard().canActivate(context('student'))).toThrow(
      ForbiddenException,
    );
    expect(new AdminGuard().canActivate(context('admin'))).toBe(true);
  });
});

describe('Authoritative quiz scoring', () => {
  function setup() {
    const enrollment = {
      id: 1,
      userId: 7,
      courseId: 2,
      progress: 0,
      status: 'active',
    };
    const questionData = [
      {
        id: 10,
        lessonId: 3,
        question: 'Hello?',
        options: ['a', 'b', 'c', 'd'],
        correctIndex: 1,
        explanation: 'Say hello.',
      },
    ];
    const questions = {
      manager: { query: jest.fn().mockResolvedValue([]) },
      find: jest.fn().mockResolvedValue(questionData),
    };
    const attempts = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 50 })),
      find: jest.fn().mockResolvedValue([{ lessonId: 3 }, { lessonId: 3 }]),
    };
    const lesson = {
      id: 3,
      courseId: 2,
      isPublished: true,
      course: { isPublished: true },
    };
    const lessons = {
      findOne: jest.fn().mockResolvedValue(lesson),
      find: jest.fn().mockResolvedValue([{ id: 3 }, { id: 4 }]),
    };
    const enrollments = {
      findOne: jest.fn().mockResolvedValue(enrollment),
      save: jest.fn(),
    };
    const service = new QuizzesService(
      ...([
        questions,
        attempts,
        lessons,
        enrollments,
        { assertAccess: jest.fn().mockResolvedValue(undefined) },
      ] as unknown as ConstructorParameters<typeof QuizzesService>),
    );
    return {
      service,
      questions,
      attempts,
      lessons,
      enrollments,
      enrollment,
      lesson,
    };
  }
  it('never discloses correct answers before submission', async () => {
    const { service } = setup();
    expect(await service.getQuestions(7, 3)).toEqual([
      {
        id: 10,
        lessonId: 3,
        question: 'Hello?',
        options: ['a', 'b', 'c', 'd'],
        pronunciation: [],
        optionPronunciations: [[], [], [], []],
      },
    ]);
  });
  it('scores on the server, saves the attempt, and counts each passed lesson once', async () => {
    const { service, attempts, enrollments, enrollment } = setup();
    const result = await service.submitQuiz(7, 3, {
      answers: [{ questionId: 10, selectedIndex: 1 }],
    });
    expect(result).toMatchObject({ score: 1, percentage: 100, passed: true });
    expect(attempts.save).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 7, lessonId: 3, score: 1 }),
    );
    expect(enrollment.progress).toBe(50);
    expect(enrollments.save).toHaveBeenCalledWith(enrollment);
  });
  it('records incorrect answers as failed', async () => {
    const { service } = setup();
    const result = await service.submitQuiz(7, 3, {
      answers: [{ questionId: 10, selectedIndex: 0 }],
    });
    expect(result).toMatchObject({ score: 0, percentage: 0, passed: false });
    expect(result.results[0]).toMatchObject({
      correct: false,
      correctIndex: 1,
    });
  });
  it('rejects foreign or duplicate answers before saving', async () => {
    const { service, attempts } = setup();
    await expect(
      service.submitQuiz(7, 3, {
        answers: [{ questionId: 99, selectedIndex: 1 }],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.submitQuiz(7, 3, {
        answers: [
          { questionId: 10, selectedIndex: 1 },
          { questionId: 10, selectedIndex: 1 },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(attempts.save).not.toHaveBeenCalled();
  });
  it('rejects quizzes for unpublished courses and unenrolled students', async () => {
    const { service, lesson, enrollments } = setup();
    lesson.course.isPublished = false;
    await expect(service.getQuestions(7, 3)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    lesson.course.isPublished = true;
    enrollments.findOne.mockResolvedValue(null);
    await expect(
      service.submitQuiz(7, 3, {
        answers: [{ questionId: 10, selectedIndex: 1 }],
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
