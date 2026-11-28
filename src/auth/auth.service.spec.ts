import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';
import { User } from '../users/user.entity';
import { repositoryMock } from '../../test/helpers/repository.mock';
describe('AuthService', () => {
  let service: AuthService;
  let users: ReturnType<typeof repositoryMock>;
  let jwt: { signAsync: jest.Mock };
  let query: { addSelect: jest.Mock; where: jest.Mock; getOne: jest.Mock };
  beforeEach(async () => {
    users = repositoryMock();
    jwt = { signAsync: jest.fn().mockResolvedValue('signed-test-token') };
    query = {
      addSelect: jest.fn(),
      where: jest.fn(),
      getOne: jest.fn().mockResolvedValue(null),
    };
    query.addSelect.mockReturnValue(query);
    query.where.mockReturnValue(query);
    const module = await Test.createTestingModule({
      providers: [
        AuthService,
        {
          provide: getRepositoryToken(User),
          useValue: {
            ...users,
            createQueryBuilder: jest.fn().mockReturnValue(query),
          },
        },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = module.get(AuthService);
  });
  it('should be defined', () => expect(service).toBeDefined());
  it('normalizes registration and hashes the password without exposing it', async () => {
    users.save.mockImplementation(async (value) => ({ id: 1, ...value }));
    const result = await service.register({
      username: ' Learner ',
      email: ' USER@example.test ',
      password: 'example-password',
    });
    const stored = users.save.mock.calls[0][0];
    expect(stored).toMatchObject({
      username: 'Learner',
      email: 'user@example.test',
      role: 'student',
    });
    expect(stored.passwordHash).not.toBe('example-password');
    expect(await bcrypt.compare('example-password', stored.passwordHash)).toBe(
      true,
    );
    expect(result.user).not.toHaveProperty('passwordHash');
  });
  it('rejects a duplicate email before saving', async () => {
    users.findOne.mockResolvedValue({ id: 1 });
    await expect(
      service.register({
        username: 'Learner',
        email: 'user@example.test',
        password: 'example-password',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(users.save).not.toHaveBeenCalled();
  });
  it('signs a valid login and excludes the hash from the response', async () => {
    query.getOne.mockResolvedValue({
      id: 7,
      email: 'user@example.test',
      username: 'Learner',
      role: 'student',
      passwordHash: await bcrypt.hash('correct-password', 4),
    });
    const result = await service.login({
      email: ' USER@example.test ',
      password: 'correct-password',
    });
    expect(query.where).toHaveBeenCalledWith('user.email = :email', {
      email: 'user@example.test',
    });
    expect(jwt.signAsync).toHaveBeenCalledWith({ sub: 7 });
    expect(result.access_token).toBe('signed-test-token');
    expect(result.user).not.toHaveProperty('passwordHash');
  });
  it('rejects missing users and incorrect passwords without signing', async () => {
    await expect(
      service.login({ email: 'missing@example.test', password: 'incorrect' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    query.getOne.mockResolvedValue({
      passwordHash: await bcrypt.hash('correct', 4),
    });
    await expect(
      service.login({ email: 'user@example.test', password: 'incorrect' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(jwt.signAsync).not.toHaveBeenCalled();
  });
});
