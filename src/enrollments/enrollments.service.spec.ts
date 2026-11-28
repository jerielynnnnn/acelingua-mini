import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { EnrollmentsService } from './enrollments.service';
import { Enrollment, EnrollmentStatus } from './enrollment.entity';
import { Course } from '../courses/course.entity';
import { repositoryMock } from '../../test/helpers/repository.mock';
describe('EnrollmentsService', () => {
  let service: EnrollmentsService;
  let enrollments: ReturnType<typeof repositoryMock>;
  let courses: ReturnType<typeof repositoryMock>;
  beforeEach(async () => {
    enrollments = repositoryMock();
    courses = repositoryMock();
    courses.findOne.mockResolvedValue({ id: 2, isPublished: true });
    const module = await Test.createTestingModule({
      providers: [
        EnrollmentsService,
        { provide: getRepositoryToken(Enrollment), useValue: enrollments },
        { provide: getRepositoryToken(Course), useValue: courses },
      ],
    }).compile();
    service = module.get(EnrollmentsService);
  });
  it('should be defined', () => expect(service).toBeDefined());
  it('creates enrollment with server-owned zero progress', async () => {
    expect(await service.create(7, { courseId: 2 })).toMatchObject({
      userId: 7,
      courseId: 2,
      progress: 0,
      status: EnrollmentStatus.ACTIVE,
    });
  });
  it('prevents duplicate enrollment without saving another record', async () => {
    enrollments.findOne.mockResolvedValue({ id: 9 });
    await expect(service.create(7, { courseId: 2 })).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(enrollments.save).not.toHaveBeenCalled();
  });
  it('rejects enrollment into a draft course', async () => {
    courses.findOne.mockResolvedValue({ id: 2, isPublished: false });
    await expect(service.create(7, { courseId: 2 })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(enrollments.save).not.toHaveBeenCalled();
  });
});
