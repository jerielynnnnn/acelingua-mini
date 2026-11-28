import { Test, TestingModule } from '@nestjs/testing';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

describe('AuthController', () => {
  let controller: AuthController;
  let dependency: {
    register: jest.Mock;
    login: jest.Mock;
    getProfile: jest.Mock;
  };
  beforeEach(async () => {
    dependency = {
      register: jest.fn(),
      login: jest.fn(),
      getProfile: jest.fn(),
    };
    const module: TestingModule = await Test.createTestingModule({
      controllers: [AuthController],
      providers: [{ provide: AuthService, useValue: dependency }],
    }).compile();
    controller = module.get(AuthController);
  });
  it('should be defined', () => expect(controller).toBeDefined());
  it('delegates registration without changing credentials', async () => {
    const dto = {
      username: 'Learner',
      email: 'learner@example.test',
      password: 'example-password',
    };
    dependency.register.mockResolvedValue({
      message: 'Registration successful',
    });
    expect(await controller.register(dto)).toEqual({
      message: 'Registration successful',
    });
    expect(dependency.register).toHaveBeenCalledWith(dto);
  });
  it('uses the authenticated user ID for profile lookup', async () => {
    dependency.getProfile.mockResolvedValue({ id: 7 });
    expect(
      await controller.profile({
        user: { userId: 7, role: 'student' },
      } as Parameters<AuthController['profile']>[0]),
    ).toEqual({ id: 7 });
    expect(dependency.getProfile).toHaveBeenCalledWith(7);
  });
});
