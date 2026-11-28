// Integration check against the existing local API; creates and removes only its own student.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mysql = require('mysql2/promise');
require('dotenv').config({ quiet: true });

async function main() {
  const db = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  const email = `mini-check-${randomUUID()}@example.invalid`;
  const password = randomUUID();
  let userId;
  let adminId;
  let testCourseId;
  const adminEmail = `mini-admin-check-${randomUUID()}@example.invalid`;
  let token;
  let checks = 0;
  async function api(
    path,
    method = 'GET',
    body,
    expected = 200,
    authenticated = true,
  ) {
    const response = await fetch(`http://localhost:3001${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(authenticated && token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const result = await response.json();
    assert.equal(
      response.status,
      expected,
      `${method} ${path}: ${JSON.stringify(result)}`,
    );
    checks++;
    return result;
  }
  try {
    const registration = await api(
      '/auth/register',
      'POST',
      { username: 'Mini integration check', email, password },
      201,
      false,
    );
    userId = registration.user.id;
    assert.equal(registration.user.role, 'student');
    await api(
      '/auth/register',
      'POST',
      { username: 'Mini check', email, password, role: 'admin' },
      400,
      false,
    );
    await api(
      '/auth/login',
      'POST',
      { email, password: 'wrong-password' },
      401,
      false,
    );
    token = (await api('/auth/login', 'POST', { email, password }, 200, false))
      .access_token;
    const profile = await api('/auth/profile');
    assert.equal(profile.id, userId);
    assert.equal(profile.passwordHash, undefined);
    const courses = await api('/courses');
    assert.equal(new Set(courses.map((c) => c.languageCode)).size, 8);
    assert.ok(courses.every((c) => c.isPublished));
    const lessons = await api(`/lessons?courseId=${courses[0].id}`);
    assert.ok(
      lessons.length &&
        lessons.every((l) => l.courseId === courses[0].id && l.isPublished),
    );
    const lessonId = lessons[0].id;
    await api(`/quizzes/lesson/${lessonId}`, 'GET', undefined, 403);
    const enrollment = await api(
      '/enrollments',
      'POST',
      { courseId: courses[0].id },
      201,
    );
    await api('/enrollments', 'POST', { courseId: courses[0].id }, 409);
    await api(`/enrollments/${enrollment.id}`, 'PATCH', { progress: 100 }, 400);
    await api(
      '/courses',
      'POST',
      {
        title: 'Forbidden course',
        language: 'Japanese',
        languageCode: 'ja',
        description: 'Must not be created',
      },
      403,
    );
    await api(`/quizzes/admin/lesson/${lessonId}`, 'GET', undefined, 403);
    await api('/quizzes/questions/999999', 'DELETE', undefined, 403);
    const questions = await api(`/quizzes/lesson/${lessonId}`);
    assert.ok(
      questions.length &&
        questions.every(
          (q) => q.correctIndex === undefined && q.explanation === undefined,
        ),
    );
    const [answers] = await db.execute(
      'SELECT id, correctIndex FROM quiz_questions WHERE lessonId = ? AND isActive = TRUE ORDER BY id',
      [lessonId],
    );
    await api(
      `/quizzes/lesson/${lessonId}/submit`,
      'POST',
      { answers: [] },
      400,
    );
    const incorrect = await api(
      `/quizzes/lesson/${lessonId}/submit`,
      'POST',
      {
        answers: answers.map((q) => ({
          questionId: q.id,
          selectedIndex: (q.correctIndex + 1) % 4,
        })),
      },
      201,
    );
    assert.equal(incorrect.percentage, 0);
    const correct = await api(
      `/quizzes/lesson/${lessonId}/submit`,
      'POST',
      {
        answers: answers.map((q) => ({
          questionId: q.id,
          selectedIndex: q.correctIndex,
        })),
      },
      201,
    );
    assert.equal(correct.percentage, 100);
    assert.equal(correct.passed, true);
    const saved = (await api('/enrollments')).find(
      (e) => e.id === enrollment.id,
    );
    assert.equal(saved.progress, Math.round(100 / lessons.length));
    const attempts = await api('/quizzes/my-attempts');
    assert.equal(attempts.length, 2);
    assert.ok(attempts.every((a) => a.userId === userId));
    const studentToken = token;
    const administrator = await api(
      '/auth/register',
      'POST',
      { username: 'Mini admin check', email: adminEmail, password },
      201,
      false,
    );
    adminId = administrator.user.id;
    // A test-only fixture; public registration must always create a student.
    await db.execute(
      "UPDATE users SET role = 'admin' WHERE id = ? AND email = ?",
      [adminId, adminEmail],
    );
    token = (
      await api(
        '/auth/login',
        'POST',
        { email: adminEmail, password },
        200,
        false,
      )
    ).access_token;
    const testCourse = await api(
      '/courses',
      'POST',
      {
        title: 'Temporary integration course',
        language: 'Test language',
        languageCode: `xx-${randomUUID().slice(0, 6)}`,
        description: 'Temporary isolated verification content',
        isPublished: false,
      },
      201,
    );
    testCourseId = testCourse.id;
    const testLesson = await api(
      '/lessons',
      'POST',
      {
        courseId: testCourse.id,
        title: 'Temporary lesson',
        content: 'Temporary verification lesson content.',
        vocabulary: 'Hello - greeting',
        pronunciation: 'hello',
        lessonOrder: 1,
        isPublished: false,
      },
      201,
    );
    const testQuestionBody = {
      lessonId: testLesson.id,
      question: 'Which answer is correct?',
      options: ['One', 'Two', 'Three', 'Four'],
      correctIndex: 0,
      explanation: 'The first answer is correct.',
    };
    const testQuestion = await api(
      '/quizzes/questions',
      'POST',
      testQuestionBody,
      201,
    );
    assert.equal(
      (await api(`/quizzes/admin/lesson/${testLesson.id}`))[0].correctIndex,
      0,
    );
    await api(`/quizzes/questions/${testQuestion.id}`, 'PATCH', {
      ...testQuestionBody,
      correctIndex: 1,
    });
    await api(`/lessons/${testLesson.id}`, 'PATCH', {
      title: 'Edited temporary lesson',
      lessonOrder: 2,
      isPublished: true,
    });
    token = studentToken;
    await api(`/courses/${testCourse.id}`, 'GET', undefined, 404);
    await api(`/lessons/${testLesson.id}`, 'GET', undefined, 404);
    assert.ok(!(await api('/courses')).some((c) => c.id === testCourse.id));
    assert.equal((await api(`/lessons?courseId=${testCourse.id}`)).length, 0);
    token = (
      await api(
        '/auth/login',
        'POST',
        { email: adminEmail, password },
        200,
        false,
      )
    ).access_token;
    await api(`/courses/${testCourse.id}`, 'PATCH', { isPublished: true });
    token = studentToken;
    assert.equal((await api(`/courses/${testCourse.id}`)).isPublished, true);
    assert.equal((await api(`/lessons/${testLesson.id}`)).lessonOrder, 2);
    token = (
      await api(
        '/auth/login',
        'POST',
        { email: adminEmail, password },
        200,
        false,
      )
    ).access_token;
    await api(`/courses/${testCourse.id}`, 'PATCH', { isPublished: false });
    await api(`/quizzes/questions/${testQuestion.id}`, 'DELETE');
    await api(`/lessons/${testLesson.id}`, 'DELETE');
    await api(`/courses/${testCourse.id}`, 'DELETE');
    testCourseId = undefined;
    token = `${token.slice(0, -8)}invalid!`;
    await api('/auth/profile', 'GET', undefined, 401);
    for (const asset of [
      '/logoace.png',
      '/mascot/ace-hello-welcome.png',
      '/mascot/ace-happy-correct.png',
      '/mascot/ace-keep-going.png',
      ...['jp', 'kr', 'cn', 'th', 'fr', 'de', 'it', 'es'].map(
        (f) => `/flags/${f}.png`,
      ),
      ...[
        'japan',
        'korea',
        'china',
        'thailand',
        'france',
        'german',
        'Italy',
        'spanish',
      ].map((f) => `/country/${f}.jpg`),
    ]) {
      const response = await fetch(`http://localhost:5173${asset}`);
      assert.equal(response.status, 200, asset);
      assert.ok(
        response.headers.get('content-type')?.startsWith('image/'),
        asset,
      );
      checks++;
    }
    console.log(
      `PASS: ${checks} live API and asset checks. Student learning, saved progress, permission boundaries, draft visibility, admin course/lesson/quiz CRUD, and assets verified.`,
    );
  } finally {
    // Exact identity restriction prevents touching any existing account.
    if (userId)
      await db.execute('DELETE FROM users WHERE id = ? AND email = ?', [
        userId,
        email,
      ]);
    if (testCourseId) {
      await db.execute(
        'DELETE FROM quiz_questions WHERE lessonId IN (SELECT id FROM lessons WHERE courseId = ?)',
        [testCourseId],
      );
      await db.execute('DELETE FROM lessons WHERE courseId = ?', [
        testCourseId,
      ]);
      await db.execute('DELETE FROM courses WHERE id = ?', [testCourseId]);
    }
    if (adminId)
      await db.execute('DELETE FROM users WHERE id = ? AND email = ?', [
        adminId,
        adminEmail,
      ]);
    await db.end();
    console.log(
      'Temporary integration account and its dependent records removed.',
    );
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
