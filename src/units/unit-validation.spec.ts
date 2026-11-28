import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateUnitDto, UpdateUnitDto } from './unit.dto';
describe('Unit management validation', () => {
  it('rejects blank titles and invalid orders', async () => {
    expect(
      await validate(
        plainToInstance(CreateUnitDto, {
          courseId: 1,
          title: '   ',
          unitOrder: 1,
        }),
      ),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(UpdateUnitDto, { unitOrder: 0 })),
    ).not.toHaveLength(0);
  });
  it('rejects null publication values and supports publication-only changes', async () => {
    expect(
      await validate(plainToInstance(UpdateUnitDto, { isPublished: null })),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(UpdateUnitDto, { isPublished: false })),
    ).toHaveLength(0);
  });
});
