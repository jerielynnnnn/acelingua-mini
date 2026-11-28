import { LessonsService } from './lessons.service';

describe('Vocabulary recording identity', () => {
  function setup() {
    const word = {
      id: 1,
      lessonId: 17,
      nativeText: 'Bonjour',
      audioPath: '/audio/google/fr/original.mp3',
    };
    const words = {
      findOne: jest.fn().mockResolvedValue(word),
      save: jest.fn(async (value) => value),
    };
    const lessons = { findOne: jest.fn().mockResolvedValue({ id: 17 }) };
    const service = new LessonsService(
      ...([lessons, {}, words, {}, {}] as unknown as ConstructorParameters<
        typeof LessonsService
      >),
    );
    return { service, word, words };
  }
  const body = {
    nativeText: 'Bonsoir',
    romanization: 'bon-swar',
    englishMeaning: 'Good evening',
    audioPath: '/audio/google/fr/original.mp3',
  };
  it('invalidates an unchanged recording when its expression changes', async () => {
    const { service } = setup();
    expect((await service.updateWord(17, 1, body)).audioPath).toBeNull();
  });
  it('preserves a recording when only the reading guide or meaning changes', async () => {
    const { service } = setup();
    expect(
      (await service.updateWord(17, 1, { ...body, nativeText: 'Bonjour' }))
        .audioPath,
    ).toBe(body.audioPath);
  });
  it('accepts an explicitly supplied replacement recording', async () => {
    const { service } = setup();
    const audioPath = '/audio/google/fr/replacement.mp3';
    expect(
      (await service.updateWord(17, 1, { ...body, audioPath })).audioPath,
    ).toBe(audioPath);
  });
});
