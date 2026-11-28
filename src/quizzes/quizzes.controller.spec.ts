import { Test, TestingModule } from '@nestjs/testing';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';

describe('QuizzesController', () => {
  let controller: QuizzesController;
  let dependency: {
    getQuestions: jest.Mock;
    submitQuiz: jest.Mock;
    adminQuestions: jest.Mock;
  };
  beforeEach(async () => {
    dependency = {
      getQuestions: jest.fn(),
      submitQuiz: jest.fn(),
      adminQuestions: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [QuizzesController],
      providers: [{ provide: QuizzesService, useValue: dependency }],
    }).compile();
    controller = module.get(QuizzesController);
  });
  it('should be defined', () => expect(controller).toBeDefined());
  const student = { user: { userId: 7, role: 'student' } } as Parameters<
    QuizzesController['getQuestions']
  >[0];
  it('requests student questions with progression restrictions', async () => {
    await controller.getQuestions(student, 17);
    expect(dependency.getQuestions).toHaveBeenCalledWith(7, 17, false);
  });
  it('allows administrator preview through the explicit service argument', async () => {
    await controller.getQuestions(
      { user: { userId: 8, role: 'admin' } } as typeof student,
      17,
    );
    expect(dependency.getQuestions).toHaveBeenCalledWith(8, 17, true);
  });
  it('submits the original selected indexes for the authenticated student', async () => {
    const dto = { answers: [{ questionId: 12, selectedIndex: 2 }] };
    dependency.submitQuiz.mockResolvedValue({ percentage: 100 });
    expect(await controller.submitQuiz(student, 17, dto)).toEqual({
      percentage: 100,
    });
    expect(dependency.submitQuiz).toHaveBeenCalledWith(7, 17, dto);
  });
});
