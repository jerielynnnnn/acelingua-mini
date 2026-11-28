const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {
  titles,
  meanings,
  notes,
  units,
} = require('../curriculum-import/dictionary/catalog.cjs');
const directory = path.resolve(__dirname, '../curriculum-import/dictionary');
const codes = ['ja', 'ko', 'zh', 'th', 'fr', 'de', 'it', 'es'];
const baseline = JSON.parse(
  fs.readFileSync(path.join(directory, 'existing-japanese.json'), 'utf8'),
);
const greetingOverrides = {
  ko: {
    2: ['Hi (casual)', 'An informal greeting or farewell for close friends.'],
    4: [
      'Goodbye (when leaving)',
      'Say this to a person who is staying when you leave.',
    ],
    9: ['Pleased to meet you', 'A polite response when meeting someone.'],
  },
  th: {
    2: ['Hi (casual)', 'An informal shortened form of the general greeting.'],
    6: ['See you later', 'An informal farewell.'],
    9: ['Glad to meet you', 'Express pleasure at meeting someone.'],
  },
  fr: {
    1: [
      'Have a good morning',
      'Wish someone a pleasant remainder of the morning; bonjour is the usual morning greeting.',
    ],
    2: [
      'Hi (casual)',
      'An informal greeting among people who know each other.',
    ],
  },
  it: {
    2: [
      'Hello (neutral)',
      'Salve is a neutral greeting; buongiorno is used in the morning.',
    ],
  },
  es: {
    2: ['How is it going?', 'An informal greeting asking how someone is.'],
    7: ['Rest well', 'A friendly wish before someone goes to sleep.'],
  },
};
function compile() {
  const lessons = [];
  for (const code of codes) {
    const lines = fs
      .readFileSync(path.join(directory, `${code}.txt`), 'utf8')
      .trim()
      .split(/\r?\n/);
    assert.equal(lines.length, 15, `${code}: 15 categories required`);
    lines.forEach((line, i) => {
      const pairs = line.split(';');
      assert.equal(
        pairs.length,
        10,
        `${code} ${titles[i]}: ten words required`,
      );
      const words = pairs.map((pair, j) => {
        const parts = pair.split('~');
        assert.equal(parts.length, 2, `${code}/${i}/${j}`);
        let [nativeText, romanization] = parts.map((s) =>
          s.trim().normalize('NFC'),
        );
        let englishMeaning = meanings[i][j];
        let usageNote = notes[i][j];
        if (i === 0 && greetingOverrides[code]?.[j])
          [englishMeaning, usageNote] = greetingOverrides[code][j];
        if (code === 'ko' && i === 4 && j === 2)
          usageNote +=
            ' Nuna is used by a male speaker; a female speaker says eonni (언니).';
        if (code === 'ko' && i === 4 && j === 3)
          usageNote +=
            ' Hyeong is used by a male speaker; a female speaker says oppa (오빠).';
        if (code === 'ko' && i === 3)
          usageNote +=
            ' Sino-Korean number; native Korean numbers are used for some counters.';
        if (code === 'th')
          usageNote +=
            ' Add ครับ (khráp) or ค่ะ (khâ) as appropriate for politeness.';
        if (['fr', 'de', 'it', 'es'].includes(code))
          usageNote +=
            ' Reading guide uses broad IPA; pronunciation and grammatical forms can vary by region and speaker.';
        if (
          code === 'fr' &&
          ((i === 2 && [2, 7].includes(j)) || (i === 0 && [8, 9].includes(j)))
        )
          usageNote +=
            ' The displayed form is masculine; feminine forms may differ.';
        if (code === 'de' && i === 2 && [2, 3, 7].includes(j))
          usageNote +=
            ' The displayed person noun is masculine; feminine forms differ.';
        if (code === 'it' && ((i === 2 && j === 2) || (i === 14 && j === 1)))
          usageNote +=
            ' The displayed form is masculine; feminine forms differ.';
        if (
          code === 'es' &&
          ((i === 2 && j === 3) ||
            (i === 14 && j === 1) ||
            (i === 0 && j === 9))
        )
          usageNote +=
            ' The displayed form is masculine; feminine forms differ.';
        if (code === 'ja' && i === 0) {
          const old = baseline[j];
          assert.equal(nativeText, old.nativeText);
          ({ romanization, englishMeaning, usageNote } = old);
        }
        assert.ok(nativeText && romanization && englishMeaning && usageNote);
        // ペン / 펜 are genuine loanwords whose correct romanization is also “pen”.
        if (!['ペン', '펜'].includes(nativeText))
          assert.notEqual(
            romanization.toLowerCase(),
            englishMeaning.toLowerCase(),
            'English must not masquerade as a reading guide',
          );
        if (['fr', 'de', 'it', 'es'].includes(code))
          assert.match(
            romanization,
            /^\/.+\/$/,
            'IPA must be explicitly marked',
          );
        if (['ja', 'ko', 'zh', 'th'].includes(code))
          assert.notEqual(nativeText, romanization);
        assert.ok(
          nativeText.length <= 300 &&
            romanization.length <= 300 &&
            englishMeaning.length <= 500,
        );
        return {
          wordOrder: j + 1,
          nativeText,
          romanization,
          englishMeaning,
          usageNote,
          audioPath: null,
        };
      });
      assert.equal(
        new Set(words.map((w) => w.nativeText.normalize('NFC'))).size,
        10,
        `${code}/${i}: duplicate native expressions`,
      );
      const key = `${code}-beginner-lesson-${String(i + 1).padStart(2, '0')}`;
      const fields = [
        'englishMeaning',
        'nativeText',
        'romanization',
        'nativeText',
        'nativeText',
      ];
      const targets = [0, 2, 4, 6, 8];
      const questions = targets.map((target, k) => {
        const word = words[target];
        const field = fields[k];
        const answer = word[field];
        const distractors = [
          ...new Set(words.filter((_, n) => n !== target).map((w) => w[field])),
        ]
          .filter((s) => s !== answer)
          .slice(0, 3);
        assert.equal(distractors.length, 3);
        const options = [answer, ...distractors];
        const correctIndex = (i + k + codes.indexOf(code)) % 4;
        [options[0], options[correctIndex]] = [
          options[correctIndex],
          options[0],
        ];
        const prompts = [
          `What does “${word.nativeText}” mean?`,
          `Which expression means “${word.englishMeaning}”?`,
          `Which reading guide matches “${word.nativeText}”?`,
          `Choose the expression for this use: ${word.usageNote.split(' Reading guide')[0].split(' Add ครับ')[0]}`,
          `Identify the phrase matching “${word.englishMeaning}”.`,
        ];
        assert.equal(new Set(options).size, 4);
        assert.equal(options[correctIndex], answer);
        return {
          sourceKey: `dictionary-v1:${key}:${k + 1}`,
          questionOrder: k + 1,
          question: prompts[k],
          options,
          correctIndex,
          explanation: `${word.nativeText} — ${word.romanization}: ${word.englishMeaning}. ${word.usageNote}`,
        };
      });
      lessons.push({
        sourceKey: key,
        languageCode: code,
        lessonOrder: i + 1,
        unitOrder: Math.floor(i / 5) + 1,
        title: titles[i],
        words,
        questions,
      });
    });
  }
  assert.equal(lessons.length, 120);
  assert.equal(lessons.flatMap((l) => l.words).length, 1200);
  assert.equal(lessons.flatMap((l) => l.questions).length, 600);
  return { version: 'dictionary-v1', units, lessons };
}
if (require.main === module) {
  const data = compile();
  fs.writeFileSync(
    path.join(directory, 'curriculum.json'),
    JSON.stringify(data, null, 2) + '\n',
  );
  console.log(
    'Validated and generated: 120 categories, 1,200 words, 600 questions; no duplicate word slots or native expressions within a lesson.',
  );
}
module.exports = { compile };
