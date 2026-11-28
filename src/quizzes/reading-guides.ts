export type StoredGuide = { nativeText: string; romanization: string };
export function readingGuides(text: string, words: StoredGuide[]) {
  const matches: StoredGuide[] = [];
  for (const word of [...words].sort(
    (a, b) => b.nativeText.length - a.nativeText.length,
  )) {
    if (
      !word.romanization ||
      !word.nativeText ||
      matches.some((other) => other.nativeText.includes(word.nativeText))
    )
      continue;
    const escaped = word.nativeText.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const present =
      /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(
        word.nativeText,
      )
        ? text.includes(word.nativeText)
        : new RegExp(
            `(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`,
            'u',
          ).test(text);
    if (present)
      matches.push({
        nativeText: word.nativeText,
        romanization: word.romanization,
      });
  }
  return matches;
}
