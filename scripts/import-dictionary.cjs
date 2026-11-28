const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { compile } = require('./compile-dictionary.cjs');
const { connect, backup } = require('./dictionary-db.cjs');
const digest = (value) =>
  crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function main() {
  const curriculum = compile(); // All content, answers, ordering, and references validated first.
  const snapshotPath = path.resolve(
    __dirname,
    '../curriculum-import/dictionary/curriculum.json',
  );
  const previous = JSON.parse(fs.readFileSync(snapshotPath, 'utf8'));
  const allowRevision = process.argv.includes('--update-authored');
  const db = await connect();
  try {
    const [[lock]] = await db.query(
      "SELECT GET_LOCK('acelingua_dictionary_import', 10) acquired",
    );
    if (!lock.acquired) throw new Error('Another dictionary import is running');
    const [columns] = await db.query(
      "SHOW COLUMNS FROM quiz_questions LIKE 'isActive'",
    );
    if (!columns.length)
      throw new Error('Run scripts/migrate-dictionary.cjs first');
    await backup(db);
    const [beforeUsers] = await db.query('SELECT * FROM users ORDER BY id');
    const [beforeAttempts] = await db.query(
      'SELECT * FROM quiz_attempts ORDER BY id',
    );
    const [beforeLessons] = await db.query(
      'SELECT id,courseId,unitId,sourceKey FROM lessons ORDER BY id',
    );
    const [beforeWords] = await db.query(
      'SELECT * FROM lesson_words WHERE lessonId=17 ORDER BY wordOrder,id',
    );
    const [beforeCourses] = await db.query(
      'SELECT id,languageCode FROM courses ORDER BY id',
    );
    const [beforeUnits] = await db.query(
      'SELECT id,courseId,sourceKey FROM units ORDER BY id',
    );
    const mapping = new Map(
      beforeLessons.filter((l) => l.sourceKey).map((l) => [l.sourceKey, l]),
    );
    assert.equal(
      curriculum.lessons.filter((l) => mapping.has(l.sourceKey)).length,
      120,
      'Every imported lesson must already exist; do not recreate them',
    );
    const [[duplicate]] = await db.query(
      'SELECT COUNT(*) count FROM (SELECT lessonId,wordOrder FROM lesson_words GROUP BY lessonId,wordOrder HAVING COUNT(*)>1) duplicates',
    );
    assert.equal(
      duplicate.count,
      0,
      'Resolve duplicate vocabulary slots before importing',
    );
    let inserted = 0;
    let revised = 0;
    await db.beginTransaction();
    try {
      for (const lesson of curriculum.lessons) {
        const target = mapping.get(lesson.sourceKey);
        assert.ok(target.unitId, `${lesson.sourceKey} has no unit`);
        const [[parent]] = await db.execute(
          'SELECT c.languageCode,u.unitOrder,u.courseId FROM courses c JOIN units u ON u.courseId=c.id WHERE u.id=? AND c.id=?',
          [target.unitId, target.courseId],
        );
        assert.ok(
          parent &&
            parent.languageCode === lesson.languageCode &&
            parent.unitOrder === lesson.unitOrder,
          'Course/unit relationship mismatch',
        );
        const [existing] = await db.execute(
          'SELECT * FROM lesson_words WHERE lessonId=? ORDER BY wordOrder,id',
          [target.id],
        );
        for (const word of lesson.words) {
          const old = existing.find((w) => w.wordOrder === word.wordOrder);
          if (old) {
            const fields = [
              'nativeText',
              'romanization',
              'englishMeaning',
              'usageNote',
            ];
            if (fields.some((field) => old[field] !== word[field])) {
              assert.ok(
                allowRevision && target.id !== 17,
                `Existing vocabulary differs: lesson ${target.id}, word ${word.wordOrder}; review manually or explicitly revise authored content`,
              );
              const previousWord = previous.lessons
                .find((l) => l.sourceKey === lesson.sourceKey)
                ?.words.find((w) => w.wordOrder === word.wordOrder);
              for (const field of fields)
                assert.equal(
                  old[field],
                  previousWord?.[field],
                  `Do not overwrite administrator changes: ${target.id}/${word.wordOrder}/${field}`,
                );
              await db.execute(
                'UPDATE lesson_words SET nativeText=?,romanization=?,englishMeaning=?,usageNote=? WHERE id=?',
                [
                  word.nativeText,
                  word.romanization,
                  word.englishMeaning,
                  word.usageNote,
                  old.id,
                ],
              );
              revised++;
            }
          } else {
            await db.execute(
              'INSERT INTO lesson_words (lessonId,wordOrder,nativeText,romanization,englishMeaning,usageNote,audioPath) VALUES (?,?,?,?,?,?,?)',
              [
                target.id,
                word.wordOrder,
                word.nativeText,
                word.romanization,
                word.englishMeaning,
                word.usageNote,
                null,
              ],
            );
            inserted++;
          }
        }
        assert.ok(
          existing.length <= 10,
          'Existing extra words must be reviewed; never delete them automatically',
        );
        // Numeric identities, course relationships, and attempt history stay unchanged.
        await db.execute(
          'UPDATE lessons SET title=?,lessonOrder=?,content=?,isPublished=TRUE,updatedAt=NOW() WHERE id=?',
          [
            lesson.title,
            lesson.lessonOrder,
            `Learn ten ${lesson.title.toLowerCase()} expressions, review their reading guides, and complete a five-question quiz.`,
            target.id,
          ],
        );
        await db.execute(
          'UPDATE units SET title=?,description=?,isPublished=TRUE WHERE id=?',
          [
            curriculum.units[lesson.unitOrder - 1],
            `Study five vocabulary categories in ${curriculum.units[lesson.unitOrder - 1].toLowerCase()}.`,
            target.unitId,
          ],
        );
        await db.execute(
          'UPDATE quiz_questions SET isActive=FALSE WHERE lessonId=?',
          [target.id],
        );
        for (const q of lesson.questions)
          await db.execute(
            `INSERT INTO quiz_questions (lessonId,sourceKey,questionOrder,question,options,correctIndex,explanation,isActive) VALUES (?,?,?,?,?,?,?,TRUE) ON DUPLICATE KEY UPDATE question=VALUES(question),options=VALUES(options),correctIndex=VALUES(correctIndex),explanation=VALUES(explanation),questionOrder=VALUES(questionOrder),isActive=TRUE`,
            [
              target.id,
              q.sourceKey,
              q.questionOrder,
              q.question,
              JSON.stringify(q.options),
              q.correctIndex,
              q.explanation,
            ],
          );
      }
      const languageNames = {
        ja: 'Japanese',
        ko: 'Korean',
        zh: 'Mandarin',
        th: 'Thai',
        fr: 'French',
        de: 'German',
        it: 'Italian',
        es: 'Spanish',
      };
      for (const [code, name] of Object.entries(languageNames))
        await db.execute(
          'UPDATE courses SET title=?,language=?,description=? WHERE languageCode=?',
          [
            `${name} for Beginners`,
            name,
            `Learn ${name} with vocabulary lessons, pronunciation practice, and quizzes.`,
            code,
          ],
        );
      // Keep old lessons/questions for history and admin inspection, outside the new path.
      await db.query(
        'UPDATE lessons SET isPublished=FALSE WHERE sourceKey IS NULL AND unitId IS NULL',
      );
      await db.query(
        'UPDATE quiz_questions q JOIN lessons l ON l.id=q.lessonId SET q.isActive=FALSE WHERE l.sourceKey IS NULL AND l.unitId IS NULL',
      );
      const [enrollments] = await db.query(
        'SELECT id,userId,courseId FROM enrollments',
      );
      for (const e of enrollments) {
        const [eligible] = await db.execute(
          'SELECT l.id FROM lessons l LEFT JOIN units u ON u.id=l.unitId WHERE l.courseId=? AND l.isPublished=TRUE AND (l.unitId IS NULL OR u.isPublished=TRUE)',
          [e.courseId],
        );
        const [passed] = await db.execute(
          'SELECT DISTINCT lessonId FROM quiz_attempts WHERE userId=? AND passed=TRUE',
          [e.userId],
        );
        const passedIds = new Set(passed.map((a) => a.lessonId));
        const completed = eligible.filter((l) => passedIds.has(l.id)).length;
        const progress = eligible.length
          ? Math.round((100 * completed) / eligible.length)
          : 0;
        await db.execute(
          'UPDATE enrollments SET progress=?,status=? WHERE id=?',
          [
            progress,
            eligible.length && completed === eligible.length
              ? 'completed'
              : 'active',
            e.id,
          ],
        );
      }
      const [users] = await db.query('SELECT * FROM users ORDER BY id');
      const [attempts] = await db.query(
        'SELECT * FROM quiz_attempts ORDER BY id',
      );
      const [identities] = await db.query(
        'SELECT id,courseId,unitId,sourceKey FROM lessons ORDER BY id',
      );
      const [words] = await db.query(
        'SELECT * FROM lesson_words WHERE lessonId=17 ORDER BY wordOrder,id',
      );
      const [courses] = await db.query(
        'SELECT id,languageCode FROM courses ORDER BY id',
      );
      const [units] = await db.query(
        'SELECT id,courseId,sourceKey FROM units ORDER BY id',
      );
      for (const [before, after, label] of [
        [beforeUsers, users, 'accounts'],
        [beforeAttempts, attempts, 'attempts'],
        [beforeLessons, identities, 'lesson identities'],
        [beforeWords, words, 'original Japanese vocabulary'],
        [beforeCourses, courses, 'course identities'],
        [beforeUnits, units, 'unit identities'],
      ])
        assert.equal(digest(before), digest(after), `Must preserve ${label}`);
      const [[counts]] = await db.query(
        'SELECT (SELECT COUNT(*) FROM lesson_words) words,(SELECT COUNT(*) FROM quiz_questions WHERE isActive=TRUE) activeQuestions,(SELECT COUNT(*) FROM lessons WHERE isPublished=TRUE) publishedLessons',
      );
      assert.equal(counts.words, 1200);
      assert.equal(counts.activeQuestions, 600);
      assert.equal(counts.publishedLessons, 120);
      const [bad] = await db.query(
        'SELECT l.id,COUNT(DISTINCT w.id) words,COUNT(DISTINCT q.id) questions FROM lessons l LEFT JOIN lesson_words w ON w.lessonId=l.id LEFT JOIN quiz_questions q ON q.lessonId=l.id AND q.isActive=TRUE WHERE l.isPublished=TRUE GROUP BY l.id HAVING words<>10 OR questions<>5',
      );
      assert.equal(
        bad.length,
        0,
        'Every ready lesson needs exactly ten words and five active questions',
      );
      await db.execute(
        'INSERT IGNORE INTO dictionary_migrations(version) VALUES (?)',
        ['003-dictionary-curriculum-v1'],
      );
      await db.commit();
      fs.writeFileSync(
        snapshotPath,
        JSON.stringify(curriculum, null, 2) + '\n',
      );
      console.log(
        `Imported ${inserted} new vocabulary entries; revised ${revised} authored readings. Verified totals: ${counts.words} words, ${counts.activeQuestions} active questions, ${counts.publishedLessons} published lessons. Accounts, IDs, original Japanese words, and historical attempts preserved.`,
      );
    } catch (error) {
      await db.rollback();
      throw error;
    }
  } finally {
    await db.query("SELECT RELEASE_LOCK('acelingua_dictionary_import')");
    await db.end();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
