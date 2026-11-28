import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { ConflictException } from '@nestjs/common';
import { CoursesService } from './courses.service';
import { Course } from './course.entity';
import { repositoryMock } from '../../test/helpers/repository.mock';
describe('CoursesService', () => {
  let service: CoursesService;
  let courses: ReturnType<typeof repositoryMock>;
  beforeEach(async () => {
    courses = repositoryMock();
    const module = await Test.createTestingModule({
      providers: [
        CoursesService,
        { provide: getRepositoryToken(Course), useValue: courses },
      ],
    }).compile();
    service = module.get(CoursesService);
  });
  it('should be defined', () => expect(service).toBeDefined());
  const dto = {
    title: ' Portuguese course ',
    language: ' Portuguese ',
    languageCode: ' PT ',
    description: ' Learn basic Portuguese. ',
  };
  it('creates a normalized draft without touching a database', async () => {
    expect(await service.create(dto)).toMatchObject({
      title: 'Portuguese course',
      language: 'Portuguese',
      languageCode: 'pt',
      isPublished: false,
    });
    expect(courses.findOne).toHaveBeenCalledWith({
      where: { languageCode: 'pt' },
    });
  });
  it('prevents duplicate language codes', async () => {
    courses.findOne.mockResolvedValue({ id: 1, languageCode: 'pt' });
    await expect(service.create(dto)).rejects.toBeInstanceOf(ConflictException);
    expect(courses.save).not.toHaveBeenCalled();
  });
  it('protects courses with related learning records from deletion', async () => {
    courses.findOne.mockResolvedValue({ id: 1 });
    courses.manager.query.mockResolvedValue([{ total: 1 }]);
    await expect(service.remove(1)).rejects.toBeInstanceOf(ConflictException);
    expect(courses.remove).not.toHaveBeenCalled();
  });
});
