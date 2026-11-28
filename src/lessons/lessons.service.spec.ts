import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { LessonsService } from './lessons.service';
import { Lesson } from './lesson.entity';
import { LessonWord } from './lesson-word.entity';
import { Course } from '../courses/course.entity';
import { Unit } from '../units/unit.entity';
import { Enrollment } from '../enrollments/enrollment.entity';
import { ProgressionService } from '../progression/progression.service';
import { repositoryMock } from '../../test/helpers/repository.mock';
describe('LessonsService', () => {
  let service: LessonsService;
  let lessons: ReturnType<typeof repositoryMock>;
  let words: ReturnType<typeof repositoryMock>;
  let enrollments: ReturnType<typeof repositoryMock>;
  let progression: { assertAccess: jest.Mock; course: jest.Mock };
  beforeEach(async () => {
    lessons = repositoryMock();
    words = repositoryMock();
    enrollments = repositoryMock();
    progression = {
      assertAccess: jest.fn().mockResolvedValue(undefined),
      course: jest.fn().mockResolvedValue([]),
    };
    const module = await Test.createTestingModule({
      providers: [
        LessonsService,
        { provide: getRepositoryToken(Lesson), useValue: lessons },
        { provide: getRepositoryToken(Course), useValue: repositoryMock() },
        { provide: getRepositoryToken(LessonWord), useValue: words },
        { provide: getRepositoryToken(Enrollment), useValue: enrollments },
        { provide: getRepositoryToken(Unit), useValue: repositoryMock() },
        { provide: ProgressionService, useValue: progression },
      ],
    }).compile();
    service = module.get(LessonsService);
    lessons.findOne.mockResolvedValue({
      id: 17,
      courseId: 2,
      unitId: 1,
      isPublished: true,
      course: { isPublished: true },
      unit: { isPublished: true },
    });
    enrollments.findOne.mockResolvedValue({ id: 9 });
  });
  it('should be defined', () => expect(service).toBeDefined());
  it('checks progression before retrieving ordered student vocabulary', async () => {
    words.find.mockResolvedValue([{ id: 1 }]);
    expect(await service.getWords(17, false, 7)).toEqual([{ id: 1 }]);
    expect(progression.assertAccess).toHaveBeenCalledWith(7, 2, 17);
    expect(words.find).toHaveBeenCalledWith({
      where: { lessonId: 17 },
      order: { wordOrder: 'ASC', id: 'ASC' },
    });
  });
  it('returns no words when progression denies access', async () => {
    progression.assertAccess.mockRejectedValue(
      new ForbiddenException('Locked'),
    );
    await expect(service.getWords(17, false, 7)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(words.find).not.toHaveBeenCalled();
  });
  it('does not let a word edit target another lesson', async () => {
    await expect(
      service.updateWord(17, 999, {
        nativeText: 'Bonjour',
        romanization: 'bon-zhoor',
        englishMeaning: 'Hello',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(words.save).not.toHaveBeenCalled();
  });
});
