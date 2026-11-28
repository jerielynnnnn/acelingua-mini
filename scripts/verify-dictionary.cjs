const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { connect } = require('./dictionary-db.cjs');
const { compile } = require('./compile-dictionary.cjs');
const { browserCheck } = require(
  process.argv.includes('--enhancements')
    ? './browser-enhancements.cjs'
    : './browser-dictionary.cjs',
);
const digest = (value) =>
  crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function main() {
  const db = await connect();
  const curriculum = compile();
  const password = crypto.randomUUID();
  const email = `dictionary-${crypto.randomUUID()}@example.invalid`;
  const adminEmail = `dictionary-admin-${crypto.randomUUID()}@example.invalid`;
  const users = [];
  let token;
  let fixtureCourse;
  let fixtureLesson;
  let checks = 0;
  const [originalUsers] = await db.query('SELECT * FROM users ORDER BY id');
  const [originalAttempts] = await db.query(
    'SELECT * FROM quiz_attempts ORDER BY id',
  );
  const [originalWords] = await db.query(
    'SELECT * FROM lesson_words ORDER BY id',
  );
  async function api(path, method = 'GET', body, expected = 200, auth = token) {
    const response = await fetch(`http://localhost:3001${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      expected,
      `${method} ${path}: ${JSON.stringify(data)}`,
    );
    checks++;
    return data;
  }
  try {
    await api('/auth/profile', 'GET', undefined, 401, '');
    for (const address of [email, adminEmail]) {
      const result = await api(
        '/auth/register',
        'POST',
        { username: 'Dictionary verification', email: address, password },
        201,
        '',
      );
      users.push(result.user.id);
      assert.equal(result.user.role, 'student');
    }
    token = (await api('/auth/login', 'POST', { email, password }, 200, ''))
      .access_token;
    const studentToken = token;
    assert.equal((await api('/auth/profile')).id, users[0]);
    await db.execute("UPDATE users SET role='admin' WHERE id=? AND email=?", [
      users[1],
      adminEmail,
    ]);
    const adminToken = (
      await api('/auth/login', 'POST', { email: adminEmail, password }, 200, '')
    ).access_token;
    const courses = await api('/courses');
    assert.equal(courses.length, 8);
    const [keys] = await db.query(
      'SELECT id,lessonId,questionOrder,correctIndex,options FROM quiz_questions WHERE isActive=TRUE ORDER BY lessonId,questionOrder,id',
    );
    const answerMap = new Map();
    for (const q of keys) {
      const group = answerMap.get(q.lessonId) || [];
      group.push(q);
      answerMap.set(q.lessonId, group);
    }
    let firstLesson;
    let firstEnrollment;
    const allLessons = [];
    for (const course of courses) {
      const enrollment = await api(
        '/enrollments',
        'POST',
        { courseId: course.id },
        201,
      );
      if (!firstEnrollment) firstEnrollment = enrollment;
      const units = await api(`/units?courseId=${course.id}`);
      assert.equal(units.length, 3);
      const lessons = await api(`/lessons?courseId=${course.id}`);
      assert.equal(lessons.length, 15);
      allLessons.push(...lessons);
      if (!firstLesson) firstLesson = lessons[0];
      for (let i = 0; i < 3; i++) {
        assert.equal(units[i].unitOrder, i + 1);
        assert.equal(units[i].title, curriculum.units[i]);
        const unit = await api(`/units/${units[i].id}`);
        assert.equal(unit.lessons.length, 5);
        assert.ok(
          unit.lessons.every(
            (l) => l.unitId === unit.id && l.courseId === course.id,
          ),
        );
      }
      for (const lesson of lessons) {
        const expected = curriculum.lessons.find(
          (l) => l.sourceKey === lesson.sourceKey,
        );
        assert.ok(expected);
        assert.equal(lesson.title, expected.title);
        const words = await api(`/lessons/${lesson.id}/words`);
        assert.equal(words.length, 10);
        assert.equal(new Set(words.map((w) => w.nativeText)).size, 10);
        for (let n = 0; n < 10; n++) {
          assert.equal(words[n].wordOrder, n + 1);
          for (const field of [
            'nativeText',
            'romanization',
            'englishMeaning',
            'usageNote',
          ])
            assert.equal(
              words[n][field],
              expected.words[n][field],
              `${lesson.id}/${n}/${field}`,
            );
        }
        const questions = await api(`/quizzes/lesson/${lesson.id}`);
        assert.equal(questions.length, 5);
        assert.ok(
          questions.every(
            (q) =>
              !('correctIndex' in q) &&
              !('explanation' in q) &&
              !('isActive' in q) &&
              !('sourceKey' in q),
          ),
        );
        assert.ok(questions.every((q) => q.options.length === 4));
      }
    }
    await api('/enrollments', 'POST', { courseId: courses[0].id }, 409);
    await api(
      `/enrollments/${firstEnrollment.id}`,
      'PATCH',
      { progress: 100 },
      400,
    );
    await api(
      `/lessons/${firstLesson.id}/words/${originalWords[0].id}`,
      'PATCH',
      { nativeText: 'x', romanization: 'x', englishMeaning: 'x' },
      403,
    );
    await api(`/quizzes/admin/lesson/${firstLesson.id}`, 'GET', undefined, 403);
    if (process.argv.includes('--browser'))
      await browserCheck({
        email,
        password,
        adminEmail,
        adminPassword: password,
        answers: answerMap.get(firstLesson.id).map((q) => q.correctIndex),
      });
    if (process.argv.includes('--enhancements')) {
      token = adminToken;
      const pt = (await api('/courses')).find(
        (c) =>
          c.languageCode === 'pt' &&
          c.title === 'Portuguese verification course',
      );
      assert.ok(pt, 'Browser created Portuguese through the real API');
      assert.equal(pt.isPublished, false);
      assert.equal(pt.canDelete, true);
      assert.ok(
        !(await api('/courses', 'GET', undefined, 200, studentToken)).some(
          (c) => c.id === pt.id,
        ),
      );
      await api(`/courses/${pt.id}`, 'GET', undefined, 404, studentToken);
      await api(
        '/courses',
        'POST',
        {
          title: 'Duplicate Portuguese',
          language: 'Portuguese',
          languageCode: ' PT ',
          description: 'Must reject duplicate language code',
        },
        409,
      );
      await api(
        '/courses',
        'POST',
        {
          title: 'Student attempt',
          language: 'Portuguese',
          languageCode: 'pt',
          description: 'Must reject unauthorized creation',
        },
        403,
        studentToken,
      );
      await api(`/courses/${pt.id}`, 'PATCH', { title: '     ' }, 400);
      await api(`/courses/${pt.id}`, 'PATCH', { language: null }, 400);
      await api(`/courses/${pt.id}`, 'PATCH', { isPublished: true });
      assert.ok(
        (await api('/courses', 'GET', undefined, 200, studentToken)).some(
          (c) => c.id === pt.id,
        ),
      );
      assert.deepEqual(
        await api(
          `/units?courseId=${pt.id}`,
          'GET',
          undefined,
          200,
          studentToken,
        ),
        [],
      );
      assert.deepEqual(
        await api(
          `/lessons?courseId=${pt.id}`,
          'GET',
          undefined,
          200,
          studentToken,
        ),
        [],
      );
      await api('/enrollments', 'POST', { courseId: pt.id }, 201, studentToken);
      assert.equal(
        (await api('/courses')).find((c) => c.id === pt.id).canDelete,
        false,
      );
      await api(`/courses/${pt.id}`, 'DELETE', undefined, 409);
      await db.execute(
        'DELETE FROM enrollments WHERE userId=? AND courseId=?',
        [users[0], pt.id],
      );
      await api(`/courses/${pt.id}`, 'DELETE');
      await api(`/courses/${allLessons[0].courseId}`, 'DELETE', undefined, 409);
      token = studentToken;
    }
    const answerBody = (lessonId, numberCorrect = 5) => ({
      answers: answerMap.get(lessonId).map((q, i) => ({
        questionId: q.id,
        selectedIndex:
          i < numberCorrect ? q.correctIndex : (q.correctIndex + 1) % 4,
      })),
    });
    await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      { answers: [] },
      400,
    );
    const duplicated = answerBody(firstLesson.id);
    duplicated.answers[1] = duplicated.answers[0];
    await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      duplicated,
      400,
    );
    const [[legacy]] = await db.execute(
      'SELECT id FROM quiz_questions WHERE lessonId=? AND isActive=FALSE LIMIT 1',
      [firstLesson.id],
    );
    const inactive = answerBody(firstLesson.id);
    inactive.answers[0].questionId = legacy.id;
    await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      inactive,
      400,
    );
    const failed = await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      answerBody(firstLesson.id, 3),
      201,
    );
    assert.equal(failed.percentage, 60);
    assert.equal(failed.passed, false);
    const passed = await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      answerBody(firstLesson.id, 4),
      201,
    );
    assert.equal(passed.percentage, 80);
    assert.equal(passed.passed, true);
    for (const lesson of allLessons) {
      const result = await api(
        `/quizzes/lesson/${lesson.id}/submit`,
        'POST',
        answerBody(lesson.id),
        201,
      );
      assert.equal(result.score, 5);
      assert.equal(result.percentage, 100);
      assert.equal(result.passed, true);
    }
    let saved = await api('/enrollments');
    assert.equal(saved.length, 8);
    assert.ok(
      saved.every((e) => e.progress === 100 && e.status === 'completed'),
    );
    await api(
      `/quizzes/lesson/${firstLesson.id}/submit`,
      'POST',
      answerBody(firstLesson.id, 0),
      201,
    );
    saved = await api('/enrollments');
    assert.ok(
      saved.every((e) => e.progress === 100),
      'A later failed attempt must not erase passed lessons',
    );
    const attempts = await api('/quizzes/my-attempts');
    assert.equal(
      attempts.length,
      123 + (process.argv.includes('--browser') ? 1 : 0),
    );
    assert.ok(attempts.every((a) => a.userId === users[0]));
    token = (await api('/auth/login', 'POST', { email, password }, 200, ''))
      .access_token;
    assert.ok((await api('/enrollments')).every((e) => e.progress === 100));
    token = adminToken;
    const archived = await api(`/quizzes/admin/lesson/${firstLesson.id}`);
    assert.equal(archived.filter((q) => q.isActive).length, 5);
    assert.ok(archived.some((q) => !q.isActive));
    fixtureCourse = (
      await api(
        '/courses',
        'POST',
        {
          title: 'Dictionary temporary fixture',
          language: 'Test',
          languageCode: `xx-${crypto.randomUUID().slice(0, 6)}`,
          description: 'Temporary verification content',
          isPublished: false,
        },
        201,
      )
    ).id;
    await api(
      '/lessons',
      'POST',
      {
        courseId: fixtureCourse,
        unitId: allLessons[0].unitId,
        title: 'Invalid unit assignment',
        content: 'Must not be created.',
        lessonOrder: 1,
        isPublished: false,
      },
      400,
    );
    fixtureLesson = (
      await api(
        '/lessons',
        'POST',
        {
          courseId: fixtureCourse,
          title: 'Dictionary test lesson',
          content: 'Temporary dictionary test content.',
          lessonOrder: 1,
          isPublished: false,
        },
        201,
      )
    ).id;
    await api(
      `/lessons/${fixtureLesson}`,
      'PATCH',
      { unitId: allLessons[0].unitId },
      400,
    );
    const [wordInsert] = await db.execute(
      'INSERT INTO lesson_words(lessonId,wordOrder,nativeText,romanization,englishMeaning,usageNote) VALUES(?,1,?,?,?,?)',
      [fixtureLesson, '試験', 'Shiken', 'Exam', 'Temporary verification word'],
    );
    const wordBody = {
      nativeText: '試験',
      romanization: 'Shiken',
      englishMeaning: 'Exam',
      usageNote: 'Temporary verification word',
      audioPath: '',
    };
    await api(
      `/lessons/${fixtureLesson}/words/${wordInsert.insertId}`,
      'PATCH',
      wordBody,
    );
    await api(
      `/lessons/${fixtureLesson}/words/${wordInsert.insertId}`,
      'PATCH',
      { ...wordBody, audioPath: 'https://untrusted.invalid/recording.mp3' },
      400,
    );
    token = studentToken;
    await api(`/lessons/${fixtureLesson}/words`, 'GET', undefined, 404);
    await api(`/units?courseId=${fixtureCourse}`, 'GET', undefined, 404);
    token = adminToken;
    const quizBody = {
      lessonId: fixtureLesson,
      question: 'Which item is correct?',
      options: ['One', 'Two', 'Three', 'Four'],
      correctIndex: 0,
      isActive: true,
    };
    const fixtureQuestions = [];
    for (let n = 0; n < 5; n++)
      fixtureQuestions.push(
        await api(
          '/quizzes/questions',
          'POST',
          { ...quizBody, question: `Which item is correct, check ${n}?` },
          201,
        ),
      );
    await api('/quizzes/questions', 'POST', quizBody, 400);
    await api(`/quizzes/questions/${fixtureQuestions[0].id}`, 'DELETE');
    const record = (await api(`/quizzes/admin/lesson/${fixtureLesson}`)).find(
      (q) => q.id === fixtureQuestions[0].id,
    );
    assert.equal(record.isActive, false, 'Delete archives questions');
    await api(`/quizzes/questions/${record.id}`, 'PATCH', {
      ...quizBody,
      isActive: true,
    });
    const [[existingStats]] = await db.query(
      'SELECT (SELECT COUNT(*) FROM lesson_words WHERE lessonId<>?) words',
      [fixtureLesson],
    );
    assert.equal(existingStats.words, 1200);
    console.log(
      `PASS: ${checks} live API checks. All eight languages, 24 units, 120 dictionaries, 1,200 word contents, 600 active question mappings, 120 passing submissions, 60%/80% boundary, distinct progress, session persistence, and admin guards verified.`,
    );
  } finally {
    if (process.argv.includes('--enhancements'))
      await db.execute(
        "DELETE FROM courses WHERE languageCode='pt' AND title='Portuguese verification course'",
      );
    if (fixtureLesson) {
      await db.execute('DELETE FROM lesson_words WHERE lessonId=?', [
        fixtureLesson,
      ]);
      await db.execute('DELETE FROM lessons WHERE id=? AND courseId=?', [
        fixtureLesson,
        fixtureCourse,
      ]);
    }
    if (fixtureCourse)
      await db.execute('DELETE FROM courses WHERE id=?', [fixtureCourse]);
    for (let n = 0; n < users.length; n++)
      await db.execute('DELETE FROM users WHERE id=? AND email=?', [
        users[n],
        n === 0 ? email : adminEmail,
      ]);
    const [afterUsers] = await db.query('SELECT * FROM users ORDER BY id');
    const [afterAttempts] = await db.query(
      'SELECT * FROM quiz_attempts ORDER BY id',
    );
    const [afterWords] = await db.query(
      'SELECT * FROM lesson_words ORDER BY id',
    );
    assert.equal(
      digest(originalUsers),
      digest(afterUsers),
      'Existing accounts preserved',
    );
    assert.equal(
      digest(originalAttempts),
      digest(afterAttempts),
      'Historical attempts preserved',
    );
    assert.equal(
      digest(originalWords),
      digest(afterWords),
      'Curriculum words unchanged by verification',
    );
    await db.end();
    console.log(
      'Temporary fixtures removed. Original account, attempt, and dictionary contents preserved.',
    );
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
