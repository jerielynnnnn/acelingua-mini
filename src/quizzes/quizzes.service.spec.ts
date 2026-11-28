import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { QuizzesService } from './quizzes.service';
import { QuizQuestion } from './quiz-question.entity';
import { QuizAttempt } from './quiz-attempt.entity';
import { Lesson } from '../lessons/lesson.entity';
import { Enrollment } from '../enrollments/enrollment.entity';
import { ProgressionService } from '../progression/progression.service';
import { repositoryMock } from '../../test/helpers/repository.mock';
describe('QuizzesService', () => {
  let service: QuizzesService;
  let questions: ReturnType<typeof repositoryMock>;
  let progression: { assertAccess: jest.Mock };
  beforeEach(async () => {
    questions = repositoryMock();
    progression = { assertAccess: jest.fn().mockResolvedValue(undefined) };
    const lessons = repositoryMock(),
      enrollments = repositoryMock();
    lessons.findOne.mockResolvedValue({
      id: 17,
      courseId: 2,
      isPublished: true,
      course: { isPublished: true },
    });
    enrollments.findOne.mockResolvedValue({ id: 9 });
    const module = await Test.createTestingModule({
      providers: [
        QuizzesService,
        { provide: getRepositoryToken(QuizQuestion), useValue: questions },
        {
          provide: getRepositoryToken(QuizAttempt),
          useValue: repositoryMock(),
        },
        { provide: getRepositoryToken(Lesson), useValue: lessons },
        { provide: getRepositoryToken(Enrollment), useValue: enrollments },
        { provide: ProgressionService, useValue: progression },
      ],
    }).compile();
    service = module.get(QuizzesService);
  });
  it('should be defined', () => expect(service).toBeDefined());
  it('denies locked quizzes before retrieving their questions', async () => {
    progression.assertAccess.mockRejectedValue(
      new ForbiddenException('Locked'),
    );
    await expect(service.getQuestions(7, 17)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(questions.find).not.toHaveBeenCalled();
  });
  it('adds stored guides but never discloses the grading key', async () => {
    questions.find.mockResolvedValue([
      {
        id: 1,
        lessonId: 17,
        question: 'What does Bonjour mean?',
        options: ['Hello', 'Bye', 'Please', 'Thanks'],
        correctIndex: 0,
        isActive: true,
        explanation: 'A greeting',
      },
    ]);
    questions.manager.query.mockResolvedValue([
      { nativeText: 'Bonjour', romanization: 'bon-zhoor' },
    ]);
    const [question] = await service.getQuestions(7, 17);
    expect(question.pronunciation).toEqual([
      { nativeText: 'Bonjour', romanization: 'bon-zhoor' },
    ]);
    expect(question).not.toHaveProperty('correctIndex');
    expect(question).not.toHaveProperty('explanation');
    expect(question).not.toHaveProperty('isActive');
  });
  it('rejects duplicate answer choices before saving', async () => {
    await expect(
      service.createQuestion({
        lessonId: 17,
        question: 'Choose the answer',
        options: ['Same', 'same', 'Other', 'Else'],
        correctIndex: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(questions.save).not.toHaveBeenCalled();
  });
});
