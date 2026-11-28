const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const { connect } = require('./dictionary-db.cjs');
const hash = (value) =>
  crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
async function main() {
  const db = await connect();
  const tables = [
    'users',
    'courses',
    'units',
    'lessons',
    'lesson_words',
    'enrollments',
    'quiz_questions',
    'quiz_attempts',
  ];
  const snapshot = async () =>
    Object.fromEntries(
      await Promise.all(
        tables.map(async (table) => [
          table,
          (await db.query(`SELECT * FROM ${table} ORDER BY id`))[0],
        ]),
      ),
    );
  const before = await snapshot();
  const suffix = crypto.randomUUID();
  const password = crypto.randomUUID();
  const email = `simple-${suffix}@example.invalid`,
    adminEmail = `simple-admin-${suffix}@example.invalid`;
  const users = [];
  const ownCourses = [];
  const uiCode = `xz-${suffix.slice(0, 6)}`;
  let token = '';
  let studentToken, adminToken;
  let checks = 0;
  async function api(url, method = 'GET', body, expected = 200, auth = token) {
    const response = await fetch(`http://localhost:3001${url}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const data = await response.json();
    assert.equal(
      response.status,
      expected,
      `${method} ${url}: ${JSON.stringify(data)}`,
    );
    checks++;
    return data;
  }
  try {
    for (const address of [email, adminEmail]) {
      const created = await api(
        '/auth/register',
        'POST',
        { username: 'Learning verification', email: address, password },
        201,
        '',
      );
      users.push(created.user.id);
    }
    await db.execute("UPDATE users SET role='admin' WHERE id=? AND email=?", [
      users[1],
      adminEmail,
    ]);
    studentToken = (
      await api('/auth/login', 'POST', { email, password }, 200, '')
    ).access_token;
    adminToken = (
      await api('/auth/login', 'POST', { email: adminEmail, password }, 200, '')
    ).access_token;
    token = studentToken;
    const courses = (await api('/courses')).filter((c) =>
      ['ja', 'ko', 'zh', 'th', 'fr', 'de', 'it', 'es'].includes(c.languageCode),
    );
    assert.equal(courses.length, 8);
    const all = [];
    const answerMap = new Map();
    for (const course of courses) {
      await api('/enrollments', 'POST', { courseId: course.id }, 201);
      const lessons = await api(`/lessons?courseId=${course.id}`);
      assert.equal(lessons.length, 15);
      assert.equal(lessons.filter((l) => l.isUnlocked).length, 1);
      assert.equal(lessons[0].isUnlocked, true);
      const units = await api(`/units?courseId=${course.id}`);
      assert.equal(units.length, 3);
      const locked = lessons[1];
      assert.equal(locked.content, '');
      assert.equal(locked.vocabulary, null);
      await api(`/lessons/${locked.id}`, 'GET', undefined, 403);
      await api(`/lessons/${locked.id}/words`, 'GET', undefined, 403);
      await api(`/quizzes/lesson/${locked.id}`, 'GET', undefined, 403);
      for (const lesson of lessons) {
        const q = await api(
          `/quizzes/admin/lesson/${lesson.id}`,
          'GET',
          undefined,
          200,
          adminToken,
        );
        const active = q.filter((q) => q.isActive);
        assert.equal(active.length, 5);
        assert.ok(
          active.every(
            (q) =>
              new Set(
                q.options.map((o) => o.normalize('NFC').trim().toLowerCase()),
              ).size === 4,
          ),
        );
        answerMap.set(lesson.id, active);
      }
      await api(
        `/quizzes/lesson/${locked.id}/submit`,
        'POST',
        {
          answers: answerMap
            .get(locked.id)
            .map((q) => ({ questionId: q.id, selectedIndex: q.correctIndex })),
        },
        403,
      );
      assert.equal(
        (
          await api(
            `/lessons/${locked.id}/words`,
            'GET',
            undefined,
            200,
            adminToken,
          )
        ).length,
        10,
      );
      assert.equal(
        (
          await api(
            `/quizzes/lesson/${locked.id}`,
            'GET',
            undefined,
            200,
            adminToken,
          )
        ).length,
        5,
      );
      all.push(...lessons);
    }
    await api('/courses/admin/stats', 'GET', undefined, 403);
    await api(
      '/units',
      'POST',
      { courseId: courses[0].id, title: 'Denied unit', unitOrder: 99 },
      403,
    );
    await api(
      `/units/${all[0].unitId}`,
      'PATCH',
      { title: 'Denied edit' },
      403,
    );
    await api(
      `/lessons/${all[0].id}/words`,
      'POST',
      {
        wordOrder: 11,
        nativeText: 'Denied',
        romanization: 'Denied',
        englishMeaning: 'Denied',
      },
      403,
    );
    await api(
      `/lessons/${all[0].id}/words/order`,
      'PATCH',
      { wordIds: [1] },
      403,
    );
    await api(`/lessons/${all[0].id}/words/1`, 'DELETE', undefined, 403);
    await api('/enrollments', 'POST', { courseId: courses[0].id }, 409);
    if (process.argv.includes('--browser'))
      await require('./browser-simplified.cjs').browserCheck({
        email,
        password,
        adminEmail,
        adminPassword: password,
        answers: answerMap.get(all[0].id).map((q) => q.correctIndex),
        uiCode,
      });
    const answers = (lessonId, count = 5) => ({
      answers: answerMap
        .get(lessonId)
        .map((q, i) => ({
          questionId: q.id,
          selectedIndex: i < count ? q.correctIndex : (q.correctIndex + 1) % 4,
        })),
    });
    // Failed attempts do not move the frontier; a later pass does.
    if (!process.argv.includes('--browser'))
      await api(
        `/quizzes/lesson/${all[0].id}/submit`,
        'POST',
        answers(all[0].id),
        201,
      );
    const failed = await api(
      `/quizzes/lesson/${all[1].id}/submit`,
      'POST',
      answers(all[1].id, 3),
      201,
    );
    assert.equal(failed.percentage, 60);
    assert.equal(failed.passed, false);
    await api(`/lessons/${all[2].id}/words`, 'GET', undefined, 403);
    const passed = await api(
      `/quizzes/lesson/${all[1].id}/submit`,
      'POST',
      answers(all[1].id, 4),
      201,
    );
    assert.equal(passed.percentage, 80);
    assert.equal(passed.passed, true);
    await api(`/lessons/${all[2].id}/words`);
    for (const lesson of all) {
      const words = await api(`/lessons/${lesson.id}/words`);
      assert.equal(words.length, 10);
      const questions = await api(`/quizzes/lesson/${lesson.id}`);
      assert.equal(questions.length, 5);
      for (const q of questions) {
        const storedQuestion=answerMap.get(lesson.id).find(stored=>stored.id===q.id);
        const contextWord=words.find(word=>word.nativeText===storedQuestion.options[storedQuestion.correctIndex]);
        if(contextWord?.usageNote) assert.equal(q.usageContext,contextWord.usageNote);
        assert.ok(
          !('correctIndex' in q) && !('explanation' in q) && !('isActive' in q),
        );
        for (const guide of [
          ...q.pronunciation,
          ...q.optionPronunciations.flat(),
        ])
          assert.ok(
            words.some(
              (w) =>
                w.nativeText === guide.nativeText &&
                w.romanization === guide.romanization,
            ),
          );
      }
      assert.ok(questions.some((q) => q.pronunciation.length));
      assert.ok(
        questions.some((q) => q.optionPronunciations.some((g) => g.length)),
      );
      const result = await api(
        `/quizzes/lesson/${lesson.id}/submit`,
        'POST',
        answers(lesson.id),
        201,
      );
      assert.equal(result.percentage, 100);
      const states = await api(`/lessons?courseId=${lesson.courseId}`);
      assert.ok(states.find((l) => l.id === lesson.id).isCompleted);
    }
    assert.ok((await api('/enrollments')).every((e) => e.progress === 100));
    await api(
      `/quizzes/lesson/${all[0].id}/submit`,
      'POST',
      answers(all[0].id, 0),
      201,
    );
    assert.ok(
      (await api(`/lessons?courseId=${courses[0].id}`)).every(
        (l) => l.isUnlocked && l.isCompleted,
      ),
    );
    token = (await api('/auth/login', 'POST', { email, password }, 200, ''))
      .access_token;
    assert.ok((await api('/enrollments')).every((e) => e.progress === 100));
    token = adminToken;
    const stats = await api('/courses/admin/stats');
    const [[real]] = await db.query(
      'SELECT (SELECT COUNT(*) FROM courses) courses,(SELECT COUNT(*) FROM units) units,(SELECT COUNT(*) FROM lessons) lessons,(SELECT COUNT(*) FROM lesson_words) words,(SELECT COUNT(*) FROM quiz_questions) questions',
    );
    for (const key of Object.keys(real)) assert.equal(stats[key], real[key]);
    const fixture = await api(
      '/courses',
      'POST',
      {
        title: 'Sequential API verification',
        language: 'Test',
        languageCode: `xy-${suffix.slice(0, 6)}`,
        description: 'Temporary verification course',
        isPublished: false,
      },
      201,
    );
    ownCourses.push(fixture.id);
    await api(
      '/units',
      'POST',
      { courseId: fixture.id, title: ' ', unitOrder: 1 },
      400,
    );
    const unit = await api(
      '/units',
      'POST',
      {
        courseId: fixture.id,
        title: 'Test unit',
        description: 'Verification unit',
        unitOrder: 1,
      },
      201,
    );
    await api(`/units/${unit.id}`, 'PATCH', {
      title: 'Edited unit',
      unitOrder: 2,
      isPublished: true,
    });
    await api(
      '/units',
      'POST',
      { courseId: fixture.id, title: 'Duplicate order', unitOrder: 2 },
      409,
    );
    const lesson = await api(
      '/lessons',
      'POST',
      {
        courseId: fixture.id,
        unitId: unit.id,
        title: 'Test lesson',
        content: 'Real temporary content for API verification',
        lessonOrder: 1,
        isPublished: false,
      },
      201,
    );
    const first = await api(
      `/lessons/${lesson.id}/words`,
      'POST',
      {
        wordOrder: 1,
        nativeText: 'Bonjour',
        romanization: 'bon-zhoor',
        englishMeaning: 'Hello',
        usageNote: 'A greeting',
      },
      201,
    );
    const second = await api(
      `/lessons/${lesson.id}/words`,
      'POST',
      {
        wordOrder: 2,
        nativeText: 'Salut',
        romanization: 'sa-lu',
        englishMeaning: 'Hi',
      },
      201,
    );
    await api(`/lessons/${lesson.id}/words/order`, 'PATCH', {
      wordIds: [second.id, first.id],
    });
    assert.deepEqual(
      (await api(`/lessons/${lesson.id}/words`)).map((w) => w.id),
      [second.id, first.id],
    );
    await api(
      `/lessons/${lesson.id}/words/order`,
      'PATCH',
      { wordIds: [first.id, first.id] },
      400,
    );
    await api(`/lessons/${lesson.id}/words/${first.id}`, 'PATCH', {
      nativeText: 'Bonsoir',
      romanization: 'bon-swar',
      englishMeaning: 'Good evening',
    });
    await api(`/lessons/${lesson.id}/words/${first.id}`, 'DELETE');
    for(let order=2;order<=9;order++) await api(`/lessons/${lesson.id}/words`,'POST',{wordOrder:order,nativeText:`Fixture ${order}`,romanization:`fixture ${order}`,englishMeaning:`Meaning ${order}`},201);
    const concurrent = await Promise.all([10,11].map(wordOrder=>fetch(`http://localhost:3001/lessons/${lesson.id}/words`,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({wordOrder,nativeText:`Limit ${wordOrder}`,romanization:`limit ${wordOrder}`,englishMeaning:`Limit ${wordOrder}`})}).then(response=>response.status)));
    assert.deepEqual(concurrent.sort(),[201,409]);checks+=2;
    assert.equal((await api(`/lessons/${lesson.id}/words`)).length,10,'Concurrent additions cannot exceed ten words');
    await api(`/lessons/${lesson.id}`, 'PATCH', {
      title: 'Edited lesson',
      lessonOrder: 2,
      isPublished: true,
    });
    await api(
      `/lessons/${lesson.id}/words/${second.id}`,
      'DELETE',
      undefined,
      409,
    );
    const q = await api(
      '/quizzes/questions',
      'POST',
      {
        lessonId: lesson.id,
        question: 'Which greeting means hi?',
        options: ['Salut', 'Bonjour', 'Merci', 'Pardon'],
        correctIndex: 0,
        isActive: true,
      },
      201,
    );
    await api(`/quizzes/questions/${q.id}`, 'PATCH', {
      lessonId: lesson.id,
      question: 'Choose the greeting for hi.',
      options: ['Salut', 'Bonjour', 'Merci', 'Pardon'],
      correctIndex: 0,
      explanation: 'Salut means hi.',
      isActive: true,
    });
    await api(
      '/quizzes/questions',
      'POST',
      {
        lessonId: lesson.id,
        question: 'Invalid duplicate choices?',
        options: ['Same', 'same', 'Other', 'Else'],
        correctIndex: 0,
      },
      400,
    );
    await api(`/quizzes/questions/${q.id}`, 'DELETE');
    assert.equal(
      (await api(`/quizzes/admin/lesson/${lesson.id}`))[0].isActive,
      false,
    );
    await api(`/courses/${fixture.id}`, 'DELETE', undefined, 409);
    fs.mkdirSync('.tmp', { recursive: true });
    fs.writeFileSync(
      '.tmp/simplified-api-results.json',
      JSON.stringify(
        {
          passed: true,
          checks,
          languages: 8,
          units: 24,
          lessons: 120,
          words: 1200,
          activeQuestions: 600,
          ambiguousDuplicateOptions: 0,
        },
        null,
        2,
      ),
    );
    console.log(
      `PASS: ${checks} live API checks; sequential access, 120 graded lessons, stored guides, student/admin guards, stats and CRUD verified.`,
    );
  } finally {
    const [ui] = await db.execute(
      'SELECT id FROM courses WHERE languageCode=? AND title=?',
      [uiCode, 'Topnav verification'],
    );
    ownCourses.push(...ui.map((c) => c.id));
    for (const userId of users) {
      await db.execute('DELETE FROM quiz_attempts WHERE userId=?', [userId]);
      await db.execute('DELETE FROM enrollments WHERE userId=?', [userId]);
    }
    for (const id of ownCourses) {
      await db.execute(
        'DELETE q FROM quiz_questions q JOIN lessons l ON l.id=q.lessonId WHERE l.courseId=?',
        [id],
      );
      await db.execute(
        'DELETE w FROM lesson_words w JOIN lessons l ON l.id=w.lessonId WHERE l.courseId=?',
        [id],
      );
      await db.execute('DELETE FROM lessons WHERE courseId=?', [id]);
      await db.execute('DELETE FROM units WHERE courseId=?', [id]);
      await db.execute('DELETE FROM courses WHERE id=?', [id]);
    }
    for (let i = 0; i < users.length; i++)
      await db.execute('DELETE FROM users WHERE id=? AND email=?', [
        users[i],
        i ? adminEmail : email,
      ]);
    const after = await snapshot();
    for (const table of tables)
      assert.equal(
        hash(after[table]),
        hash(before[table]),
        `Preserved original ${table}`,
      );
    await db.end();
    console.log(
      'All verification fixtures removed. Original records in all eight tables preserved exactly.',
    );
  }
}
main().catch((error) => {
  console.error(error.stack);
  process.exitCode = 1;
});
