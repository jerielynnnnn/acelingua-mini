import { Test, TestingModule } from '@nestjs/testing';
import { EnrollmentsController } from './enrollments.controller';
import { EnrollmentsService } from './enrollments.service';

describe('EnrollmentsController', () => {
  let controller: EnrollmentsController;
  let dependency: { create: jest.Mock; findAll: jest.Mock; remove: jest.Mock };
  beforeEach(async () => {
    dependency = { create: jest.fn(), findAll: jest.fn(), remove: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [EnrollmentsController],
      providers: [{ provide: EnrollmentsService, useValue: dependency }],
    }).compile();
    controller = module.get(EnrollmentsController);
  });
  it('should be defined', () => expect(controller).toBeDefined());
  const request = { user: { userId: 7, role: 'student' } } as Parameters<
    EnrollmentsController['create']
  >[0];
  it('creates enrollment for the authenticated student', async () => {
    const dto = { courseId: 2 };
    await controller.create(request, dto);
    expect(dependency.create).toHaveBeenCalledWith(7, dto);
  });
  it('scopes enrollment lists and removals to the authenticated student', async () => {
    await controller.findAll(request);
    await controller.remove(request, 9);
    expect(dependency.findAll).toHaveBeenCalledWith(7);
    expect(dependency.remove).toHaveBeenCalledWith(7, 9);
  });
});
