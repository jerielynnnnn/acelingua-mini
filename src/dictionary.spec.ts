import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { LessonsService } from './lessons/lessons.service';
import { QuizzesService } from './quizzes/quizzes.service';

describe('Dictionary vocabulary access', () => {
  function setup() {
    const lesson = {
      id: 17,
      courseId: 1,
      unitId: 1,
      isPublished: true,
      course: { isPublished: true },
      unit: { isPublished: true },
    };
    const lessons = { findOne: jest.fn().mockResolvedValue(lesson) };
    const words = {
      find: jest.fn().mockResolvedValue([{ id: 1, nativeText: 'こんにちは' }]),
    };
    const enrollments = { findOne: jest.fn().mockResolvedValue({ id: 1 }) };
    const service = new LessonsService(
      ...([
        lessons,
        {},
        words,
        enrollments,
        {},
        { assertAccess: jest.fn().mockResolvedValue(undefined) },
      ] as unknown as ConstructorParameters<typeof LessonsService>),
    );
    return { service, lesson, words, enrollments };
  }
  it('requires course enrollment for student vocabulary access', async () => {
    const { service, enrollments, words } = setup();
    enrollments.findOne.mockResolvedValue(null);
    await expect(service.getWords(17, false, 9)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(words.find).not.toHaveBeenCalled();
  });
  it('rejects vocabulary in an unpublished unit', async () => {
    const { service, lesson } = setup();
    lesson.unit.isPublished = false;
    await expect(service.getWords(17, false, 9)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
  it('allows administrators to inspect draft vocabulary without enrollment', async () => {
    const { service, lesson, enrollments } = setup();
    lesson.isPublished = false;
    expect(await service.getWords(17, true, 9)).toHaveLength(1);
    expect(enrollments.findOne).not.toHaveBeenCalled();
  });
  it('returns words in explicit study order', async () => {
    const { service, words } = setup();
    await service.getWords(17, false, 9);
    expect(words.find).toHaveBeenCalledWith({
      where: { lessonId: 17 },
      order: { wordOrder: 'ASC', id: 'ASC' },
    });
  });
});

describe('Five-question dictionary quizzes', () => {
  function setup() {
    const data = Array.from({ length: 5 }, (_, i) => ({
      id: i + 1,
      lessonId: 17,
      question: `Question ${i}`,
      options: ['a', 'b', 'c', 'd'],
      correctIndex: 1,
      isActive: true,
    }));
    const questions = {
      manager: { query: jest.fn().mockResolvedValue([]) },
      find: jest.fn().mockResolvedValue(data),
      count: jest.fn().mockResolvedValue(5),
    };
    const attempts = {
      create: jest.fn((value) => value),
      save: jest.fn(async (value) => ({ ...value, id: 1 })),
      find: jest.fn().mockResolvedValue([{ lessonId: 17 }, { lessonId: 17 }]),
    };
    const lesson = {
      id: 17,
      courseId: 1,
      unitId: 1,
      sourceKey: 'ja-beginner-lesson-01',
      isPublished: true,
      course: { isPublished: true },
      unit: { isPublished: true },
    };
    const lessons = {
      findOne: jest.fn().mockResolvedValue(lesson),
      find: jest.fn().mockResolvedValue([
        { id: 17, unitId: 1, unit: { isPublished: true } },
        { id: 18, unitId: 2, unit: { isPublished: false } },
      ]),
    };
    const enrollment = { id: 1, progress: 0, status: 'active' };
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
    return { service, questions, attempts, data, enrollment };
  }
  it('queries only active questions and never exposes grading keys', async () => {
    const { service, questions } = setup();
    const result = await service.getQuestions(9, 17);
    expect(questions.find).toHaveBeenCalledWith({
      where: { lessonId: 17, isActive: true },
      order: { id: 'ASC' },
    });
    expect(result).toHaveLength(5);
    expect(result[0]).not.toHaveProperty('correctIndex');
    expect(result[0]).not.toHaveProperty('isActive');
  });
  it('rejects a partial active question set without saving an attempt', async () => {
    const { service, questions, attempts, data } = setup();
    questions.find.mockResolvedValue(data.slice(0, 4));
    await expect(
      service.submitQuiz(9, 17, {
        answers: data
          .slice(0, 4)
          .map((q) => ({ questionId: q.id, selectedIndex: 1 })),
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(attempts.save).not.toHaveBeenCalled();
  });
  it.each([
    [3, 60, false],
    [4, 80, true],
  ])(
    'grades %s correct as %s percent, passed=%s',
    async (numberCorrect, percentage, passed) => {
      const { service, data, enrollment } = setup();
      const result = await service.submitQuiz(9, 17, {
        answers: data.map((q, i) => ({
          questionId: q.id,
          selectedIndex: i < numberCorrect ? 1 : 0,
        })),
      });
      expect(result).toMatchObject({
        score: numberCorrect,
        percentage,
        passed,
        totalQuestions: 5,
      });
      expect(enrollment.progress).toBe(100); // Only the published unit is eligible; duplicate passes count once.
    },
  );
  it('rejects a sixth active question', async () => {
    const { service } = setup();
    await expect(
      service.createQuestion({
        lessonId: 17,
        question: 'Another question',
        options: ['a', 'b', 'c', 'd'],
        correctIndex: 0,
        isActive: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
