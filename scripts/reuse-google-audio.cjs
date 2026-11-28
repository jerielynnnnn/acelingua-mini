// Read-only reference audit; --apply copies exact matches and updates audioPath.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { connect, backup } = require('./dictionary-db.cjs');
const reference = path.resolve(
  process.env.ACELINGUA_REFERENCE || '../acelingua-v1',
);
const normalize = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim();
function fnv(text, seed) {
  let hash = seed;
  for (let i = 0; i < text.length; i++)
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
async function main() {
  const db = await connect();
  try {
    const [words] = await db.query(
      'SELECT w.id, w.nativeText, w.audioPath, c.languageCode FROM lesson_words w JOIN lessons l ON l.id=w.lessonId JOIN courses c ON c.id=l.courseId ORDER BY w.id',
    );
    const entries = words.map((word) => {
      const text = normalize(word.nativeText);
      let match = null;
      for (const style of ['female', 'male']) {
        const key = `${word.languageCode}|${style}|${text}`;
        const source = `/audio/tutor/phrasebook/${word.languageCode}/${style}-${fnv(key, 0x811c9dc5)}${fnv(key, 0x9747b28c)}.mp3`;
        const absolute = path.join(reference, 'public', source);
        if (fs.existsSync(absolute) && fs.statSync(absolute).size > 100) {
          const bytes = fs.readFileSync(absolute);
          const sha256 = crypto
            .createHash('sha256')
            .update(bytes)
            .digest('hex');
          match = {
            source,
            sha256,
            bytes: bytes.length,
            audioPath: `/audio/google/${word.languageCode}/${sha256.slice(0, 24)}.mp3`,
          };
          break;
        }
      }
      return {
        wordId: word.id,
        languageCode: word.languageCode,
        nativeText: word.nativeText,
        previousAudioPath: word.audioPath,
        ...match,
        available: Boolean(match),
      };
    });
    const coverage = Object.fromEntries(
      [...new Set(words.map((w) => w.languageCode))].map((code) => {
        const list = entries.filter((w) => w.languageCode === code);
        return [
          code,
          {
            total: list.length,
            matched: list.filter((w) => w.available).length,
            missing: list.filter((w) => !w.available).length,
          },
        ];
      }),
    );
    const directory = path.resolve('audio-assets');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(
      path.join(directory, 'coverage.json'),
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          matching:
            'Exact NFC text and language using original phrasebook FNV path algorithm; female preferred',
          coverage,
          entries,
        },
        null,
        2,
      ),
    );
    console.log(JSON.stringify(coverage, null, 2));
    if (!process.argv.includes('--apply')) return;
    await backup(db);
    await db.beginTransaction();
    try {
      for (const entry of entries.filter((w) => w.available)) {
        if (
          entry.previousAudioPath &&
          entry.previousAudioPath !== entry.audioPath
        )
          continue;
        const destination = path.resolve(
          'frontend/public',
          `.${entry.audioPath}`,
        );
        fs.mkdirSync(path.dirname(destination), { recursive: true });
        fs.copyFileSync(
          path.join(reference, 'public', entry.source),
          destination,
        );
        const [result] = await db.execute(
          'UPDATE lesson_words SET audioPath=? WHERE id=? AND nativeText=? AND (audioPath IS NULL OR audioPath=?)',
          [entry.audioPath, entry.wordId, entry.nativeText, entry.audioPath],
        );
        if (result.affectedRows !== 1)
          throw new Error(`Word ${entry.wordId} changed during audio audit`);
      }
      await db.commit();
    } catch (error) {
      await db.rollback();
      throw error;
    }
    console.log(
      'Exact-match audio copied and paths committed. Existing nonempty paths preserved.',
    );
  } finally {
    await db.end();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
