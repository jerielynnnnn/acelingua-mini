import { readingGuides } from './reading-guides';
describe('Stored vocabulary reading guides', () => {
  it('uses exact stored guides and avoids overlapping script matches', () => {
    expect(
      readingGuides('What does 你好 mean?', [
        { nativeText: '你', romanization: 'nǐ' },
        { nativeText: '你好', romanization: 'nǐ hǎo' },
      ]),
    ).toEqual([{ nativeText: '你好', romanization: 'nǐ hǎo' }]);
  });
  it('does not match short Latin words inside unrelated words', () => {
    expect(
      readingGuides('What does this mean?', [
        { nativeText: 'a', romanization: 'ah' },
      ]),
    ).toEqual([]);
    expect(
      readingGuides('a cat', [{ nativeText: 'a', romanization: 'ah' }]),
    ).toHaveLength(1);
  });
  it('never fabricates a missing guide', () => {
    expect(readingGuides('こんにちは', [])).toEqual([]);
  });
});
