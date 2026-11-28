const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { connect } = require('./dictionary-db.cjs');
const digest = (bytes) =>
  crypto.createHash('sha256').update(bytes).digest('hex');
async function main() {
  const db = await connect();
  try {
    const [words] = await db.query(
      'SELECT w.id, w.nativeText, w.audioPath, c.languageCode FROM lesson_words w JOIN lessons l ON l.id=w.lessonId JOIN courses c ON c.id=l.courseId ORDER BY w.id',
    );
    const reused = JSON.parse(
      fs.readFileSync('audio-assets/coverage.json'),
    ).entries;
    const coverage = {};
    const missing = [];
    const checkedFiles = new Set();
    for (const word of words) {
      const counts = (coverage[word.languageCode] ||= {
        total: 0,
        available: 0,
        reused: 0,
        generated: 0,
        missing: 0,
      });
      counts.total++;
      if (!word.audioPath) {
        counts.missing++;
        missing.push(word);
        continue;
      }
      assert.match(
        word.audioPath,
        new RegExp(`^/audio/google/${word.languageCode}/[a-f0-9]+\\.mp3$`),
      );
      const file = path.resolve('frontend/public', `.${word.audioPath}`);
      const bytes = fs.readFileSync(file);
      assert.ok(bytes.length > 100, `Nonempty recording for word ${word.id}`);
      const match = reused.find(
        (row) =>
          row.wordId === word.id &&
          row.audioPath === word.audioPath &&
          row.available,
      );
      if (match) {
        assert.equal(match.languageCode, word.languageCode);
        assert.equal(match.nativeText, word.nativeText);
        assert.equal(digest(bytes), match.sha256);
        counts.reused++;
      } else {
        const receipt = JSON.parse(fs.readFileSync(`${file}.json`));
        assert.equal(receipt.text, word.nativeText);
        assert.equal(receipt.languageCode, word.languageCode);
        assert.ok(receipt.wordIds.includes(word.id));
        assert.equal(receipt.sha256, digest(bytes));
        counts.generated++;
      }
      checkedFiles.add(file);
      counts.available++;
    }
    const report = {
      verifiedAt: new Date().toISOString(),
      vocabularyRecords: words.length,
      uniqueFiles: checkedFiles.size,
      coverage,
      missing,
    };
    fs.writeFileSync(
      'audio-assets/verification.json',
      JSON.stringify(report, null, 2),
    );
    console.log(
      JSON.stringify({ ...report, missing: missing.length }, null, 2),
    );
    assert.equal(words.length, 1200);
    assert.equal(
      missing.length,
      0,
      'Every dictionary entry has verified audio',
    );
    console.log(
      'PASS: all audio paths, language/text mappings, file integrity, receipts and record counts.',
    );
  } finally {
    await db.end();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
