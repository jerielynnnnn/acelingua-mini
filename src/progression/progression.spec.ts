import { ForbiddenException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ProgressionService } from './progression.service';
describe('Sequential lesson access', () => {
  function setup(passed: number[], enrolled = true) {
    const db = {
      query: jest
        .fn()
        .mockResolvedValueOnce(
          [1, 2, 3, 4, 5, 6].map((id) => ({
            id,
            passed: passed.includes(id) ? 1 : 0,
          })),
        )
        .mockResolvedValueOnce(enrolled ? [{ id: 1 }] : []),
    };
    return new ProgressionService(db as unknown as DataSource);
  }
  it('unlocks only the first lesson for a fresh enrollment', async () => {
    expect(
      (await setup([]).course(1, 1))
        .filter((l) => l.isUnlocked)
        .map((l) => l.id),
    ).toEqual([1]);
  });
  it('opens the next lesson, including the unit boundary, after prior passes', async () => {
    expect(
      (await setup([1, 2, 3, 4, 5]).course(1, 1)).every((l) => l.isUnlocked),
    ).toBe(true);
  });
  it('keeps historical passed lessons accessible despite earlier gaps', async () => {
    const result = await setup([4]).course(1, 1);
    expect(result.filter((l) => l.isUnlocked).map((l) => l.id)).toEqual([1, 4]);
    expect(result[3].isCompleted).toBe(true);
  });
  it('denies locked lessons and unenrolled direct requests with 403', async () => {
    await expect(setup([]).assertAccess(1, 1, 2)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(setup([], false).assertAccess(1, 1, 1)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
