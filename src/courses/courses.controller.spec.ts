import { Test, TestingModule } from '@nestjs/testing';
import { CoursesController } from './courses.controller';
import { CoursesService } from './courses.service';

describe('CoursesController', () => {
  let controller: CoursesController;
  let dependency: { create: jest.Mock; findAll: jest.Mock; stats: jest.Mock };
  beforeEach(async () => {
    dependency = { create: jest.fn(), findAll: jest.fn(), stats: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [CoursesController],
      providers: [{ provide: CoursesService, useValue: dependency }],
    }).compile();
    controller = module.get(CoursesController);
  });
  it('should be defined', () => expect(controller).toBeDefined());
  it('delegates course creation to the existing service', async () => {
    const dto = {
      title: 'Portuguese course',
      language: 'Portuguese',
      languageCode: 'pt',
      description: 'Learn basic Portuguese',
    };
    dependency.create.mockResolvedValue({ id: 9, ...dto });
    expect(await controller.create(dto)).toMatchObject({
      id: 9,
      languageCode: 'pt',
    });
    expect(dependency.create).toHaveBeenCalledWith(dto);
  });
  it('requests admin deletion metadata and retains drafts for administrators', async () => {
    dependency.findAll.mockResolvedValue([{ id: 1, isPublished: false }]);
    expect(await controller.findAll({ user: { role: 'admin' } })).toEqual([
      { id: 1, isPublished: false },
    ]);
    expect(dependency.findAll).toHaveBeenCalledWith(true);
  });
});
