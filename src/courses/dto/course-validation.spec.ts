import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateCourseDto } from './create-course.dto';
import { UpdateCourseDto } from './update-course.dto';

describe('Language course validation', () => {
  const valid = {
    title: 'Portuguese for Beginners',
    language: 'Portuguese',
    languageCode: 'pt',
    description: 'Learn everyday Portuguese.',
  };
  it('accepts new language codes and normalizes whitespace and case', async () => {
    const dto = plainToInstance(CreateCourseDto, {
      ...valid,
      languageCode: ' PT ',
      title: ` ${valid.title} `,
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.languageCode).toBe('pt');
    expect(dto.title).toBe(valid.title);
  });
  it.each(['title', 'language', 'description'])(
    'rejects whitespace-only %s before saving',
    async (field) => {
      expect(
        await validate(
          plainToInstance(CreateCourseDto, { ...valid, [field]: '     ' }),
        ),
      ).not.toHaveLength(0);
      expect(
        await validate(plainToInstance(UpdateCourseDto, { [field]: '     ' })),
      ).not.toHaveLength(0);
    },
  );
  it('rejects invalid codes and null updates while allowing publication-only edits', async () => {
    expect(
      await validate(
        plainToInstance(CreateCourseDto, { ...valid, languageCode: '../pt' }),
      ),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(UpdateCourseDto, { title: null })),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(UpdateCourseDto, { isPublished: null })),
    ).not.toHaveLength(0);
    expect(
      await validate(plainToInstance(UpdateCourseDto, { isPublished: false })),
    ).toHaveLength(0);
  });
});
