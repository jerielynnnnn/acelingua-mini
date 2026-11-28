import { Test, TestingModule } from '@nestjs/testing';
import { LessonsController } from './lessons.controller';
import { LessonsService } from './lessons.service';

describe('LessonsController', () => {
  let controller: LessonsController;
  let dependency: { getWords: jest.Mock; reorderWords: jest.Mock };
  beforeEach(async () => {
    dependency = { getWords: jest.fn(), reorderWords: jest.fn() };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [LessonsController],
      providers: [{ provide: LessonsService, useValue: dependency }],
    }).compile();
    controller = module.get(LessonsController);
  });
  it('should be defined', () => expect(controller).toBeDefined());
  it('passes student identity to protected vocabulary retrieval', async () => {
    dependency.getWords.mockResolvedValue([{ id: 3, nativeText: 'Bonjour' }]);
    expect(
      await controller.getWords(17, { user: { userId: 7, role: 'student' } }),
    ).toEqual([{ id: 3, nativeText: 'Bonjour' }]);
    expect(dependency.getWords).toHaveBeenCalledWith(17, false, 7);
  });
  it('passes admin preview status without faking enrollment', async () => {
    await controller.getWords(17, { user: { userId: 8, role: 'admin' } });
    expect(dependency.getWords).toHaveBeenCalledWith(17, true, 8);
  });
  it('delegates vocabulary ordering with the correct lesson identity', async () => {
    await controller.reorderWords(17, { wordIds: [3, 2, 1] });
    expect(dependency.reorderWords).toHaveBeenCalledWith(17, [3, 2, 1]);
  });
});
